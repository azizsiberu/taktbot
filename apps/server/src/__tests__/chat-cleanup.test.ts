import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { createTaktApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { createDatabase } from '../db/index.js';
import { seedDefaultData } from '../db/seed.js';
import { memoryEntries, messages, roomBotSessions, rooms } from '../db/schema.js';
import { AgyRunner } from '../runner/agy-runner.js';
import { SessionQueue } from '../runner/queue.js';
import { StreamHub } from '../runner/stream-hub.js';
import { MessageDispatcher } from '../services/dispatcher.js';
import { upsertBotSkill } from '../services/workspace.js';
import type { TaktSseEvent } from '@takt/shared';

function createTestEnv(tmpDir: string) {
  const dbPath = path.join(tmpDir, 'data', 'takt.db');
  const botsDir = path.join(tmpDir, 'bots');
  const { db, sqlite } = createDatabase(dbPath);
  const internalToken = 'test-internal-token';
  seedDefaultData(db, botsDir, { port: 3001, internalToken });

  const config: ServerConfig = {
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    dataDir: path.join(tmpDir, 'data'),
    dbPath,
    botsDir,
    agyBin: 'node',
    printTimeout: '10s',
    sessionSecret: 'test-session-secret',
    internalToken,
    webDistDir: path.join(tmpDir, 'web-dist'),
  };

  const { app, streamHub, dispatcher } = createTaktApp({ db, config });
  const authHeaders = { Authorization: `Bearer ${internalToken}` };
  return { db, sqlite, app, streamHub, dispatcher, config, authHeaders };
}

function callMcpTool(
  mcpPath: string,
  env: Record<string, string>,
  requests: Array<Record<string, unknown>>
): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...env },
      shell: false,
    });
    const responses: Array<Record<string, unknown>> = [];
    let buf = '';
    child.stdout.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      let nl: number;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) responses.push(JSON.parse(line) as Record<string, unknown>);
      }
    });
    child.on('error', reject);
    child.on('close', () => resolve(responses));

    for (const req of requests) {
      child.stdin.write(JSON.stringify(req) + '\n');
    }
    child.stdin.end();
  });
}

describe('chat history cleanup', () => {
  it('clears room history with preserveRunId while keeping skills, MCPs, and memories intact', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-cleanup-single-'));
    try {
      const { db, sqlite, app, streamHub, authHeaders } = createTestEnv(tmpDir);
      const chiefRow = db.select().from(rooms).where(eq(rooms.id, 'room_hq')).get();
      assert.ok(chiefRow);

      // Install a custom skill on @chief and add a global memory entry
      const botRes = await app.request('/api/bots', { headers: authHeaders });
      const { bots } = (await botRes.json()) as { bots: Array<{ id: string; cwd: string }> };
      const chiefBot = bots.find((b) => b.id === 'bot_chief');
      assert.ok(chiefBot);
      upsertBotSkill(chiefBot.cwd, {
        slug: 'custom-ops',
        name: 'custom-ops',
        description: 'Custom ops skill',
        content: '# Custom Ops',
      });

      const now = new Date().toISOString();
      db.insert(memoryEntries)
        .values({
          id: 'mem_1',
          slug: 'deploy-runbook',
          scope: 'global',
          scopeKey: 'global',
          title: 'Deploy Runbook',
          summary: 'Always run tests',
          contentMd: 'Always run tests before deploy.',
          tagsJson: '[]',
          pinned: true,
          createdByType: 'user',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      // Seed messages & session in #hq
      db.insert(messages)
        .values([
          {
            id: 'msg_old_1',
            roomId: 'room_hq',
            senderType: 'user',
            contentMd: 'Old user message',
            status: 'done',
            createdAt: now,
          },
          {
            id: 'msg_inflight',
            roomId: 'room_hq',
            senderType: 'bot',
            botId: 'bot_chief',
            runId: 'run_active_1',
            contentMd: 'Clearing now...',
            status: 'streaming',
            createdAt: now,
          },
        ])
        .run();

      db.insert(roomBotSessions)
        .values({
          roomId: 'room_hq',
          botId: 'bot_chief',
          agyConversationId: 'conv_old_123',
          lastActiveAt: now,
        })
        .run();

      const events: TaktSseEvent[] = [];
      const unsub = streamHub.subscribeGlobal((ev) => events.push(ev));

      const clearRes = await app.request('/api/rooms/room_hq/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ preserveRunId: 'run_active_1' }),
      });
      unsub();

      assert.equal(clearRes.status, 200);
      const clearData = (await clearRes.json()) as {
        cleared: boolean;
        deletedMessages: number;
        preservedMessageId: string | null;
      };
      assert.equal(clearData.cleared, true);
      assert.equal(clearData.preservedMessageId, 'msg_inflight');

      // Only the in-flight message remains
      const remainingMsgs = db.select().from(messages).where(eq(messages.roomId, 'room_hq')).all();
      assert.equal(remainingMsgs.length, 1);
      assert.equal(remainingMsgs[0].id, 'msg_inflight');

      // Session is cleared
      const remainingSessions = db
        .select()
        .from(roomBotSessions)
        .where(eq(roomBotSessions.roomId, 'room_hq'))
        .all();
      assert.equal(remainingSessions.length, 0);

      // SSE event emitted
      assert.ok(events.some((e) => e.type === 'room.cleared' && e.roomId === 'room_hq'));

      // Skills, MCPs, and Memories are preserved
      const wsRes = await app.request('/api/bots/bot_chief/workspace', { headers: authHeaders });
      const ws = (await wsRes.json()) as {
        skills: Array<{ slug: string }>;
        mcpServers: Array<{ name: string }>;
      };
      assert.ok(ws.skills.some((s) => s.slug === 'custom-ops'));
      assert.ok(ws.skills.some((s) => s.slug === 'chief-of-staff'));
      assert.ok(ws.mcpServers.some((m) => m.name === 'takt-control'));

      const mems = db.select().from(memoryEntries).all();
      assert.equal(mems.length, 1);
      assert.equal(mems[0].slug, 'deploy-runbook');

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('clears all chats and optionally deletes child threads while preserving core rooms and skills', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-cleanup-all-'));
    try {
      const { db, sqlite, app, authHeaders } = createTestEnv(tmpDir);
      const now = new Date().toISOString();

      // Create a child thread under #hq
      const threadRes = await app.request('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ title: 'Temp Thread', parentRoomId: 'room_hq', type: 'group' }),
      });
      assert.equal(threadRes.status, 201);
      const { room: threadRoom } = (await threadRes.json()) as { room: { id: string } };

      db.insert(messages)
        .values([
          {
            id: 'msg_hq_1',
            roomId: 'room_hq',
            senderType: 'user',
            contentMd: 'Hello HQ',
            status: 'done',
            createdAt: now,
          },
          {
            id: 'msg_thread_1',
            roomId: threadRoom.id,
            senderType: 'user',
            contentMd: 'Hello Thread',
            status: 'done',
            createdAt: now,
          },
        ])
        .run();

      const clearAllRes = await app.request('/api/rooms/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ deleteThreads: true }),
      });
      assert.equal(clearAllRes.status, 200);
      const data = (await clearAllRes.json()) as {
        cleared: boolean;
        clearedRooms: number;
        deletedThreads: number;
      };
      assert.equal(data.cleared, true);
      assert.equal(data.deletedThreads, 1);
      assert.ok(data.clearedRooms >= 1);

      // Core #hq still exists, child thread is deleted, all messages are gone
      assert.ok(db.select().from(rooms).where(eq(rooms.id, 'room_hq')).get());
      assert.equal(db.select().from(rooms).where(eq(rooms.id, threadRoom.id)).get(), undefined);
      assert.equal(db.select().from(messages).all().length, 0);

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('takt-control MCP exposes cleanup tools, executes them, and protects core rooms from deletion', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-cleanup-mcp-'));
    let server: http.Server | null = null;
    try {
      const { db, sqlite, app, config, authHeaders } = createTestEnv(tmpDir);

      // Spin up a real ephemeral HTTP server for the MCP child process
      server = http.createServer(async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
        const url = `http://127.0.0.1${req.url || '/'}`;
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers[k] = v;
        }
        const honoRes = await app.request(url, {
          method: req.method,
          headers,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
        });
        res.statusCode = honoRes.status;
        honoRes.headers.forEach((v, k) => res.setHeader(k, v));
        const arrBuf = await honoRes.arrayBuffer();
        res.end(Buffer.from(arrBuf));
      });

      await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address() as { port: number };
      const apiUrl = `http://127.0.0.1:${addr.port}`;

      // Create a secondary group room
      const secRes = await app.request('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ title: 'scratch-room', type: 'group' }),
      });
      const { room: scratchRoom } = (await secRes.json()) as { room: { id: string } };

      // Create a child thread under scratch-room to verify cascade deletion
      const childRes = await fetch(`${apiUrl}/api/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.internalToken}`,
        },
        body: JSON.stringify({
          title: 'scratch-child-thread',
          type: 'group',
          parentRoomId: scratchRoom.id,
          participantBotIds: ['bot_chief'],
          defaultBotId: 'bot_chief',
        }),
      });
      assert.equal(childRes.status, 201);
      const { room: scratchChild } = (await childRes.json()) as { room: { id: string } };

      // Create a specialist bot to test takt_delete_bot
      const botRes = await fetch(`${apiUrl}/api/bots`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.internalToken}`,
        },
        body: JSON.stringify({
          handle: '@tempbot',
          name: 'Temp Bot',
          permissionMode: 'workspace',
        }),
      });
      assert.equal(botRes.status, 201);
      const { bot: tempBot } = (await botRes.json()) as { bot: { id: string } };

      const mcpPath = path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../mcp/takt-control-mcp.mjs'
      );

      const responses = await callMcpTool(
        mcpPath,
        {
          TAKT_API_URL: apiUrl,
          TAKT_INTERNAL_TOKEN: config.internalToken,
          TAKT_ROOM_ID: 'room_hq',
          TAKT_BOT_ID: 'bot_chief',
        },
        [
          { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
          { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
          {
            jsonrpc: '2.0',
            id: 3,
            method: 'tools/call',
            params: { name: 'takt_delete_room', arguments: { room: 'room_hq' } },
          },
          {
            jsonrpc: '2.0',
            id: 4,
            method: 'tools/call',
            params: { name: 'takt_delete_room', arguments: { room: 'scratch-room' } },
          },
          {
            jsonrpc: '2.0',
            id: 5,
            method: 'tools/call',
            params: { name: 'takt_clear_room_history', arguments: {} },
          },
          {
            jsonrpc: '2.0',
            id: 6,
            method: 'tools/call',
            params: { name: 'takt_delete_bot', arguments: { bot: '@chief' } },
          },
          {
            jsonrpc: '2.0',
            id: 7,
            method: 'tools/call',
            params: { name: 'takt_delete_bot', arguments: { bot: '@tempbot', deleteWorkspace: true } },
          },
        ]
      );

      const byId = (id: number) => {
        const match = responses.find((r) => r.id === id);
        assert.ok(match, `Missing JSON-RPC response for id=${id}`);
        return match;
      };

      const toolsList = (byId(2).result as { tools: Array<{ name: string }> }).tools.map(
        (t) => t.name
      );
      assert.ok(toolsList.includes('takt_clear_room_history'));
      assert.ok(toolsList.includes('takt_clear_all_chats'));
      assert.ok(toolsList.includes('takt_delete_room'));
      assert.ok(toolsList.includes('takt_delete_bot'));

      // Deleting #hq should return an error
      assert.equal((byId(3).result as { isError?: boolean }).isError, true);

      // Deleting secondary group room should succeed AND cascade-delete its child thread
      assert.notEqual((byId(4).result as { isError?: boolean }).isError, true);
      assert.equal(db.select().from(rooms).where(eq(rooms.id, scratchRoom.id)).get(), undefined);
      assert.equal(db.select().from(rooms).where(eq(rooms.id, scratchChild.id)).get(), undefined);

      // Clearing current room (#hq) should succeed
      assert.notEqual((byId(5).result as { isError?: boolean }).isError, true);

      // Deleting @chief must be rejected; deleting @tempbot must succeed
      assert.equal((byId(6).result as { isError?: boolean }).isError, true);
      assert.notEqual((byId(7).result as { isError?: boolean }).isError, true);
      const botsRes = await fetch(`${apiUrl}/api/bots`, {
        headers: { Authorization: `Bearer ${config.internalToken}` },
      });
      const botsData = (await botsRes.json()) as { bots: Array<{ id: string }> };
      assert.ok(!botsData.bots.some((b) => b.id === tempBot.id));

      sqlite.close();
    } finally {
      server?.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
