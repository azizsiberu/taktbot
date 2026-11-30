import { Hono } from 'hono';
import type { UpsertSecretInput } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { createSecret, deleteSecret, listSecrets, updateSecret } from '../services/secrets.js';

function statusOf(err: unknown): 400 | 404 | 409 | 500 {
  const code = (err as { statusCode?: number }).statusCode;
  if (code === 404 || code === 409 || code === 400) return code;
  return 500;
}

export function createSecretsRoutes(deps: { db: TaktDb; sessionSecret: string }): Hono {
  const app = new Hono();

  app.get('/', (c) => {
    return c.json({ secrets: listSecrets(deps.db) });
  });

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<UpsertSecretInput>;
    try {
      const secret = createSecret(deps.db, deps.sessionSecret, {
        name: body.name ?? '',
        value: body.value,
        scope: body.scope === 'bots' ? 'bots' : 'all',
        botIds: body.botIds,
      });
      return c.json({ secret }, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Gagal menyimpan secret' }, statusOf(err));
    }
  });

  app.patch('/:id', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<UpsertSecretInput>;
    try {
      const secret = updateSecret(deps.db, deps.sessionSecret, c.req.param('id'), {
        name: body.name ?? '',
        value: body.value,
        scope: body.scope === 'bots' ? 'bots' : 'all',
        botIds: body.botIds,
      });
      return c.json({ secret });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Gagal mengubah secret' }, statusOf(err));
    }
  });

  app.delete('/:id', (c) => {
    const id = c.req.param('id');
    const deleted = deleteSecret(deps.db, id);
    if (!deleted) return c.json({ error: 'Secret tidak ditemukan' }, 404);
    return c.json({ deleted: true, id });
  });

  return app;
}
