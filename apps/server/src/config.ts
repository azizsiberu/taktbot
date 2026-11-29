import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

export type AgyRequestedMode = 'cli' | 'auto' | 'mock';

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: string;
  dataDir: string;
  dbPath: string;
  botsDir: string;
  agyBin: string;
  agyMode: AgyRequestedMode;
  printTimeout: string;
  authPassword: string;
  authToken: string;
  disableAuth: boolean;
  sessionSecret: string;
  internalToken: string;
  webDistDir: string;
}

function parseAgyMode(value: string | undefined, nodeEnv: string): AgyRequestedMode {
  if (value === 'cli' || value === 'auto' || value === 'mock') {
    return value;
  }
  return nodeEnv === 'production' ? 'cli' : 'auto';
}

export function loadConfig(): ServerConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const dataDir = path.resolve(repoRoot, process.env.TAKT_DATA_DIR ?? './data');
  const botsDir = path.resolve(repoRoot, process.env.TAKT_BOTS_DIR ?? './bots');
  const webDistDir = path.resolve(repoRoot, process.env.TAKT_WEB_DIST ?? './apps/web/dist');

  return {
    port: Number(process.env.PORT ?? 3001),
    host: process.env.HOST ?? '0.0.0.0',
    nodeEnv,
    dataDir,
    dbPath: path.join(dataDir, 'takt.db'),
    botsDir,
    agyBin: process.env.TAKT_AGY_BIN ?? 'agy',
    agyMode: parseAgyMode(process.env.TAKT_AGY_MODE, nodeEnv),
    printTimeout: process.env.TAKT_PRINT_TIMEOUT ?? '300s',
    authPassword: process.env.TAKT_AUTH_PASSWORD ?? '',
    authToken: process.env.TAKT_AUTH_TOKEN ?? '',
    disableAuth: process.env.TAKT_DISABLE_AUTH === 'true',
    sessionSecret: process.env.TAKT_SESSION_SECRET ?? '',
    internalToken:
      process.env.TAKT_INTERNAL_TOKEN ?? crypto.randomBytes(24).toString('hex'),
    webDistDir,
  };
}
