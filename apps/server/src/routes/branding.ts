import { Hono } from 'hono';
import type { UpdateAppBrandingInput } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import {
  getAppBranding,
  resetBrandingFavicon,
  resolveFaviconAsset,
  resolvePwaIconAsset,
  saveCustomFavicon,
  savePwaIcons,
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

  app.get('/icon-192.png', (c) => {
    const asset = resolvePwaIconAsset(opts.dataDir, 192);
    if (!asset) return c.notFound();
    return c.body(new Uint8Array(asset.body), 200, {
      'Content-Type': asset.mimeType,
      'Cache-Control': 'public, max-age=3600',
    });
  });

  app.get('/icon-512.png', (c) => {
    const asset = resolvePwaIconAsset(opts.dataDir, 512);
    if (!asset) return c.notFound();
    return c.body(new Uint8Array(asset.body), 200, {
      'Content-Type': asset.mimeType,
      'Cache-Control': 'public, max-age=3600',
    });
  });

  app.post('/pwa-icons', async (c) => {
    try {
      const formData = await c.req.formData();
      const f192 = formData.get('icon192');
      const f512 = formData.get('icon512');
      const icon192 =
        f192 && typeof f192 !== 'string' ? Buffer.from(await f192.arrayBuffer()) : undefined;
      const icon512 =
        f512 && typeof f512 !== 'string' ? Buffer.from(await f512.arrayBuffer()) : undefined;
      if (!icon192 && !icon512) {
        return c.json({ error: 'Minimal satu file icon192 atau icon512 diperlukan' }, 400);
      }
      const updated = savePwaIcons(opts.db, opts.dataDir, { icon192, icon512 });
      return c.json(updated);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Gagal menyimpan PWA icons' },
        400
      );
    }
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
