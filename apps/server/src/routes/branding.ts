import { Hono } from 'hono';
import type { UpdateAppBrandingInput } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import {
  getAppBranding,
  resetBrandingFavicon,
  resolveFaviconAsset,
  saveCustomFavicon,
  updateAppBranding,
} from '../services/branding.js';

export function createBrandingRoutes(opts: { db: TaktDb; dataDir: string }): Hono {
  const app = new Hono();

  app.get('/', (c) => {
    return c.json(getAppBranding(opts.db, opts.dataDir));
  });

  app.get('/favicon', (c) => {
    const asset = resolveFaviconAsset(opts.db, opts.dataDir);
    return c.body(new Uint8Array(asset.body), 200, {
      'Content-Type': asset.mimeType,
      'Cache-Control': 'public, max-age=3600',
    });
  });

  app.patch('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as UpdateAppBrandingInput;
    try {
      const updated = updateAppBranding(opts.db, opts.dataDir, body);
      return c.json(updated);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal memperbarui branding' },
        400
      );
    }
  });

  app.post('/favicon', async (c) => {
    try {
      const formData = await c.req.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string') {
        return c.json({ error: 'Field "file" wajib diisi' }, 400);
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const updated = saveCustomFavicon(opts.db, opts.dataDir, {
        buffer,
        mimeType: file.type || 'image/png',
        originalName: file.name,
      });
      return c.json(updated);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal mengunggah favicon' },
        400
      );
    }
  });

  app.delete('/favicon', (c) => {
    return c.json(resetBrandingFavicon(opts.db, opts.dataDir));
  });

  return app;
}
