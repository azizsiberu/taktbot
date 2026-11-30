import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import type { TaktSseEvent } from '@takt/shared';
import { createDatabase } from '../db/index.js';
import { bots, messages, rooms } from '../db/schema.js';
import { StreamHub } from '../runner/stream-hub.js';
import { countRoomUnread, markRoomRead } from '../services/room-reads.js';
import { SecretRequestHub } from '../services/secret-requests.js';
import {
  resolveRoomAttachments,
  saveRoomAttachment,
  serveFileWithRange,
  stageAttachmentsForBot,
} from '../services/attachments.js';
import {
  createSecret,
  decryptSecret,
  encryptSecret,
  listSecretsForBot,
  resolveSecretsForBot,
  updateSecret,
  upsertSecretFromRequest,
} from '../services/secrets.js';

const SESSION = 'vault-test-session-secret';

function insertBot(db: ReturnType<typeof createDatabase>['db'], id: string, handle: string) {
  const now = '2026-01-01T00:00:00.000Z';
  db.insert(bots)
    .values({
      id,
      handle,
      name: handle,
      tagline: '',
      color: '#5B8DEF',
      cwd: '/tmp',
      agentName: null,
      model: null,
      permissionMode: 'workspace',
      systemRules: '',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

describe('secret vault', () => {
  it('round-trips encryption and scopes env to all bots or one bot', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-vault-'));
    const { db, sqlite } = createDatabase(path.join(tmp, 'takt.db'));
    try {
      insertBot(db, 'bot_a', '@alpha');
      insertBot(db, 'bot_b', '@beta');

      const sealed = encryptSecret(SESSION, 'sk-live-secret-value');
      assert.equal(decryptSecret(SESSION, sealed.ciphertext, sealed.iv), 'sk-live-secret-value');
      assert.equal(sealed.ciphertext.includes('sk-live-secret-value'), false);

      createSecret(db, SESSION, {
        name: 'SHARED_KEY',
        value: 'shared-value',
        scope: 'all',
      });
      createSecret(db, SESSION, {
        name: 'ALPHA_KEY',
        value: 'alpha-only',
        scope: 'bots',
        botIds: ['bot_a'],
      });
      createSecret(db, SESSION, {
        name: 'SHARED_KEY',
        value: 'alpha-override',
        scope: 'bots',
        botIds: ['bot_a'],
      });

      const alpha = resolveSecretsForBot(db, SESSION, 'bot_a');
      const beta = resolveSecretsForBot(db, SESSION, 'bot_b');
      assert.equal(alpha.SHARED_KEY, 'alpha-override');
      assert.equal(alpha.ALPHA_KEY, 'alpha-only');
      assert.equal(beta.SHARED_KEY, 'shared-value');
      assert.equal(beta.ALPHA_KEY, undefined);

      assert.throws(() => createSecret(db, SESSION, { name: 'PATH', value: 'x', scope: 'all' }));

      const listed = createSecret(db, SESSION, {
        name: 'BETA_KEY',
        value: 'beta-secret-1234',
        scope: 'bots',
        botIds: ['bot_b'],
      });
      assert.equal(listed.hint, '1234');
      assert.equal(JSON.stringify(listed).includes('beta-secret-1234'), false);

      const renamed = updateSecret(db, SESSION, listed.id, {
        name: 'BETA_KEY',
        scope: 'all',
      });
      assert.equal(renamed.scope, 'all');
      assert.equal(resolveSecretsForBot(db, SESSION, 'bot_a').BETA_KEY, 'beta-secret-1234');
    } finally {
      sqlite.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('unread counts', () => {
  it('counts bot bubbles after the read cursor and ignores user or canceled messages', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-unread-'));
    const { db, sqlite } = createDatabase(path.join(tmp, 'takt.db'));
    try {
      db.insert(rooms)
        .values({
          id: 'room_test',
          title: 'test',
          type: 'group',
          defaultBotId: null,
          participantBotIdsJson: '[]',
          autoRelay: false,
          maxRelayHops: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })
        .run();

      const insert = (
        id: string,
        senderType: 'user' | 'bot',
        status: string,
        createdAt: string
      ) => {
        db.insert(messages)
          .values({
            id,
            roomId: 'room_test',
            senderType,
            botId: null,
            runId: null,
            triggeredByBotId: null,
            replyToMessageId: null,
            relayHop: 0,
            contentMd: id,
            thoughts: null,
            tracesJson: '[]',
            segmentsJson: '[]',
            usageJson: null,
            durationSeconds: null,
            status,
            errorMessage: null,
            createdAt,
          })
          .run();
      };

      insert('m_user', 'user', 'done', '2026-01-01T00:00:01.000Z');
      insert('m_bot', 'bot', 'done', '2026-01-01T00:00:02.000Z');
      insert('m_cancel', 'bot', 'canceled', '2026-01-01T00:00:03.000Z');
      insert('m_bot_2', 'bot', 'done', '2026-01-01T00:00:04.000Z');

      assert.equal(countRoomUnread(db, 'room_test'), 2);
      markRoomRead(db, 'room_test');
      assert.equal(countRoomUnread(db, 'room_test'), 0);

      insert('m_bot_3', 'bot', 'done', '2026-01-01T00:00:05.000Z');
      assert.equal(countRoomUnread(db, 'room_test'), 1);

      // Queued message that finishes AFTER the user leaves and read cursor was updated
      markRoomRead(db, 'room_test');
      assert.equal(countRoomUnread(db, 'room_test'), 0);
      insert('m_bot_async', 'bot', 'queued', '2026-01-01T00:00:06.000Z');
      markRoomRead(db, 'room_test'); // cursor stays at 00:00:05
      assert.equal(countRoomUnread(db, 'room_test'), 0);

      db.update(messages)
        .set({ status: 'done', completedAt: '2026-01-01T00:00:12.000Z' })
        .where(eq(messages.id, 'm_bot_async'))
        .run();
      assert.equal(countRoomUnread(db, 'room_test'), 1);
    } finally {
      sqlite.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('interactive secret request vault', () => {
  it('saves secret to external vault file, resolves waiters, and never leaks plaintext over SSE', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-sreq-'));
    const { db, sqlite } = createDatabase(path.join(tmp, 'takt.db'));
    try {
      insertBot(db, 'bot_a', '@alpha');
      const streamHub = new StreamHub();
      const events: TaktSseEvent[] = [];
      streamHub.subscribeGlobal((ev) => events.push(ev));

      const hub = new SecretRequestHub(streamHub);
      const req = hub.createRequest({
        roomId: 'room_hq',
        botId: 'bot_a',
        name: 'OPENAI_API_KEY',
        title: 'API key buat script gambar',
        placeholder: 'sk-...',
        scope: 'bots',
      });

      const waitPromise = hub.waitForResolution(req.id, 5_000);

      const { secret, filePath } = upsertSecretFromRequest(db, SESSION, tmp, {
        name: req.name,
        value: 'sk-super-secret-9876',
        scope: 'bots',
        botIds: ['bot_a'],
      });
      hub.resolveSaved(req.id, { hint: secret.hint, filePath, scope: 'bots' });

      const resolution = await waitPromise;
      assert.equal(resolution.status, 'saved');
      assert.equal(resolution.name, 'OPENAI_API_KEY');
      assert.equal(resolution.hint, '9876');
      assert.ok(resolution.filePath && fs.existsSync(resolution.filePath));
      assert.equal(fs.readFileSync(resolution.filePath, 'utf8'), 'sk-super-secret-9876');

      // Plaintext must never appear in SSE events or bot secret listing
      assert.equal(JSON.stringify(events).includes('sk-super-secret-9876'), false);
      const forBot = listSecretsForBot(db, tmp, 'bot_a');
      assert.equal(forBot.length, 1);
      assert.equal(forBot[0].filePath, filePath);
      assert.equal(JSON.stringify(forBot).includes('sk-super-secret-9876'), false);

      // Skip flow
      const skipReq = hub.createRequest({
        roomId: 'room_hq',
        botId: 'bot_a',
        name: 'ANTHROPIC_API_KEY',
        title: 'Optional key',
        scope: 'bots',
      });
      const skipWait = hub.waitForResolution(skipReq.id, 5_000);
      hub.resolveSkipped(skipReq.id);
      const skipped = await skipWait;
      assert.equal(skipped.status, 'skipped');
    } finally {
      sqlite.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('room attachments and range streaming', () => {
  it('stores room attachments, stages copies into bot workspace, and serves HTTP Range', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-att-'));
    const botDir = path.join(tmp, 'bot-alpha');
    const { db, sqlite } = createDatabase(path.join(tmp, 'takt.db'));
    try {
      db.insert(rooms)
        .values({
          id: 'room_media',
          title: 'media',
          type: 'direct',
          defaultBotId: null,
          participantBotIdsJson: '[]',
          autoRelay: false,
          maxRelayHops: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })
        .run();

      const payload = Buffer.from('0123456789abcdef', 'utf8');
      const saved = saveRoomAttachment(db, tmp, 'room_media', {
        name: 'demo clip.mp4',
        mimeType: 'video/mp4',
        buffer: payload,
      });

      assert.equal(saved.kind, 'video');
      assert.equal(saved.name, 'demo-clip.mp4');
      assert.equal(saved.sizeBytes, 16);

      const resolved = resolveRoomAttachments(db, 'room_media', [saved.id]);
      assert.equal(resolved.attachments.length, 1);

      const staged = stageAttachmentsForBot(botDir, resolved.rows);
      assert.equal(staged.length, 1);
      assert.ok(staged[0].workspaceRelPath.startsWith('workspace/uploads/'));
      const stagedDisk = path.join(botDir, staged[0].workspaceRelPath);
      assert.equal(fs.readFileSync(stagedDisk, 'utf8'), '0123456789abcdef');

      const partial = serveFileWithRange({
        filePath: resolved.rows[0].diskPath,
        fileName: saved.name,
        mimeType: saved.mimeType,
        rangeHeader: 'bytes=4-9',
      });
      assert.equal(partial.status, 206);
      assert.equal(partial.headers.get('content-range'), 'bytes 4-9/16');
      assert.equal(await partial.text(), '456789');
    } finally {
      sqlite.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
