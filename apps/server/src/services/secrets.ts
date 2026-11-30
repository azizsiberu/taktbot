import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_.-]/g, '_');
}

export function getVaultFilesDir(dataDir: string): string {
  return path.resolve(dataDir, 'vault-files');
}

export function getSecretFilePathForBot(
  dataDir: string,
  name: string,
  scope: SecretScope,
  botId?: string | null
): string {
  const safeName = assertEnvName(name);
  const root = getVaultFilesDir(dataDir);
  if (scope === 'bots' && botId) {
    return path.join(root, 'bots', sanitizeSegment(botId), safeName);
  }
  return path.join(root, 'shared', safeName);
}

function writeSecretFile(filePath: string, value: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, value, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // chmod may be a no-op on Windows
  }
}

function removeFileQuietly(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failures
  }
}

function removeSecretFilesForRow(dataDir: string, row: SecretRow): void {
  try {
    const scope: SecretScope = row.scope === 'bots' ? 'bots' : 'all';
    if (scope === 'all') {
      removeFileQuietly(getSecretFilePathForBot(dataDir, row.name, 'all'));
    } else {
      for (const botId of parseBotIds(row.botIdsJson)) {
        removeFileQuietly(getSecretFilePathForBot(dataDir, row.name, 'bots', botId));
      }
    }
  } catch {
    // ignore invalid legacy rows
  }
}

function materializeSecretRow(
  dataDir: string,
  sessionSecret: string,
  row: SecretRow,
  knownPlaintext?: string
): void {
  let plaintext = knownPlaintext;
  if (plaintext === undefined) {
    try {
      plaintext = decryptSecret(sessionSecret, row.ciphertext, row.iv);
    } catch {
      return;
    }
  }
  const scope: SecretScope = row.scope === 'bots' ? 'bots' : 'all';
  if (scope === 'all') {
    writeSecretFile(getSecretFilePathForBot(dataDir, row.name, 'all'), plaintext);
  } else {
    for (const botId of parseBotIds(row.botIdsJson)) {
      writeSecretFile(getSecretFilePathForBot(dataDir, row.name, 'bots', botId), plaintext);
    }
  }
}

export function syncSecretFiles(db: TaktDb, sessionSecret: string, dataDir: string): void {
  const rows = db.select().from(secrets).all();
  for (const row of rows) {
    materializeSecretRow(dataDir, sessionSecret, row);
  }
}

export function listSecrets(db: TaktDb, dataDir?: string): BotSecret[] {
  return db
    .select()
    .from(secrets)
    .all()
    .map((row) => {
      const mapped = mapSecret(row);
      if (dataDir) {
        const filePath =
          mapped.scope === 'all'
            ? getSecretFilePathForBot(dataDir, mapped.name, 'all')
            : mapped.botIds[0]
              ? getSecretFilePathForBot(dataDir, mapped.name, 'bots', mapped.botIds[0])
              : undefined;
        return { ...mapped, filePath };
      }
      return mapped;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function listSecretsForBot(
  db: TaktDb,
  dataDir: string,
  botId: string
): BotSecret[] {
  const rows = db.select().from(secrets).all();
  const applicable = rows.filter((row) => {
    if (row.scope === 'all') return true;
    return parseBotIds(row.botIdsJson).includes(botId);
  });
  // Prefer bot-scoped override over shared 'all' when both share the same env name
  applicable.sort((a, b) => {
    if (a.scope === b.scope) return a.name.localeCompare(b.name);
    return a.scope === 'all' ? -1 : 1;
  });

  const byName = new Map<string, BotSecret>();
  for (const row of applicable) {
    const mapped = mapSecret(row);
    const filePath = getSecretFilePathForBot(
      dataDir,
      mapped.name,
      mapped.scope,
      mapped.scope === 'bots' ? botId : null
    );
    byName.set(mapped.name.toLowerCase(), { ...mapped, filePath });
  }

  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function createSecret(
  db: TaktDb,
  sessionSecret: string,
  input: UpsertSecretInput,
  dataDir?: string
): BotSecret {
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
  if (dataDir) {
    materializeSecretRow(dataDir, sessionSecret, created, value);
  }
  const mapped = mapSecret(created);
  return dataDir
    ? {
        ...mapped,
        filePath: getSecretFilePathForBot(
          dataDir,
          mapped.name,
          mapped.scope,
          mapped.scope === 'bots' ? mapped.botIds[0] : null
        ),
      }
    : mapped;
}

export function updateSecret(
  db: TaktDb,
  sessionSecret: string,
  id: string,
  input: UpsertSecretInput,
  dataDir?: string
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

  if (dataDir) {
    removeSecretFilesForRow(dataDir, existing);
  }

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
  if (dataDir) {
    materializeSecretRow(dataDir, sessionSecret, updated, nextValue || undefined);
  }
  const mapped = mapSecret(updated);
  return dataDir
    ? {
        ...mapped,
        filePath: getSecretFilePathForBot(
          dataDir,
          mapped.name,
          mapped.scope,
          mapped.scope === 'bots' ? mapped.botIds[0] : null
        ),
      }
    : mapped;
}

export function upsertSecretFromRequest(
  db: TaktDb,
  sessionSecret: string,
  dataDir: string,
  input: { name: string; value: string; scope: SecretScope; botIds?: string[] }
): { secret: BotSecret; filePath: string } {
  const name = assertEnvName(input.name);
  const value = input.value ?? '';
  if (!value) {
    throw httpError('Nilai secret wajib diisi', 400);
  }
  const { scope, botIds } = normalizeScope({
    name,
    value,
    scope: input.scope,
    botIds: input.botIds,
  });
  assertBotsExist(db, botIds);

  const existing = db
    .select()
    .from(secrets)
    .all()
    .find((row) => {
      if (row.name.toLowerCase() !== name.toLowerCase()) return false;
      return audiencesOverlap(
        { scope, botIds },
        { scope: row.scope === 'bots' ? 'bots' : 'all', botIds: parseBotIds(row.botIdsJson) }
      );
    });

  const secret = existing
    ? updateSecret(
        db,
        sessionSecret,
        existing.id,
        {
          name,
          value,
          scope,
          botIds:
            scope === 'bots'
              ? Array.from(new Set([...parseBotIds(existing.botIdsJson), ...botIds]))
              : [],
        },
        dataDir
      )
    : createSecret(db, sessionSecret, { name, value, scope, botIds }, dataDir);

  const targetBotId = scope === 'bots' ? botIds[0] ?? null : null;
  const filePath = getSecretFilePathForBot(dataDir, secret.name, secret.scope, targetBotId);
  return { secret, filePath };
}

export function deleteSecret(db: TaktDb, id: string, dataDir?: string): boolean {
  const existing = db.select().from(secrets).where(eq(secrets.id, id)).get();
  if (!existing) return false;
  if (dataDir) {
    removeSecretFilesForRow(dataDir, existing);
  }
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
