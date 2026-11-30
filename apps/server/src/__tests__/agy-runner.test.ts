import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import type { Bot, TaktSseEvent } from '@takt/shared';
import { createTaktApp } from '../app.js';
import type { ServerConfig } from '../config.js';
import { createDatabase } from '../db/index.js';
import { seedDefaultData } from '../db/seed.js';
import { parseAgyStreamLine } from '../runner/agy-parser.js';
import {
  AgyRunner,
  buildAgyArgs,
  buildSshExecSpec,
  computeRemoteBotDir,
  quotePosix,
  quotePosixPath,
} from '../runner/agy-runner.js';
import { SessionQueue } from '../runner/queue.js';
import { extractMentionedHandles } from '../services/dispatcher.js';

function makeBot(cwd: string, overrides: Partial<Bot> = {}): Bot {
  const now = new Date().toISOString();
  return {
    id: 'bot_test',
    handle: '@coder',
    name: 'Coder',
    tagline: 'Test bot',
    color: '#5B8DEF',
    cwd,
    agentName: null,
    model: 'gemini-2.5-pro',
    permissionMode: 'workspace',
    systemRules: '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('parseAgyStreamLine', () => {
  it('parses init, step_update tool & text_delta, and result events', () => {
    const init = parseAgyStreamLine(
      JSON.stringify({
        event: 'init',
        conversation_id: 'conv_123',
        init: { cwd: '/bots/coder', tools: ['read_file'], permission_mode: 'request-review' },
      })
    );
    assert.equal(init.kind, 'init');
    if (init.kind === 'init') {
      assert.equal(init.conversationId, 'conv_123');
      assert.deepEqual(init.tools, ['read_file']);
    }

    const toolDone = parseAgyStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv_123',
          step_index: 2,
          state: 'DONE',
          step_type: 'tool',
          tool_name: 'run_command',
          duration_seconds: 0.42,
          tool_info: {
            name: 'run_command',
            parameters: { CommandLine: 'ls' },
            output: 'README.md\n',
          },
        },
      })
    );
    assert.equal(toolDone.kind, 'tool_update');
    if (toolDone.kind === 'tool_update') {
      assert.equal(toolDone.state, 'done');
      assert.equal(toolDone.toolName, 'run_command');
      assert.equal(toolDone.durationSeconds, 0.42);
    }

    const delta = parseAgyStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv_123',
          step_index: 3,
          state: 'ACTIVE',
          step_type: 'agent_response',
          text_delta: 'Hello ',
        },
      })
    );
    assert.equal(delta.kind, 'text_delta');
    if (delta.kind === 'text_delta') {
      assert.equal(delta.delta, 'Hello ');
    }

    const res = parseAgyStreamLine(
      JSON.stringify({
        event: 'result',
        result: {
          conversation_id: 'conv_123',
          status: 'SUCCESS',
          response: 'Hello world',
          duration_seconds: 1.5,
          usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
        },
      })
    );
    assert.equal(res.kind, 'result');
    if (res.kind === 'result') {
      assert.equal(res.status, 'SUCCESS');
      assert.equal(res.usage?.totalTokens, 120);
    }
  });
});

describe('buildAgyArgs & extractMentionedHandles', () => {
  it('maps permission modes and flags accurately', () => {
    const args = buildAgyArgs({
      prompt: 'Check leaks',
      conversationId: 'conv_abc',
      bot: makeBot('/tmp/coder', { permissionMode: 'sandbox', agentName: 'reviewer' }),
      printTimeout: '120s',
    });
    assert.deepEqual(args, [
      '-p',
      'Check leaks',
      '--output-format',
      'stream-json',
      '--conversation',
      'conv_abc',
      '--agent',
      'reviewer',
      '--model',
      'gemini-2.5-pro',
      '--print-timeout',
      '120s',
      '--sandbox',
    ]);
  });

  it('extracts unique @mentions while ignoring email addresses', () => {
    const handles = extractMentionedHandles(
      '@coder check bug then notify user@example.com and @ops and @coder again'
    );
    assert.deepEqual(handles, ['@coder', '@ops']);
  });
});

describe('SessionQueue', () => {
  it('serializes same-session work while allowing parallel cross-bot work', async () => {
    const queue = new SessionQueue();
    const order: string[] = [];

    const p1 = queue.enqueue('room1:bot1', async () => {
      order.push('b1-start');
      await new Promise((r) => setTimeout(r, 40));
      order.push('b1-end');
    });

    const p2 = queue.enqueue('room1:bot1', async () => {
      order.push('b1-second-start');
    });

    const p3 = queue.enqueue('room1:bot2', async () => {
      order.push('b2-start');
    });

    await Promise.all([p1, p2, p3]);
    assert.ok(order.indexOf('b1-end') < order.indexOf('b1-second-start'));
    assert.ok(order.indexOf('b2-start') < order.indexOf('b1-end'));
  });
});

describe('AgyRunner & Takt API integration', () => {
  it('streams NDJSON events and supports cancellation via SIGTERM', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-runner-'));
    try {
      const botDir = path.join(tmpDir, 'coder');
      fs.mkdirSync(botDir, { recursive: true });

      const runner = new AgyRunner({ agyBin: 'agy', requestedMode: 'mock' });
      const events: TaktSseEvent[] = [];

      const res = await runner.run({
        runId: 'run_1',
        roomId: 'room_1',
        messageId: 'msg_1',
        bot: makeBot(botDir),
        prompt: 'Inspect memory leak',
        conversationId: null,
        printTimeout: '60s',
        onEvent: (e) => events.push(e),
      });

      assert.equal(res.status, 'done');
      assert.ok(res.conversationId);
      assert.ok(res.contentMd.length > 0);
      assert.ok(res.traces.length >= 1);
      // Verify Reply-First multi-bubble segments: text -> tool -> text
      assert.ok(res.segments.length >= 3);
      assert.equal(res.segments[0].kind, 'text');
      assert.equal(res.segments[1].kind, 'tool');
      assert.equal(res.segments[res.segments.length - 1].kind, 'text');
      assert.ok(events.some((e) => e.type === 'run.init'));
      assert.ok(events.some((e) => e.type === 'tool.start'));
      assert.ok(events.some((e) => e.type === 'tool.end'));
      assert.ok(events.some((e) => e.type === 'message.delta'));
      assert.ok(events.some((e) => e.type === 'run.done'));

      // Verify cancellation kills a slow run cleanly
      const slowEvents: TaktSseEvent[] = [];
      const slowPromise = runner.run({
        runId: 'run_cancel',
        roomId: 'room_1',
        messageId: 'msg_2',
        bot: makeBot(botDir),
        prompt: 'slow-test please',
        conversationId: res.conversationId,
        printTimeout: '60s',
        onEvent: (e) => slowEvents.push(e),
      });

      await new Promise((r) => setTimeout(r, 350));
      const didCancel = runner.cancel('run_cancel');
      assert.equal(didCancel, true);
      const cancelRes = await slowPromise;
      assert.equal(cancelRes.status, 'canceled');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves CRUD, multi-bot @mention dispatch, and markdown export over Hono', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-api-'));
    try {
      const dbPath = path.join(tmpDir, 'data', 'takt.db');
      const botsDir = path.join(tmpDir, 'bots');
      const { db, sqlite } = createDatabase(dbPath);
      seedDefaultData(db, botsDir);

      const config: ServerConfig = {
        port: 0,
        host: '127.0.0.1',
        nodeEnv: 'test',
        dataDir: path.join(tmpDir, 'data'),
        dbPath,
        botsDir,
        agyBin: 'agy',
        agyMode: 'mock',
        printTimeout: '60s',
        authPassword: '',
        authToken: '',
        disableAuth: true,
        sessionSecret: 'test-secret',
        internalToken: 'test-internal',
        webDistDir: path.join(tmpDir, 'no-dist'),
      };

      const { app, runner } = createTaktApp({ config, db });

      const waitForIdle = async () => {
        for (let i = 0; i < 80; i++) {
          await new Promise((r) => setTimeout(r, 150));
          if (runner.listActiveRuns().length === 0) break;
        }
      };

      const healthRes = await app.request('/api/health');
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { status: string; agyMode: string };
      assert.equal(health.status, 'ok');
      assert.equal(health.agyMode, 'mock');

      // Fresh workspace starts cleanly with ONLY @chief (no pre-made default bots)
      const initialBotsRes = await app.request('/api/bots');
      assert.equal(initialBotsRes.status, 200);
      const initialBots = (await initialBotsRes.json()) as { bots: Array<{ id: string; handle: string }> };
      assert.equal(initialBots.bots.length, 1);
      assert.equal(initialBots.bots[0].id, 'bot_chief');
      assert.equal(initialBots.bots[0].handle, '@chief');

      // Recruit @coder and @ops via API (auto-enrolls them into #hq)
      const createCoder = await app.request('/api/bots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: '@coder',
          name: 'Coder',
          tagline: 'Systems engineer',
          permissionMode: 'workspace',
        }),
      });
      assert.equal(createCoder.status, 201);
      const coderBot = ((await createCoder.json()) as { bot: { id: string } }).bot;

      const createOps = await app.request('/api/bots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handle: '@ops',
          name: 'Ops',
          tagline: 'Infrastructure SRE',
          permissionMode: 'sandbox',
        }),
      });
      assert.equal(createOps.status, 201);
      const opsBot = ((await createOps.json()) as { bot: { id: string } }).bot;

      // Create a multi-bot group room for @coder + @ops
      const createRoomRes = await app.request('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'backend-refactor',
          type: 'group',
          defaultBotId: coderBot.id,
          participantBotIds: [coderBot.id, opsBot.id],
          autoRelay: true,
          maxRelayHops: 3,
        }),
      });
      assert.equal(createRoomRes.status, 201);
      const studioRoom = ((await createRoomRes.json()) as { room: { id: string } }).room;

      // Dispatch to two bots in parallel via @mention
      const sendRes = await app.request(`/api/rooms/${studioRoom.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '@coder and @ops audit this deploy' }),
      });
      assert.equal(sendRes.status, 201);
      const sent = (await sendRes.json()) as { runs: Array<{ runId: string; botId: string }> };
      assert.equal(sent.runs.length, 2);

      // Wait for simulated runs to finish
      await waitForIdle();

      const exportRes = await app.request(`/api/rooms/${studioRoom.id}/export`);
      assert.equal(exportRes.status, 200);
      const md = await exportRes.text();
      assert.ok(md.includes('# #backend-refactor'));
      assert.ok(md.includes('@coder'));
      assert.ok(md.includes('@ops'));

      // Verify Skills & MCP CRUD writes directly to .agents workspace files
      const skillRes = await app.request(`/api/bots/${coderBot.id}/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'sql-check',
          description: 'Audit SQLite migrations',
          content: '# SQL Check\nVerify WAL and foreign keys.',
        }),
      });
      assert.equal(skillRes.status, 201);
      const skillBody = (await skillRes.json()) as { workspace: { skills: Array<{ slug: string }> } };
      assert.ok(skillBody.workspace.skills.some((s) => s.slug === 'sql-check'));

      const mcpRes = await app.request(`/api/bots/${coderBot.id}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'custom-http',
          transport: 'http',
          url: 'https://mcp.example.com/sse',
        }),
      });
      assert.equal(mcpRes.status, 201);
      const mcpBody = (await mcpRes.json()) as { workspace: { mcpServers: Array<{ name: string }> } };
      assert.ok(mcpBody.workspace.mcpServers.some((m) => m.name === 'custom-http'));

      // Verify bot-to-bot automatic relay (@coder hands off to @ops in group room)
      const relaySend = await app.request(`/api/rooms/${studioRoom.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '@coder kolaborasi dan handoff review deploy' }),
      });
      assert.equal(relaySend.status, 201);

      // Wait for @coder + relayed @ops to settle completely
      await new Promise((r) => setTimeout(r, 2500));
      await waitForIdle();
      await new Promise((r) => setTimeout(r, 250));

      const msgRes = await app.request(`/api/rooms/${studioRoom.id}/messages`);
      assert.equal(msgRes.status, 200);
      const msgData = (await msgRes.json()) as {
        messages: Array<{ botId: string | null; triggeredByBotId: string | null; relayHop: number; status: string }>;
      };
      const relayedMsg = msgData.messages.find(
        (m) => m.botId === opsBot.id && m.triggeredByBotId === coderBot.id && m.relayHop === 1
      );
      assert.ok(relayedMsg, 'Expected @coder to automatically relay to @ops with relayHop=1');
      assert.equal(relayedMsg.status, 'done');

      // Verify @chief bot and #hq room are seeded with takt-control MCP in .agents/mcp_config.json
      const chiefWsRes = await app.request('/api/bots/bot_chief/workspace');
      assert.equal(chiefWsRes.status, 200);
      const chiefWs = (await chiefWsRes.json()) as {
        skills: Array<{ slug: string }>;
        mcpServers: Array<{ name: string }>;
      };
      assert.ok(chiefWs.skills.some((s) => s.slug === 'chief-of-staff'));
      assert.ok(chiefWs.mcpServers.some((m) => m.name === 'takt-control'));

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('takt-control MCP server speaks JSON-RPC 2.0 initialize and tools/list', async () => {
    const mcpPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../mcp/takt-control-mcp.mjs'
    );
    const child = spawn(process.execPath, [mcpPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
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

    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n'
    );
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n'
    );
    child.stdin.end();

    await new Promise<void>((resolve) => child.on('close', () => resolve()));

    assert.equal(responses.length, 2);
    const listResult = responses[1].result as { tools: Array<{ name: string }> };
    const toolNames = listResult.tools.map((t) => t.name);
    assert.ok(toolNames.includes('takt_create_bot'));
    assert.ok(toolNames.includes('takt_install_skill'));
    assert.ok(toolNames.includes('takt_install_plugin'));
    assert.ok(toolNames.includes('takt_delegate'));
  });

  it('enforces first-user owner setup and permanently closes registration afterwards', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-auth-'));
    try {
      const dbPath = path.join(tmpDir, 'data', 'takt.db');
      const botsDir = path.join(tmpDir, 'bots');
      const { db, sqlite } = createDatabase(dbPath);
      seedDefaultData(db, botsDir);

      const config: ServerConfig = {
        port: 0,
        host: '127.0.0.1',
        nodeEnv: 'test',
        dataDir: path.join(tmpDir, 'data'),
        dbPath,
        botsDir,
        agyBin: 'agy',
        agyMode: 'mock',
        printTimeout: '60s',
        authPassword: '',
        authToken: '',
        disableAuth: false,
        sessionSecret: '',
        internalToken: 'internal-secret',
        webDistDir: path.join(tmpDir, 'no-dist'),
      };

      const { app, runner } = createTaktApp({ config, db });

      // 1. Fresh instance requires setup and blocks unauthenticated API access
      const status1 = (await (await app.request('/api/auth/status')).json()) as {
        needsSetup: boolean;
        authenticated: boolean;
      };
      assert.equal(status1.needsSetup, true);
      assert.equal(status1.authenticated, false);
      assert.equal((await app.request('/api/bots')).status, 401);

      // 2. First user registers as Owner -> 201 + session cookie
      const setupRes = await app.request('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Aziz Developer',
          username: 'aziz',
          password: 'supersecret123',
        }),
      });
      assert.equal(setupRes.status, 201);
      const cookieHeader = setupRes.headers.get('set-cookie') ?? '';
      assert.ok(cookieHeader.includes('takt_session='));

      // 3. Second registration attempt is permanently blocked with 403
      const secondSetup = await app.request('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Intruder',
          username: 'hacker',
          password: 'password123',
        }),
      });
      assert.equal(secondSetup.status, 403);

      // 4. Wrong password rejected, valid login succeeds & grants API access
      const badLogin = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'aziz', password: 'wrong' }),
      });
      assert.equal(badLogin.status, 401);

      const goodLogin = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'aziz', password: 'supersecret123' }),
      });
      assert.equal(goodLogin.status, 200);
      const loginCookie = (goodLogin.headers.get('set-cookie') ?? '').split(';')[0];

      const authedBots = await app.request('/api/bots', {
        headers: { Cookie: loginCookie },
      });
      assert.equal(authedBots.status, 200);

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Remote SSH agy CLI connection', () => {
  it('safely quotes POSIX arguments and builds SSH exec spec with tilde expansion', () => {
    assert.equal(quotePosix("it's a test"), "'it'\\''s a test'");
    assert.equal(quotePosixPath('~/.local/bin/agy'), '"$HOME/"\'.local/bin/agy\'');
    assert.equal(computeRemoteBotDir('~/takt-bots/', '@Chief'), '~/takt-bots/chief');

    const spec = buildSshExecSpec(
      {
        host: 'vps.example.com',
        port: 2222,
        username: 'ubuntu',
        identityFile: '~/.ssh/id_ed25519',
        remoteAgyBin: '~/.local/bin/agy',
        remoteBotsDir: '~/takt-bots',
      },
      ['-p', "hello 'world'", '--output-format', 'stream-json'],
      '~/takt-bots/coder'
    );

    assert.equal(spec.command, 'ssh');
    assert.ok(spec.args.includes('-p'));
    assert.ok(spec.args.includes('2222'));
    assert.ok(spec.args.includes('-i'));
    assert.ok(spec.args.includes('~/.ssh/id_ed25519'));
    assert.ok(spec.args.includes('ubuntu@vps.example.com'));

    const remoteCmd = spec.args[spec.args.length - 1];
    assert.ok(remoteCmd.includes('mkdir -p "$HOME/"\'takt-bots/coder\''));
    assert.ok(remoteCmd.includes('cd "$HOME/"\'takt-bots/coder\''));
    assert.ok(remoteCmd.includes('"$HOME/"\'.local/bin/agy\' \'-p\' \'hello \'\\\'\'world\'\\\'\'\''));
  });

  it('persists local/SSH connection settings via /api/connection and validates input', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-conn-'));
    try {
      const dbPath = path.join(tmpDir, 'takt.db');
      const botsDir = path.join(tmpDir, 'bots');
      const { db, sqlite } = createDatabase(dbPath);
      seedDefaultData(db, botsDir);

      const config: ServerConfig = {
        port: 3001,
        host: '127.0.0.1',
        nodeEnv: 'test',
        dataDir: tmpDir,
        dbPath,
        botsDir,
        agyBin: 'agy',
        agyMode: 'mock',
        printTimeout: '60s',
        authPassword: '',
        authToken: '',
        disableAuth: true,
        sessionSecret: 'test-secret-0123456789',
        internalToken: 'internal-secret',
        webDistDir: path.join(tmpDir, 'no-dist'),
      };

      const { app, runner } = createTaktApp({ config, db });

      // Invalid SSH config without host rejected
      const badRes = await app.request('/api/connection', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transport: 'ssh', ssh: { host: '' } }),
      });
      assert.equal(badRes.status, 400);

      // Valid SSH config saved (requestedMode: 'mock' avoids real network probe in unit test)
      const saveRes = await app.request('/api/connection', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transport: 'ssh',
          requestedMode: 'mock',
          ssh: {
            host: '10.0.0.42',
            port: 2222,
            username: 'deploy',
            remoteAgyBin: '~/.local/bin/agy',
            remoteBotsDir: '~/takt-bots',
          },
        }),
      });
      assert.equal(saveRes.status, 200);
      const savedBody = (await saveRes.json()) as {
        settings: { transport: string; ssh: { host: string; port: number; username: string } };
        status: { transport: string; targetLabel: string };
      };
      assert.equal(savedBody.settings.transport, 'ssh');
      assert.equal(savedBody.settings.ssh.host, '10.0.0.42');
      assert.equal(savedBody.status.targetLabel, 'SSH (deploy@10.0.0.42:2222)');

      // Re-creating app loads persisted SSH settings from SQLite
      const { app: app2 } = createTaktApp({ config, db });
      const loadedRes = await app2.request('/api/connection');
      assert.equal(loadedRes.status, 200);
      const loadedBody = (await loadedRes.json()) as {
        settings: { transport: string; ssh: { host: string; port: number } };
      };
      assert.equal(loadedBody.settings.transport, 'ssh');
      assert.equal(loadedBody.settings.ssh.host, '10.0.0.42');
      assert.equal(loadedBody.settings.ssh.port, 2222);

      // Health endpoint reflects transport & target label
      const healthRes = await app2.request('/api/health');
      assert.equal(healthRes.status, 200);
      const healthBody = (await healthRes.json()) as {
        agyTransport: string;
        agyTargetLabel: string;
      };
      assert.equal(healthBody.agyTransport, 'ssh');
      assert.equal(healthBody.agyTargetLabel, 'SSH (deploy@10.0.0.42:2222)');

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Workspace Document Viewer API', () => {
  it('previews and downloads markdown files by basename/relative path and blocks traversal', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-files-'));
    try {
      const dbPath = path.join(tmpDir, 'data', 'takt.db');
      const botsDir = path.join(tmpDir, 'bots');
      const { db, sqlite } = createDatabase(dbPath);
      seedDefaultData(db, botsDir);

      // Write a secret file OUTSIDE botsDir to verify path traversal is blocked
      const outsideSecret = path.join(tmpDir, 'secret.txt');
      fs.writeFileSync(outsideSecret, 'TOP_SECRET', 'utf8');

      // Write a markdown doc inside @chief's workspace
      const docPath = path.join(botsDir, 'chief', 'workspace', '2026-11-30-sketsaemas-batch-1.md');
      fs.writeFileSync(docPath, '# Batch 1\n\nDokumen riset emas lengkap.', 'utf8');

      const config: ServerConfig = {
        port: 3001,
        host: '127.0.0.1',
        nodeEnv: 'test',
        dataDir: path.join(tmpDir, 'data'),
        dbPath,
        botsDir,
        agyBin: 'agy',
        agyMode: 'mock',
        printTimeout: '60s',
        authPassword: '',
        authToken: '',
        disableAuth: true,
        sessionSecret: 'test-secret-0123456789',
        internalToken: 'internal-secret',
        webDistDir: path.join(tmpDir, 'no-dist'),
      };

      const { app, runner } = createTaktApp({ config, db });

      // 1. Lookup by bare filename (just like broken [2026-11-30-sketsaemas-batch-1.md](http://localhost:5173/))
      const previewRes = await app.request(
        '/api/bots/bot_chief/files/content?path=2026-11-30-sketsaemas-batch-1.md'
      );
      assert.equal(previewRes.status, 200);
      const preview = (await previewRes.json()) as {
        name: string;
        kind: string;
        content: string;
        downloadUrl: string;
      };
      assert.equal(preview.name, '2026-11-30-sketsaemas-batch-1.md');
      assert.equal(preview.kind, 'markdown');
      assert.ok(preview.content.includes('Dokumen riset emas lengkap.'));

      // 2. Download endpoint sets attachment header
      const dlRes = await app.request(preview.downloadUrl);
      assert.equal(dlRes.status, 200);
      assert.ok((dlRes.headers.get('content-disposition') ?? '').includes('attachment;'));
      assert.ok((await dlRes.text()).includes('# Batch 1'));

      // 3. Traversal outside botsDir is strictly blocked with 404
      const travRes = await app.request(
        '/api/bots/bot_chief/files/content?path=../../secret.txt'
      );
      assert.equal(travRes.status, 404);

      const absOutsideRes = await app.request(
        `/api/bots/bot_chief/files/content?path=${encodeURIComponent(outsideSecret)}`
      );
      assert.equal(absOutsideRes.status, 404);

      // 4. Reply to a specific message persists replyToMessageId and auto-targets that bot
      const hqMsgsRes = await app.request('/api/rooms/room_hq/messages');
      assert.equal(hqMsgsRes.status, 200);
      const hqMsgs = (await hqMsgsRes.json()) as { messages: Array<{ id: string }> };
      const targetMsgId = hqMsgs.messages[0]?.id;
      assert.ok(targetMsgId);

      const replyRes = await app.request('/api/rooms/room_hq/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: 'Lanjut jelaskan poin pertama',
          replyToMessageId: targetMsgId,
        }),
      });
      assert.equal(replyRes.status, 201);
      const replyData = (await replyRes.json()) as {
        userMessage: { replyToMessageId: string | null };
        runs: Array<{ botId: string }>;
      };
      assert.equal(replyData.userMessage.replyToMessageId, targetMsgId);
      assert.equal(replyData.runs[0]?.botId, 'bot_chief');

      // Wait for background mock run to finish before closing SQLite & removing tmpDir
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (runner.listActiveRuns().length === 0) break;
      }

      sqlite.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
