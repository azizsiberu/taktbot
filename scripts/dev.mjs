import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

function resolveLocalBin(name) {
  const binDir = path.join(root, 'node_modules', '.bin');
  const candidate = path.join(binDir, isWin ? `${name}.cmd` : name);
  return fs.existsSync(candidate) ? candidate : null;
}

function launch(name, binName, args, cwd) {
  const localBin = resolveLocalBin(binName);
  const child = localBin
    ? spawn(localBin, args, {
        cwd,
        stdio: 'inherit',
        env: process.env,
        shell: isWin,
      })
    : spawn(isWin ? 'npm.cmd' : 'npm', ['--workspace', `@takt/${name}`, 'run', 'dev'], {
        cwd: root,
        stdio: 'inherit',
        env: process.env,
        shell: isWin,
      });

  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return child;
}

// On Windows, `tsx watch` can hang in non-interactive shells; run `tsx src/index.ts` directly unless TAKT_WATCH=1.
const serverArgs = isWin && process.env.TAKT_WATCH !== '1' ? ['src/index.ts'] : ['watch', 'src/index.ts'];
const server = launch('server', 'tsx', serverArgs, path.join(root, 'apps', 'server'));
const web = launch('web', 'vite', [], path.join(root, 'apps', 'web'));

function shutdown() {
  server.kill('SIGTERM');
  web.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
