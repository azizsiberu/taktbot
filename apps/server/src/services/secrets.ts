import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { BotSecret, SecretScope, UpsertSecretInput } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { bots, secrets, type SecretRow } from '../db/schema.js';

const BLOCKED_ENV_NAMES = new Set([
  'PATH',
  'NODE_OPTIONS',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'HOME',
]);

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

function deriveKey(sessionSecret: string): Buffer {
  return crypto.createHash('sha256').update(sessionSecret).digest();
}

export function hintForSecret(value: string): string {
  if (value.length <= 4) return '••••';
  return value.slice(-4);
}

export function encryptSecret(
  sessionSecret: string,
  plaintext: string
): { ciphertext: string; iv: string } {
  const key = deriveKey(sessionSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const packed = Buffer.concat([encrypted, cipher.getAuthTag()]);
  return {
    ciphertext: packed.toString('base64'),
    iv: iv.toString('base64'),
  };
}

export function decryptSecret(sessionSecret: string, ciphertext: string, iv: string): string {
  const key = deriveKey(sessionSecret);
  const packed = Buffer.from(ciphertext, 'base64');
  if (packed.length < 17) {
    throw new Error('Ciphertext secret tidak valid');
  }
  const tag = packed.subarray(packed.length - 16);
  const data = packed.subarray(0, packed.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function assertEnvName(name: string): string {
  const trimmed = name.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    throw httpError(
      'Nama secret harus huruf, angka, atau underscore, dan diawali huruf atau underscore',
      400
    );
  }
  if (BLOCKED_ENV_NAMES.has(trimmed.toUpperCase())) {
    throw httpError(`Nama ${trimmed} tidak boleh dipakai sebagai secret`, 400);
  }
  return trimmed;
}

function parseBotIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

function mapSecret(row: SecretRow): BotSecret {
  return {
    id: row.id,
    name: row.name,
    hint: row.hint,
    scope: row.scope === 'bots' ? 'bots' : 'all',
    botIds: row.scope === 'bots' ? parseBotIds(row.botIdsJson) : [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function normalizeScope(input: UpsertSecretInput): { scope: SecretScope; botIds: string[] } {
  const scope: SecretScope = input.scope === 'bots' ? 'bots' : input.scope === 'all' ? 'all' : 'all';
  if (input.scope !== 'all' && input.scope !== 'bots') {
    throw httpError('Scope secret harus all atau bots', 400);
  }
  const botIds = Array.from(new Set((input.botIds ?? []).map((id) => id.trim()).filter(Boolean)));
  if (scope === 'bots' && botIds.length === 0) {
    throw httpError('Pilih minimal satu bot', 400);
  }
  return { scope, botIds: scope === 'all' ? [] : botIds };
}

function audiencesOverlap(
  left: { scope: SecretScope; botIds: string[] },
  right: { scope: SecretScope; botIds: string[] }
): boolean {
  if (left.scope === 'all' && right.scope === 'all') return true;
  if (left.scope === 'all' || right.scope === 'all') return false;
  return left.botIds.some((id) => right.botIds.includes(id));
}

function assertNoAudienceClash(
  db: TaktDb,
  name: string,
  scope: SecretScope,
  botIds: string[],
  exceptId?: string
): void {
  const clash = db
    .select()
    .from(secrets)
    .all()
    .find((row) => {
      if (exceptId && row.id === exceptId) return false;
      if (row.name.toLowerCase() !== name.toLowerCase()) return false;
      return audiencesOverlap(
        { scope, botIds },
        { scope: row.scope === 'bots' ? 'bots' : 'all', botIds: parseBotIds(row.botIdsJson) }
      );
    });
  if (clash) {
    throw httpError(`Secret ${name} sudah ada untuk cakupan yang sama`, 409);
  }
}

function assertBotsExist(db: TaktDb, botIds: string[]): void {
  if (botIds.length === 0) return;
  const rows = db.select({ id: bots.id }).from(bots).all();
  const known = new Set(rows.map((row) => row.id));
  const missing = botIds.filter((id) => !known.has(id));
  if (missing.length > 0) {
    throw httpError('Ada bot yang tidak ditemukan', 400);
  }
}

export function listSecrets(db: TaktDb): BotSecret[] {
  return db
    .select()
    .from(secrets)
    .all()
    .map(mapSecret)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function createSecret(db: TaktDb, sessionSecret: string, input: UpsertSecretInput): BotSecret {
  const name = assertEnvName(input.name ?? '');
  const value = input.value ?? '';
  if (!value) {
    throw httpError('Nilai secret wajib diisi', 400);
  }
  const { scope, botIds } = normalizeScope(input);
  assertBotsExist(db, botIds);
  assertNoAudienceClash(db, name, scope, botIds);

  const now = new Date().toISOString();
  const sealed = encryptSecret(sessionSecret, value);
  const id = `sec_${crypto.randomUUID().slice(0, 8)}`;
  db.insert(secrets)
    .values({
      id,
      name,
      ciphertext: sealed.ciphertext,
      iv: sealed.iv,
      hint: hintForSecret(value),
      scope,
      botIdsJson: JSON.stringify(botIds),
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const created = db.select().from(secrets).where(eq(secrets.id, id)).get();
  if (!created) throw httpError('Gagal menyimpan secret', 500);
  return mapSecret(created);
}

export function updateSecret(
  db: TaktDb,
  sessionSecret: string,
  id: string,
  input: UpsertSecretInput
): BotSecret {
  const existing = db.select().from(secrets).where(eq(secrets.id, id)).get();
  if (!existing) throw httpError('Secret tidak ditemukan', 404);

  const name = assertEnvName(input.name && input.name.trim() ? input.name : existing.name);
  const { scope, botIds } = normalizeScope(input);
  assertBotsExist(db, botIds);
  assertNoAudienceClash(db, name, scope, botIds, id);

  const nextValue = input.value ?? '';
  const sealed = nextValue
    ? encryptSecret(sessionSecret, nextValue)
    : { ciphertext: existing.ciphertext, iv: existing.iv };
  const hint = nextValue ? hintForSecret(nextValue) : existing.hint;
  const now = new Date().toISOString();

  db.update(secrets)
    .set({
      name,
      ciphertext: sealed.ciphertext,
      iv: sealed.iv,
      hint,
      scope,
      botIdsJson: JSON.stringify(botIds),
      updatedAt: now,
    })
    .where(eq(secrets.id, id))
    .run();

  const updated = db.select().from(secrets).where(eq(secrets.id, id)).get();
  if (!updated) throw httpError('Secret tidak ditemukan', 404);
  return mapSecret(updated);
}

export function deleteSecret(db: TaktDb, id: string): boolean {
  const existing = db.select().from(secrets).where(eq(secrets.id, id)).get();
  if (!existing) return false;
  db.delete(secrets).where(eq(secrets.id, id)).run();
  return true;
}

export function resolveSecretsForBot(
  db: TaktDb,
  sessionSecret: string,
  botId: string
): Record<string, string> {
  const rows = db.select().from(secrets).all();
  const env: Record<string, string> = {};
  const applicable = rows.filter((row) => {
    if (row.scope === 'all') return true;
    return parseBotIds(row.botIdsJson).includes(botId);
  });
  applicable.sort((a, b) => {
    if (a.scope === b.scope) return a.name.localeCompare(b.name);
    return a.scope === 'all' ? -1 : 1;
  });

  for (const row of applicable) {
    try {
      env[row.name] = decryptSecret(sessionSecret, row.ciphertext, row.iv);
    } catch {
      // Skip a secret we can no longer open rather than failing the run.
    }
  }
  return env;
}
