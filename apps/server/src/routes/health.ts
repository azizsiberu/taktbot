import { Hono } from 'hono';
import type { HealthResponse } from '@takt/shared';
import type { ServerConfig } from '../config.js';
import type { AgyRunner } from '../runner/agy-runner.js';
import { isAuthEnabled } from '../services/auth.js';

export function createHealthRoutes(deps: {
  config: ServerConfig;
  runner: AgyRunner;
  startedAtMs: number;
}): Hono {
  const app = new Hono();

  app.get('/', (c) => {
    const status = deps.runner.detectStatus();
    const payload: HealthResponse = {
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - deps.startedAtMs) / 1000),
      agyMode: status.effectiveMode,
      agyRequestedMode: status.requestedMode,
      agyTransport: status.transport,
      agyTargetLabel: status.targetLabel,
      agyAvailable: status.available,
      agyVersion: status.version,
      activeRuns: deps.runner.listActiveRuns(),
      authRequired: isAuthEnabled(deps.config),
    };
    return c.json(payload);
  });

  return app;
}
