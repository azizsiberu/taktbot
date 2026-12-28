import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type {
  CreateMcpAuthRequestInput,
  McpAuthRequestKind,
  SecretScope,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { bots, rooms } from '../db/schema.js';
import type { AgyRunner } from '../runner/agy-runner.js';
import {
  createComposioConnectLink,
  getComposioCatalog,
} from '../services/composio.js';
import type { McpAuthRequestHub } from '../services/mcp-auth-requests.js';
import {
  completePluginOAuth,
  connectPluginWithCredentials,
  enrichPluginsWithConnections,
  startPluginOAuth,
} from '../services/plugin-connections.js';
import { listBotMcpServers, upsertBotMcpServer } from '../services/workspace.js';

const INTERNAL_MCP_NAMES = new Set([
  'takt-control',
  'takt-tasks',
  'takt-memory',
  'takt-vault',
]);

function sanitizeMcpName(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!clean) {
    throw new Error('MCP server name is required');
  }
  return clean;
}

function resolveRequestOrigin(req: { url: string; header: (name: string) => string | undefined }): string {
  const forwardedProto = req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.header('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwardedHost) {
    return `${forwardedProto || 'https'}://${forwardedHost}`;
  }
  return new URL(req.url).origin;
}

export function createMcpRoutes(deps: {
  db: TaktDb;
  sessionSecret: string;
  mcpAuthRequestHub: McpAuthRequestHub;
  runner: AgyRunner;
}): Hono {
  const app = new Hono();

  app.get('/summary', async (c) => {
    const botId = (c.req.query('botId') ?? '').trim() || undefined;
    const enrichedPlugins = await enrichPluginsWithConnections(deps.db, deps.runner, []).catch(
      () => []
    );
    const connectedDirect = enrichedPlugins
      .filter((p) => p.connection?.status === 'connected')
      .map((p) => ({
        name: p.name,
        source: p.source ?? 'custom-mcp',
        authMethod: p.connection?.authMethod ?? 'oauth',
        serverUrl: p.connection?.serverUrl ?? null,
        toolCount: p.connection?.toolCount ?? null,
        accountLabel: p.connection?.accountLabel ?? null,
        tokenHint: p.connection?.tokenHint ?? null,
      }));

    let workspaceServers: ReturnType<typeof listBotMcpServers> = [];
    if (botId) {
      const bot = deps.db.select().from(bots).where(eq(bots.id, botId)).get();
      if (bot) {
        workspaceServers = listBotMcpServers(bot.cwd).filter(
          (srv) => !INTERNAL_MCP_NAMES.has(srv.name.toLowerCase())
        );
      }
    }

    let composioConnected: Array<{ slug: string; name: string }> = [];
    let composioConfigured = false;
    try {
      const catalog = await getComposioCatalog(deps.db, deps.sessionSecret);
      composioConfigured = catalog.status.configured;
      composioConnected = catalog.toolkits
        .filter((tk) => tk.connected)
        .map((tk) => ({ slug: tk.slug, name: tk.name }));
    } catch {
      // Optional
    }

    return c.json({
      connections: connectedDirect,
      workspaceServers: workspaceServers.map((s) => ({
        name: s.name,
        transport: s.transport,
        url: s.url ?? null,
        command: s.command ?? null,
        disabled: Boolean(s.disabled),
      })),
      composio: {
        configured: composioConfigured,
        connectedToolkits: composioConnected,
      },
      settingsLocation:
        'Extensions Studio -> Plugins & MCP tab (for OAuth 2.0 plugins, direct remote MCP OAuth/Bearer/Headers, stdio MCP servers, and Composio apps).',
    });
  });

  app.get('/auth-requests', (c) => {
    const roomId = (c.req.query('roomId') ?? '').trim() || undefined;
    return c.json({ requests: deps.mcpAuthRequestHub.listRequests(roomId) });
  });

  app.post('/auth-requests', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<CreateMcpAuthRequestInput>;
    try {
      const serverName = sanitizeMcpName(
        body.serverName ?? body.pluginName ?? body.toolkitSlug ?? ''
      );
      const botId = body.botId?.trim() || null;
      const scope: SecretScope = body.scope === 'bots' && botId ? 'bots' : 'all';
      const kind: McpAuthRequestKind =
        body.kind === 'bearer' ||
        body.kind === 'headers' ||
        body.kind === 'composio' ||
        body.kind === 'plugin'
          ? body.kind
          : 'oauth';

      if (!body.force) {
        if (kind === 'composio' && body.toolkitSlug) {
          const catalog = await getComposioCatalog(deps.db, deps.sessionSecret).catch(() => null);
          const match = catalog?.toolkits.find(
            (tk) =>
              tk.slug.toLowerCase() === body.toolkitSlug!.trim().toLowerCase() && tk.connected
          );
          if (match) {
            return c.json({
              status: 'already_connected',
              serverName: match.slug,
              accountLabel: match.name,
            });
          }
        } else {
          const enriched = await enrichPluginsWithConnections(deps.db, deps.runner, []).catch(
            () => []
          );
          const match = enriched.find(
            (p) =>
              p.name.toLowerCase() === (body.pluginName ?? serverName).toLowerCase() &&
              p.connection?.status === 'connected'
          );
          if (match) {
            return c.json({
              status: 'already_connected',
              serverName: match.name,
              toolCount: match.connection?.toolCount ?? null,
              accountLabel: match.connection?.accountLabel ?? null,
              tokenHint: match.connection?.tokenHint ?? null,
            });
          }
        }
      }

      let roomId = body.roomId?.trim() || '';
      if (!roomId && botId) {
        const activeRun = deps.runner.listActiveRuns().find((r) => r.botId === botId);
        if (activeRun) roomId = activeRun.roomId;
      }
      if (!roomId && botId) {
        const dmRoom = deps.db
          .select({ id: rooms.id })
          .from(rooms)
          .where(and(eq(rooms.type, 'direct'), eq(rooms.defaultBotId, botId)))
          .get();
        if (dmRoom) roomId = dmRoom.id;
      }
      if (!roomId) roomId = 'room_hq';

      const request = deps.mcpAuthRequestHub.createRequest({
        roomId,
        botId,
        serverName,
        title: body.title?.trim() || `Connect ${serverName} MCP`,
        description: body.description?.trim() || null,
        kind,
        serverUrl: body.serverUrl?.trim() || null,
        pluginName: body.pluginName?.trim() || null,
        toolkitSlug: body.toolkitSlug?.trim() || null,
        headerName: body.headerName?.trim() || null,
        placeholder: body.placeholder?.trim() || null,
        scope,
      });

      if (body.wait) {
        const resolution = await deps.mcpAuthRequestHub.waitForResolution(request.id);
        return c.json({
          status: resolution.status,
          serverName: resolution.serverName,
          toolCount: resolution.toolCount ?? null,
          accountLabel: resolution.accountLabel ?? null,
          tokenHint: resolution.tokenHint ?? null,
          request: deps.mcpAuthRequestHub.getRequest(request.id) ?? request,
        });
      }

      return c.json({ status: 'pending', request }, 201);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to create MCP auth request' },
        400
      );
    }
  });

  app.post('/auth-requests/:id/oauth/start', async (c) => {
    const id = c.req.param('id');
    const existing = deps.mcpAuthRequestHub.getRequest(id);
    if (!existing) {
      return c.json({ error: 'MCP auth request not found or expired' }, 404);
    }
    if (existing.status !== 'pending') {
      return c.json({ error: `MCP auth request is already ${existing.status}` }, 409);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      serverUrl?: string;
      redirectUri?: string;
    };

    if (existing.kind === 'composio') {
      const slug = (existing.toolkitSlug || existing.serverName).trim();
      try {
        const res = await createComposioConnectLink({
          db: deps.db,
          runner: deps.runner,
          sessionSecret: deps.sessionSecret,
          toolkit: slug,
        });
        return c.json({
          authUrl: res.redirectUrl,
          state: '',
          serverUrl: '',
          composio: true,
        });
      } catch (err) {
        return c.json(
          { error: err instanceof Error ? err.message : 'Failed to start Composio OAuth' },
          400
        );
      }
    }

    const origin = resolveRequestOrigin(c.req);
    const redirectUri = body.redirectUri?.trim() || `${origin}/api/plugins/oauth/callback`;
    const targetName = (existing.pluginName || existing.serverName).trim();
    const serverUrl = (body.serverUrl?.trim() || existing.serverUrl || '').trim() || undefined;

    try {
      const started = await startPluginOAuth({
        runner: deps.runner,
        pluginName: targetName,
        overrideServerUrl: serverUrl,
        redirectUri,
      });
      return c.json(started);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to initialize OAuth flow' },
        400
      );
    }
  });

  app.post('/auth-requests/:id/oauth/complete', async (c) => {
    const id = c.req.param('id');
    const existing = deps.mcpAuthRequestHub.getRequest(id);
    if (!existing) {
      return c.json({ error: 'MCP auth request not found or expired' }, 404);
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      callbackUrl?: string;
      code?: string;
      state?: string;
    };

    let code = body.code?.trim() ?? '';
    let state = body.state?.trim() ?? '';
    if (body.callbackUrl?.trim()) {
      try {
        const parsed = new URL(body.callbackUrl.trim());
        const errParam = parsed.searchParams.get('error');
        if (errParam) {
          return c.json({ error: parsed.searchParams.get('error_description') || errParam }, 400);
        }
        code = parsed.searchParams.get('code')?.trim() ?? code;
        state = parsed.searchParams.get('state')?.trim() ?? state;
      } catch {
        return c.json(
          { error: 'Invalid callback URL. Paste the full redirect URL from your browser.' },
          400
        );
      }
    }
    if (!code || !state) {
      return c.json({ error: 'Callback URL must include both code and state parameters.' }, 400);
    }

    try {
      const result = await completePluginOAuth({
        db: deps.db,
        runner: deps.runner,
        code,
        state,
      });
      const resolved = deps.mcpAuthRequestHub.resolveConnected(id, {
        toolCount: result.toolCount ?? null,
        accountLabel: result.accountLabel ?? null,
      });
      return c.json({ status: 'connected', request: resolved, result });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to complete OAuth flow' },
        400
      );
    }
  });

  app.post('/auth-requests/:id/connect', async (c) => {
    const id = c.req.param('id');
    const existing = deps.mcpAuthRequestHub.getRequest(id);
    if (!existing) {
      return c.json({ error: 'MCP auth request not found or expired' }, 404);
    }
    if (existing.status !== 'pending') {
      return c.json({ error: `MCP auth request is already ${existing.status}` }, 409);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      authMethod?: 'bearer' | 'headers' | 'none';
      serverUrl?: string;
      token?: string;
      headerName?: string;
      headers?: Record<string, string>;
      scope?: SecretScope;
    };

    const serverUrl = (body.serverUrl?.trim() || existing.serverUrl || '').trim();
    if (!serverUrl) {
      return c.json({ error: 'MCP server URL is required' }, 400);
    }

    const authMethod =
      body.authMethod === 'headers' || body.authMethod === 'none'
        ? body.authMethod
        : 'bearer';
    const effectiveScope: SecretScope =
      body.scope === 'bots' && existing.botId
        ? 'bots'
        : body.scope === 'all'
          ? 'all'
          : existing.scope;

    try {
      if (authMethod === 'bearer' && (!body.headerName || body.headerName.toLowerCase() === 'authorization') && effectiveScope === 'all') {
        const result = await connectPluginWithCredentials({
          db: deps.db,
          runner: deps.runner,
          pluginName: existing.pluginName || existing.serverName,
          method: 'bearer',
          token: body.token,
          serverUrl,
        });
        const resolved = deps.mcpAuthRequestHub.resolveConnected(id, {
          toolCount: result.toolCount ?? null,
          accountLabel: result.accountLabel ?? null,
          scope: 'all',
          serverUrl,
        });
        return c.json({ status: 'connected', request: resolved, result });
      }

      // Per-bot or custom header MCP configuration
      const headers: Record<string, string> = {};
      if (authMethod === 'bearer') {
        const tok = body.token?.trim() ?? '';
        if (!tok) return c.json({ error: 'API key / Bearer token is required' }, 400);
        const hName = body.headerName?.trim() || existing.headerName?.trim() || 'Authorization';
        headers[hName] =
          hName.toLowerCase() === 'authorization' && !/^bearer\s+/i.test(tok)
            ? `Bearer ${tok}`
            : tok;
      } else if (authMethod === 'headers') {
        for (const [k, v] of Object.entries(body.headers ?? {})) {
          if (k.trim() && v.trim()) headers[k.trim()] = v.trim();
        }
        if (Object.keys(headers).length === 0) {
          return c.json({ error: 'At least one HTTP header is required' }, 400);
        }
      }

      const targetBots =
        effectiveScope === 'bots' && existing.botId
          ? deps.db.select().from(bots).where(eq(bots.id, existing.botId)).all()
          : deps.db.select().from(bots).all();

      for (const b of targetBots) {
        upsertBotMcpServer(b.cwd, {
          name: existing.serverName,
          transport: 'http',
          url: serverUrl,
          headers: Object.keys(headers).length > 0 ? headers : undefined,
        });
      }

      const resolved = deps.mcpAuthRequestHub.resolveConnected(id, {
        scope: effectiveScope,
        serverUrl,
      });
      return c.json({ status: 'connected', request: resolved });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to connect MCP server' },
        400
      );
    }
  });

  app.post('/auth-requests/:id/confirm-composio', async (c) => {
    const id = c.req.param('id');
    const existing = deps.mcpAuthRequestHub.getRequest(id);
    if (!existing) {
      return c.json({ error: 'MCP auth request not found or expired' }, 404);
    }
    const slug = (existing.toolkitSlug || existing.serverName).trim().toLowerCase();
    const catalog = await getComposioCatalog(deps.db, deps.sessionSecret);
    const match = catalog.toolkits.find((tk) => tk.slug.toLowerCase() === slug && tk.connected);
    if (!match) {
      return c.json({ connected: false, request: existing });
    }
    const resolved = deps.mcpAuthRequestHub.resolveConnected(id, {
      accountLabel: match.name,
    });
    return c.json({ connected: true, request: resolved });
  });

  app.post('/auth-requests/:id/skip', (c) => {
    const id = c.req.param('id');
    const existing = deps.mcpAuthRequestHub.getRequest(id);
    if (!existing) {
      return c.json({ error: 'MCP auth request not found or expired' }, 404);
    }
    const resolved = deps.mcpAuthRequestHub.resolveSkipped(id);
    return c.json({ status: 'skipped', request: resolved });
  });

  return app;
}
