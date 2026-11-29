import { spawn } from 'node:child_process';
import { Hono } from 'hono';
import { PLUGIN_CATALOG, type AgyPlugin, type PluginsResponse } from '@takt/shared';
import type { AgyRunner } from '../runner/agy-runner.js';

function runAgyPluginCmd(
  agyBin: string,
  args: string[],
  timeoutMs = 90_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let finished = false;

    const child = spawn(agyBin, ['plugin', ...args], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        resolve({ code: 124, stdout, stderr: stderr || 'Command timed out' });
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: err.message });
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function isSafeTarget(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('-')) return false;
  if (/[\r\n\0]/.test(trimmed)) return false;
  return true;
}

function isSafePluginName(value: string): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(value);
}

async function listInstalledPlugins(agyBin: string): Promise<AgyPlugin[]> {
  const res = await runAgyPluginCmd(agyBin, ['list', '--json'], 15_000);
  if (res.code !== 0) return [];
  try {
    const parsed = JSON.parse(res.stdout) as Array<Partial<AgyPlugin>>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is Partial<AgyPlugin> & { name: string } => typeof p?.name === 'string')
      .map((p) => ({
        name: p.name,
        enabled: Boolean(p.enabled),
        version: p.version,
        source: p.source,
        path: p.path,
        skills: Array.isArray(p.skills) ? p.skills : [],
        mcpServers: Array.isArray(p.mcpServers) ? p.mcpServers : [],
      }));
  } catch {
    return [];
  }
}

export function createPluginsRoutes(deps: { runner: AgyRunner }): Hono {
  const app = new Hono();

  app.get('/', async (c) => {
    const status = deps.runner.detectStatus();
    const plugins = status.available
      ? await listInstalledPlugins(deps.runner.getResolvedBinary())
      : [];

    const payload: PluginsResponse = {
      agyAvailable: status.available,
      plugins,
      catalog: PLUGIN_CATALOG,
    };
    return c.json(payload);
  });

  app.post('/install', async (c) => {
    const status = deps.runner.detectStatus();
    if (!status.available) {
      return c.json({ error: 'agy CLI binary is not installed on this server' }, 400);
    }

    const body = (await c.req.json().catch(() => ({}))) as { target?: string };
    const target = body.target?.trim() ?? '';
    if (!isSafeTarget(target)) {
      return c.json({ error: 'Invalid plugin target' }, 400);
    }

    const agyBin = deps.runner.getResolvedBinary();
    const res = await runAgyPluginCmd(agyBin, ['install', target], 120_000);
    const plugins = await listInstalledPlugins(agyBin);

    if (res.code !== 0) {
      return c.json(
        {
          error: (res.stderr || res.stdout || `Install failed (exit ${res.code})`).trim(),
          plugins,
        },
        400
      );
    }

    return c.json(
      {
        installed: true,
        target,
        output: (res.stdout || res.stderr).trim(),
        plugins,
      },
      201
    );
  });

  app.post('/:name/enable', async (c) => {
    const status = deps.runner.detectStatus();
    if (!status.available) {
      return c.json({ error: 'agy CLI binary is not installed on this server' }, 400);
    }

    const name = c.req.param('name');
    if (!isSafePluginName(name)) {
      return c.json({ error: 'Invalid plugin name' }, 400);
    }

    const agyBin = deps.runner.getResolvedBinary();
    const res = await runAgyPluginCmd(agyBin, ['enable', name], 30_000);
    const plugins = await listInstalledPlugins(agyBin);

    if (res.code !== 0) {
      return c.json({ error: (res.stderr || res.stdout || 'Failed to enable plugin').trim(), plugins }, 400);
    }
    return c.json({ enabled: true, name, output: res.stdout.trim(), plugins });
  });

  app.post('/:name/disable', async (c) => {
    const status = deps.runner.detectStatus();
    if (!status.available) {
      return c.json({ error: 'agy CLI binary is not installed on this server' }, 400);
    }

    const name = c.req.param('name');
    if (!isSafePluginName(name)) {
      return c.json({ error: 'Invalid plugin name' }, 400);
    }

    const agyBin = deps.runner.getResolvedBinary();
    const res = await runAgyPluginCmd(agyBin, ['disable', name], 30_000);
    const plugins = await listInstalledPlugins(agyBin);

    if (res.code !== 0) {
      return c.json({ error: (res.stderr || res.stdout || 'Failed to disable plugin').trim(), plugins }, 400);
    }
    return c.json({ disabled: true, name, output: res.stdout.trim(), plugins });
  });

  app.delete('/:name', async (c) => {
    const status = deps.runner.detectStatus();
    if (!status.available) {
      return c.json({ error: 'agy CLI binary is not installed on this server' }, 400);
    }

    const name = c.req.param('name');
    if (!isSafePluginName(name)) {
      return c.json({ error: 'Invalid plugin name' }, 400);
    }

    const agyBin = deps.runner.getResolvedBinary();
    const res = await runAgyPluginCmd(agyBin, ['uninstall', name], 30_000);
    const plugins = await listInstalledPlugins(agyBin);

    if (res.code !== 0) {
      return c.json({ error: (res.stderr || res.stdout || 'Failed to uninstall plugin').trim(), plugins }, 400);
    }
    return c.json({ deleted: true, name, output: res.stdout.trim(), plugins });
  });

  return app;
}
