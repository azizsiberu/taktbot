import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createDatabase } from '../db/index.js';
import { bots, messages, rooms } from '../db/schema.js';
import { countRoomUnread, markRoomRead } from '../services/room-reads.js';
import {
  createSecret,
  decryptSecret,
  encryptSecret,
  resolveSecretsForBot,
  updateSecret,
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
    } finally {
      sqlite.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
