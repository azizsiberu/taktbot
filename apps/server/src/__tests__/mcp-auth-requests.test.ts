import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TaktSseEvent } from '@takt/shared';
import { createTaktApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { createDatabase } from '../db/index.js';
import { seedDefaultData } from '../db/seed.js';
import { listBotMcpServers } from '../services/workspace.js';

function createTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-mcp-auth-test-'));
  const dbPath = path.join(dir, 'takt.db');
  const botsDir = path.join(dir, 'bots');
  const { db, sqlite } = createDatabase(dbPath);
  const config: ServerConfig = {
    host: '127.0.0.1',
    port: 0,
    dataDir: dir,
    dbPath,
    botsDir,
    webDistDir: path.join(dir, 'no-web-dist'),
    agyBin: 'agy',
    authPassword: '',
    authToken: 'test-token',
    internalToken: 'test-token',
    printTimeout: '30s',
  };
  seedDefaultData(db, botsDir, { port: 3001, internalToken: 'test-token' });
  const ctx = createTaktApp({ config, db });
  return {
    dir,
    db,
    sqlite,
    botsDir,
    ctx,
    authHeaders: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    cleanup: () => {
      sqlite.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('in-chat MCP auth card creates SSE request, saves per-bot API key MCP, and resolves live', async () => {
  const env = createTempEnv();
  const seenEvents: TaktSseEvent[] = [];
  const unsubscribe = env.ctx.streamHub.subscribeRoom('room_hq', (ev) => seenEvents.push(ev));

  try {
    const createRes = await env.ctx.app.request('/api/mcp/auth-requests', {
      method: 'POST',
      headers: env.authHeaders,
      body: JSON.stringify({
        roomId: 'room_hq',
        botId: 'bot_chief',
        serverName: 'custom-api',
        title: 'Connect Custom API MCP',
        kind: 'bearer',
        serverUrl: 'https://mcp.custom.test/mcp',
        headerName: 'X-API-Key',
        scope: 'bots',
        wait: false,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { status: string; request: { id: string } };
    assert.equal(created.status, 'pending');
    assert.ok(seenEvents.some((e) => e.type === 'mcp.auth.created'));

    const connectRes = await env.ctx.app.request(
      `/api/mcp/auth-requests/${created.request.id}/connect`,
      {
        method: 'POST',
        headers: env.authHeaders,
        body: JSON.stringify({
          authMethod: 'bearer',
          serverUrl: 'https://mcp.custom.test/mcp',
          token: 'secret_key_12345',
          headerName: 'X-API-Key',
          scope: 'bots',
        }),
      }
    );
    assert.equal(connectRes.status, 200);
    const connected = (await connectRes.json()) as { status: string };
    assert.equal(connected.status, 'connected');

    assert.ok(
      seenEvents.some((e) => e.type === 'mcp.auth.resolved' && e.request.status === 'connected')
    );

    const chiefServers = listBotMcpServers(path.join(env.botsDir, 'chief'));
    const match = chiefServers.find((s) => s.name === 'custom-api');
    assert.ok(match, 'MCP server should be persisted to chief workspace');
    assert.equal(match?.url, 'https://mcp.custom.test/mcp');
    assert.equal(match?.headers?.['X-API-Key'], 'secret_key_12345');

    // Verify /api/mcp/summary reports the configured server and settingsLocation
    const summaryRes = await env.ctx.app.request('/api/mcp/summary?botId=bot_chief', {
      headers: env.authHeaders,
    });
    assert.equal(summaryRes.status, 200);
    const summary = (await summaryRes.json()) as {
      workspaceServers: Array<{ name: string }>;
      settingsLocation: string;
    };
    assert.ok(summary.workspaceServers.some((s) => s.name === 'custom-api'));
    assert.ok(summary.settingsLocation.includes('Extensions Studio'));
  } finally {
    unsubscribe();
    env.cleanup();
  }
});

test('in-chat MCP auth card supports skipping cleanly', async () => {
  const env = createTempEnv();
  try {
    const createRes = await env.ctx.app.request('/api/mcp/auth-requests', {
      method: 'POST',
      headers: env.authHeaders,
      body: JSON.stringify({
        roomId: 'room_hq',
        botId: 'bot_chief',
        serverName: 'supabase',
        kind: 'oauth',
        serverUrl: 'https://mcp.supabase.com/mcp',
        wait: false,
      }),
    });
    const created = (await createRes.json()) as { request: { id: string } };

    const skipRes = await env.ctx.app.request(
      `/api/mcp/auth-requests/${created.request.id}/skip`,
      { method: 'POST', headers: env.authHeaders }
    );
    assert.equal(skipRes.status, 200);
    const skipped = (await skipRes.json()) as { status: string; request: { status: string } };
    assert.equal(skipped.status, 'skipped');
    assert.equal(skipped.request.status, 'skipped');
  } finally {
    env.cleanup();
  }
});
