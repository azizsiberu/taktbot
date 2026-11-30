import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { createDatabase } from './db/index.js';
import { seedDefaultData } from './db/seed.js';
import { createTaktApp } from './app.js';

const config = loadConfig();
const { db } = createDatabase(config.dbPath);
seedDefaultData(db, config.botsDir, {
  port: config.port,
  internalToken: config.internalToken,
});

const { app, runner } = createTaktApp({ config, db });
const agyStatus = runner.detectStatus(true);

serve(
  {
    fetch: app.fetch,
    hostname: config.host,
    port: config.port,
  },
  (info) => {
    console.log(
      `[takt] server listening on http://${info.address}:${info.port} (agy=${agyStatus.effectiveMode}, target=${agyStatus.targetLabel}${
        agyStatus.version ? `, version=${agyStatus.version}` : ''
      })`
    );
  }
);
