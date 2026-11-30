import { eq } from 'drizzle-orm';
import type {
  AgyConnectionSettings,
  AgyRequestedMode,
  AgyTransportMode,
  UpdateAgyConnectionInput,
} from '@takt/shared';
import type { ServerConfig } from '../config.js';
import type { TaktDb } from '../db/index.js';
import { appMeta } from '../db/schema.js';

const CONNECTION_META_KEY = 'agy_connection_settings';

function containsControlChars(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

function isSafeHost(host: string): boolean {
  if (!host || host.startsWith('-') || containsControlChars(host)) return false;
  return /^[a-zA-Z0-9._:[\]-]+$/.test(host);
}

function isSafeUsername(username: string): boolean {
  if (!username) return true; // optional (uses ~/.ssh/config or OS user)
  if (username.startsWith('-') || containsControlChars(username)) return false;
  return /^[a-zA-Z0-9._-]+$/.test(username);
}

function isSafeBinOrPath(value: string): boolean {
  if (!value) return true;
  if (containsControlChars(value)) return false;
  if (value.startsWith('-')) return false;
  return true;
}

export function normalizeDefaultConnectionSettings(config: ServerConfig): AgyConnectionSettings {
  if (config.agyConnection) {
    return {
      transport: config.agyConnection.transport,
      requestedMode: config.agyConnection.requestedMode,
      localAgyBin: config.agyConnection.localAgyBin || config.agyBin || 'agy',
      ssh: {
        host: config.agyConnection.ssh.host ?? '',
        port: config.agyConnection.ssh.port ?? 22,
        username: config.agyConnection.ssh.username ?? '',
        identityFile: config.agyConnection.ssh.identityFile ?? '',
        remoteAgyBin: config.agyConnection.ssh.remoteAgyBin || 'agy',
        remoteBotsDir: config.agyConnection.ssh.remoteBotsDir ?? '~/takt-bots',
      },
    };
  }

  return {
    transport: 'local',
    requestedMode: config.agyMode ?? 'auto',
    localAgyBin: config.agyBin || 'agy',
    ssh: {
      host: '',
      port: 22,
      username: '',
      identityFile: '',
      remoteAgyBin: 'agy',
      remoteBotsDir: '~/takt-bots',
    },
  };
}

export function loadConnectionSettings(db: TaktDb, config: ServerConfig): AgyConnectionSettings {
  const defaults = normalizeDefaultConnectionSettings(config);
  const row = db.select().from(appMeta).where(eq(appMeta.key, CONNECTION_META_KEY)).get();
  if (!row?.value) {
    return defaults;
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<AgyConnectionSettings>;
    return mergeAndValidateConnectionSettings(defaults, parsed, { allowEmptySshHost: true });
  } catch {
    return defaults;
  }
}

export function mergeAndValidateConnectionSettings(
  current: AgyConnectionSettings,
  patch: UpdateAgyConnectionInput,
  opts?: { allowEmptySshHost?: boolean }
): AgyConnectionSettings {
  const transport: AgyTransportMode =
    patch.transport === 'ssh' || patch.transport === 'local' ? patch.transport : current.transport;

  const requestedMode: AgyRequestedMode =
    patch.requestedMode === 'cli' ||
    patch.requestedMode === 'auto' ||
    patch.requestedMode === 'mock'
      ? patch.requestedMode
      : current.requestedMode;

  const localAgyBin =
    typeof patch.localAgyBin === 'string'
      ? patch.localAgyBin.trim() || 'agy'
      : current.localAgyBin || 'agy';

  if (!isSafeBinOrPath(localAgyBin)) {
    throw new Error('Path binary agy lokal tidak valid');
  }

  const nextSshHost =
    typeof patch.ssh?.host === 'string' ? patch.ssh.host.trim() : current.ssh.host;
  const nextSshUser =
    typeof patch.ssh?.username === 'string' ? patch.ssh.username.trim() : current.ssh.username;
  const nextSshPortRaw =
    patch.ssh?.port !== undefined ? Number(patch.ssh.port) : current.ssh.port;
  const nextSshIdentity =
    typeof patch.ssh?.identityFile === 'string'
      ? patch.ssh.identityFile.trim()
      : current.ssh.identityFile;
  const nextRemoteBin =
    typeof patch.ssh?.remoteAgyBin === 'string'
      ? patch.ssh.remoteAgyBin.trim() || 'agy'
      : current.ssh.remoteAgyBin || 'agy';
  const nextRemoteBotsDir =
    typeof patch.ssh?.remoteBotsDir === 'string'
      ? patch.ssh.remoteBotsDir.trim()
      : current.ssh.remoteBotsDir;

  if (!Number.isInteger(nextSshPortRaw) || nextSshPortRaw < 1 || nextSshPortRaw > 65535) {
    throw new Error('Port SSH harus antara 1 sampai 65535');
  }

  if (nextSshHost && !isSafeHost(nextSshHost)) {
    throw new Error('Host / IP SSH tidak valid');
  }

  if (transport === 'ssh' && !opts?.allowEmptySshHost && !nextSshHost) {
    throw new Error('Host / IP server remote wajib diisi untuk mode SSH');
  }

  if (!isSafeUsername(nextSshUser)) {
    throw new Error('Username SSH tidak valid');
  }

  if (!isSafeBinOrPath(nextSshIdentity)) {
    throw new Error('Path SSH key (IdentityFile) tidak valid');
  }

  if (!isSafeBinOrPath(nextRemoteBin)) {
    throw new Error('Path binary agy di server remote tidak valid');
  }

  if (!isSafeBinOrPath(nextRemoteBotsDir)) {
    throw new Error('Path folder workspace remote tidak valid');
  }

  return {
    transport,
    requestedMode,
    localAgyBin,
    ssh: {
      host: nextSshHost,
      port: nextSshPortRaw,
      username: nextSshUser,
      identityFile: nextSshIdentity,
      remoteAgyBin: nextRemoteBin,
      remoteBotsDir: nextRemoteBotsDir,
    },
  };
}

export function saveConnectionSettings(
  db: TaktDb,
  settings: AgyConnectionSettings
): AgyConnectionSettings {
  const serialized = JSON.stringify(settings);
  db.insert(appMeta)
    .values({ key: CONNECTION_META_KEY, value: serialized })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value: serialized },
    })
    .run();
  return settings;
}
