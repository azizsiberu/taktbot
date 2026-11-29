import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serveStatic } from '@hono/node-server/serve-static';
import type { ServerConfig } from './config.js';
import type { TaktDb } from './db/index.js';
import { AgyRunner } from './runner/agy-runner.js';
import { SessionQueue } from './runner/queue.js';
import { StreamHub } from './runner/stream-hub.js';
import { MessageDispatcher } from './services/dispatcher.js';
import {
  clearAuthCookie,
  createAuthMiddleware,
  isAuthEnabled,
  isRequestAuthenticated,
  setAuthCookie,
  verifyCredentials,
} from './services/auth.js';
import { createHealthRoutes } from './routes/health.js';
import { createBotsRoutes } from './routes/bots.js';
import { createRoomsRoutes } from './routes/rooms.js';
import { createRunsRoutes } from './routes/runs.js';
import { createPluginsRoutes } from './routes/plugins.js';
import { createModelsRoutes } from './routes/models.js';
import { createUsageRoutes } from './routes/usage.js';

export interface TaktAppContext {
  app: Hono;
  runner: AgyRunner;
  queue: SessionQueue;
  streamHub: StreamHub;
  dispatcher: MessageDispatcher;
}

export function createTaktApp(opts: { config: ServerConfig; db: TaktDb }): TaktAppContext {
  const startedAtMs = Date.now();
  const app = new Hono();

  const runner = new AgyRunner({
    agyBin: opts.config.agyBin,
    requestedMode: opts.config.agyMode,
  });
  const queue = new SessionQueue();
  const streamHub = new StreamHub();
  const dispatcher = new MessageDispatcher({
    db: opts.db,
    runner,
    queue,
    streamHub,
    printTimeout: opts.config.printTimeout,
  });

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || '*',
      credentials: true,
    })
  );

  app.use('/api/*', createAuthMiddleware(opts.config));

  // Auth routes
  app.get('/api/auth/status', (c) => {
    return c.json({
      authRequired: isAuthEnabled(opts.config),
      authenticated: isRequestAuthenticated(c, opts.config),
    });
  });

  app.post('/api/auth/login', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { password?: string; token?: string };
    const secret = body.password ?? body.token ?? '';
    if (!verifyCredentials(secret, opts.config)) {
      return c.json({ error: 'Invalid credentials' }, 401);
    }
    setAuthCookie(c, opts.config);
    return c.json({ authenticated: true });
  });

  app.post('/api/auth/logout', (c) => {
    clearAuthCookie(c);
    return c.json({ authenticated: false });
  });

  app.route('/api/health', createHealthRoutes({ config: opts.config, runner, startedAtMs }));
  app.route('/api/bots', createBotsRoutes({ db: opts.db, botsDir: opts.config.botsDir }));
  app.route('/api/rooms', createRoomsRoutes({ db: opts.db, dispatcher, streamHub }));
  app.route('/api/runs', createRunsRoutes({ runner, streamHub }));
  app.route('/api/plugins', createPluginsRoutes({ runner }));
  app.route('/api/models', createModelsRoutes({ runner }));
  app.route('/api/usage', createUsageRoutes({ db: opts.db, runner }));

  // Serve built web app in production (or whenever apps/web/dist exists)
  if (fs.existsSync(opts.config.webDistDir)) {
    const relDist = path.relative(process.cwd(), opts.config.webDistDir);
    app.use('/*', serveStatic({ root: relDist }));
    app.get('*', (c) => {
      const indexHtmlPath = path.join(opts.config.webDistDir, 'index.html');
      if (fs.existsSync(indexHtmlPath)) {
        return c.html(fs.readFileSync(indexHtmlPath, 'utf8'));
      }
      return c.text('Takt API running. Build apps/web to serve the UI.', 200);
    });
  }

  app.onError((err, c) => {
    console.error('[takt-server]', err);
    return c.json({ error: err.message || 'Internal server error' }, 500);
  });

  return { app, runner, queue, streamHub, dispatcher };
}
