import crypto from 'node:crypto';
import { Hono } from 'hono';
import type {
  ImportMemoryUrlInput,
  MemoryScope,
  UpdateMemoryInput,
  UpsertMemoryInput,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import type { StreamHub } from '../runner/stream-hub.js';
import type { MessageDispatcher } from '../services/dispatcher.js';
import {
  buildMemoryPromptContext,
  deleteMemoryEntry,
  formatMemoriesExportMarkdown,
  getMemoryEntry,
  importMemoryFromUrl,
  listAndSearchMemories,
  type MemoryCaller,
  updateMemoryById,
  upsertMemory,
} from '../services/memories.js';
import { sanitizeSlug } from '../services/workspace.js';

function statusOf(err: unknown): 400 | 403 | 404 | 409 | 500 {
  const code = (err as { statusCode?: number }).statusCode;
  if (code === 400 || code === 403 || code === 404 || code === 409) return code;
  return 500;
}

function parseScope(raw: string | undefined | null): MemoryScope | undefined {
  if (raw === 'global' || raw === 'room' || raw === 'bot') return raw;
  return undefined;
}

export function createMemoriesRoutes(deps: {
  db: TaktDb;
  sessionSecret: string;
  streamHub: StreamHub;
  dispatcher: MessageDispatcher;
  internalToken?: string;
}): Hono {
  const app = new Hono();

  const isBotToken = (authHeader: string | undefined): boolean => {
    if (!deps.internalToken || !authHeader?.startsWith('Bearer ')) return false;
    const token = Buffer.from(authHeader.slice('Bearer '.length).trim());
    const expected = Buffer.from(deps.internalToken);
    return token.length === expected.length && crypto.timingSafeEqual(token, expected);
  };

  const resolveCaller = (c: { req: { header: (name: string) => string | undefined } }): MemoryCaller => {
    const runId = c.req.header('x-takt-run-id')?.trim();
    const runToken = c.req.header('x-takt-task-token')?.trim();
    if (runId && runToken) {
      const verified = deps.dispatcher.verifyRunCaller(runId, runToken);
      return {
        kind: 'bot',
        botId: verified.botId,
        roomId: verified.roomId,
        runId,
        messageId: verified.messageId,
      };
    }

    if (isBotToken(c.req.header('authorization'))) {
      const botId = c.req.header('x-takt-bot-id')?.trim();
      const roomId = c.req.header('x-takt-room-id')?.trim() || null;
      if (!botId) {
        throw Object.assign(new Error('Bot identity header (x-takt-bot-id) is required'), {
          statusCode: 403,
        });
      }
      return {
        kind: 'bot',
        botId,
        roomId,
      };
    }

    return { kind: 'owner' };
  };

  app.get('/', (c) => {
    try {
      const caller = resolveCaller(c);
      const q = c.req.query('q') ?? '';
      const scope = parseScope(c.req.query('scope'));
      const roomId = c.req.query('roomId')?.trim() || null;
      const botId = c.req.query('botId')?.trim() || null;
      const tag = c.req.query('tag')?.trim() || undefined;
      const pinnedOnly = c.req.query('pinned') === '1' || c.req.query('pinned') === 'true';
      const limitRaw = Number(c.req.query('limit') ?? 100);
      const limit = Number.isFinite(limitRaw) ? limitRaw : 100;

      const data = listAndSearchMemories({
        db: deps.db,
        caller,
        query: q,
        scope,
        roomId,
        botId,
        tag,
        pinnedOnly,
        limit,
      });

      return c.json(data);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to list memories' },
        statusOf(err)
      );
    }
  });

  app.get('/context', (c) => {
    try {
      const caller = resolveCaller(c);
      const roomId =
        caller.kind === 'bot' ? caller.roomId : c.req.query('roomId')?.trim() || null;
      const botId =
        caller.kind === 'bot' ? caller.botId : c.req.query('botId')?.trim() || null;
      const { preview } = buildMemoryPromptContext(deps.db, { roomId, botId });
      return c.json({ context: preview });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to load memory context' },
        statusOf(err)
      );
    }
  });

  app.get('/export', (c) => {
    try {
      const caller = resolveCaller(c);
      const id = c.req.query('id')?.trim();
      if (id) {
        const entry = getMemoryEntry({ db: deps.db, caller, idOrSlug: id });
        const md = formatMemoriesExportMarkdown([entry]);
        return new Response(md, {
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `attachment; filename="${entry.slug}.md"`,
          },
        });
      }

      const scope = parseScope(c.req.query('scope'));
      const roomId = c.req.query('roomId')?.trim() || null;
      const botId = c.req.query('botId')?.trim() || null;
      const q = c.req.query('q') ?? '';
      const tag = c.req.query('tag')?.trim() || undefined;
      const { entries } = listAndSearchMemories({
        db: deps.db,
        caller,
        query: q,
        scope,
        roomId,
        botId,
        tag,
        limit: 250,
      });
      const md = formatMemoriesExportMarkdown(entries);
      const suffix = sanitizeSlug(scope || 'all');
      return new Response(md, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="takt-knowledge-${suffix}.md"`,
        },
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to export memories' },
        statusOf(err)
      );
    }
  });

  app.get('/:id', (c) => {
    try {
      const caller = resolveCaller(c);
      const idOrSlug = c.req.param('id');
      const scope = parseScope(c.req.query('scope'));
      const roomId = c.req.query('roomId')?.trim() || null;
      const botId = c.req.query('botId')?.trim() || null;
      const entry = getMemoryEntry({
        db: deps.db,
        caller,
        idOrSlug,
        scope,
        roomId,
        botId,
      });
      return c.json({ entry });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Memory entry not found' },
        statusOf(err)
      );
    }
  });

  app.post('/', async (c) => {
    try {
      const caller = resolveCaller(c);
      const body = (await c.req.json().catch(() => ({}))) as Partial<UpsertMemoryInput>;
      const result = upsertMemory({
        db: deps.db,
        sessionSecret: deps.sessionSecret,
        streamHub: deps.streamHub,
        caller,
        input: {
          slug: body.slug,
          title: body.title ?? '',
          summary: body.summary,
          contentMd: body.contentMd ?? '',
          scope: parseScope(body.scope),
          roomId: body.roomId ?? null,
          botId: body.botId ?? null,
          tags: body.tags,
          pinned: body.pinned,
          sourceMessageId: body.sourceMessageId ?? null,
        },
      });
      return c.json(result, result.action === 'created' ? 201 : 200);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to save memory' },
        statusOf(err)
      );
    }
  });

  app.post('/import-url', async (c) => {
    try {
      const caller = resolveCaller(c);
      const body = (await c.req.json().catch(() => ({}))) as Partial<ImportMemoryUrlInput>;
      if (!body.url?.trim()) {
        return c.json({ error: 'Markdown URL is required' }, 400);
      }
      const result = await importMemoryFromUrl({
        db: deps.db,
        sessionSecret: deps.sessionSecret,
        streamHub: deps.streamHub,
        caller,
        input: {
          url: body.url,
          title: body.title,
          slug: body.slug,
          scope: parseScope(body.scope),
          roomId: body.roomId ?? null,
          botId: body.botId ?? null,
          tags: body.tags,
          pinned: body.pinned,
        },
      });
      return c.json(result, result.action === 'created' ? 201 : 200);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to import Markdown URL' },
        statusOf(err)
      );
    }
  });

  app.patch('/:id', async (c) => {
    try {
      const caller = resolveCaller(c);
      const id = c.req.param('id');
      const body = (await c.req.json().catch(() => ({}))) as Partial<UpdateMemoryInput>;
      const entry = updateMemoryById({
        db: deps.db,
        sessionSecret: deps.sessionSecret,
        streamHub: deps.streamHub,
        caller,
        id,
        patch: {
          slug: body.slug,
          title: body.title,
          summary: body.summary,
          contentMd: body.contentMd,
          scope: body.scope !== undefined ? parseScope(body.scope) : undefined,
          roomId: body.roomId,
          botId: body.botId,
          tags: body.tags,
          pinned: body.pinned,
        },
      });
      return c.json({ entry });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to update memory' },
        statusOf(err)
      );
    }
  });

  app.delete('/:id', (c) => {
    try {
      const caller = resolveCaller(c);
      const idOrSlug = c.req.param('id');
      const scope = parseScope(c.req.query('scope'));
      const deleted = deleteMemoryEntry({
        db: deps.db,
        streamHub: deps.streamHub,
        caller,
        idOrSlug,
        scope,
      });
      return c.json({ deleted: true, entry: deleted });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Failed to delete memory' },
        statusOf(err)
      );
    }
  });

  return app;
}
