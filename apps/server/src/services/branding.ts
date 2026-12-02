import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import {
  BRANDING_ICON_PRESETS,
  DEFAULT_APP_NAME,
  type AppBranding,
  type BrandingIconType,
  type UpdateAppBrandingInput,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { appMeta } from '../db/schema.js';

const META_APP_NAME = 'branding.appName';
const META_ICON_TYPE = 'branding.iconType';
const META_PRESET_ID = 'branding.presetId';
const META_CUSTOM_FILE = 'branding.customFile';
const META_CUSTOM_MIME = 'branding.customMime';
const META_UPDATED_AT = 'branding.updatedAt';

const MAX_FAVICON_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
};

const DEFAULT_TAKT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="14" fill="#141414"/><rect x="2.5" y="2.5" width="59" height="59" rx="11.5" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="2.5"/><rect x="17" y="24" width="4.5" height="22" rx="2.25" fill="#F4F4F4" fill-opacity="0.45"/><rect x="29.75" y="16" width="4.5" height="32" rx="2.25" fill="#F4F4F4"/><rect x="42.5" y="22" width="4.5" height="24" rx="2.25" fill="#F4F4F4" fill-opacity="0.45"/><circle cx="32" cy="24" r="5.5" fill="#0099FF"/></svg>`;

function getMeta(db: TaktDb, key: string): string | null {
  const row = db.select().from(appMeta).where(eq(appMeta.key, key)).get();
  return row ? row.value : null;
}

function setMeta(db: TaktDb, key: string, value: string): void {
  db.insert(appMeta)
    .values({ key, value })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value },
    })
    .run();
}

function deleteMeta(db: TaktDb, key: string): void {
  db.delete(appMeta).where(eq(appMeta.key, key)).run();
}

function getBrandingDir(dataDir: string): string {
  return path.join(dataDir, 'branding');
}

function removeExistingCustomFile(db: TaktDb, dataDir: string): void {
  const existing = getMeta(db, META_CUSTOM_FILE);
  if (!existing) return;
  const safeName = path.basename(existing);
  const fullPath = path.join(getBrandingDir(dataDir), safeName);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // ignore cleanup errors
  }
  deleteMeta(db, META_CUSTOM_FILE);
  deleteMeta(db, META_CUSTOM_MIME);
}

function removeExistingPwaIcons(dataDir: string): void {
  const dir = getBrandingDir(dataDir);
  for (const name of ['icon-192.png', 'icon-512.png']) {
    const fullPath = path.join(dir, name);
    try {
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

export function getAppBranding(db: TaktDb, dataDir: string): AppBranding {
  const rawName = (getMeta(db, META_APP_NAME) ?? '').trim();
  const appName = rawName || DEFAULT_APP_NAME;
  const rawType = getMeta(db, META_ICON_TYPE);
  const presetId = getMeta(db, META_PRESET_ID);
  const customFile = getMeta(db, META_CUSTOM_FILE);
  const updatedAt = getMeta(db, META_UPDATED_AT);

  let iconType: BrandingIconType = 'default';
  if (
    rawType === 'preset' &&
    presetId &&
    BRANDING_ICON_PRESETS.some((p) => p.id === presetId)
  ) {
    iconType = 'preset';
  } else if (rawType === 'custom' && customFile) {
    const fullPath = path.join(getBrandingDir(dataDir), path.basename(customFile));
    if (fs.existsSync(fullPath)) {
      iconType = 'custom';
    }
  }

  const versionQuery = updatedAt ? `?v=${encodeURIComponent(updatedAt)}` : '';
  const faviconUrl =
    iconType === 'default' ? null : `/api/branding/favicon${versionQuery}`;
  const dir = getBrandingDir(dataDir);
  const pwaIcon192Url =
    iconType !== 'default' && fs.existsSync(path.join(dir, 'icon-192.png'))
      ? `/api/branding/icon-192.png${versionQuery}`
      : null;
  const pwaIcon512Url =
    iconType !== 'default' && fs.existsSync(path.join(dir, 'icon-512.png'))
      ? `/api/branding/icon-512.png${versionQuery}`
      : null;

  return {
    appName,
    iconType,
    presetId: iconType === 'preset' ? presetId : null,
    faviconUrl,
    pwaIcon192Url,
    pwaIcon512Url,
    updatedAt,
  };
}

export function updateAppBranding(
  db: TaktDb,
  dataDir: string,
  input: UpdateAppBrandingInput
): AppBranding {
  if (typeof input.appName === 'string') {
    const cleaned = input.appName.replace(/[\r\n\t]+/g, ' ').trim();
    if (cleaned.length > 40) {
      throw new Error('Nama aplikasi maksimal 40 karakter');
    }
    if (!cleaned || cleaned === DEFAULT_APP_NAME) {
      deleteMeta(db, META_APP_NAME);
    } else {
      setMeta(db, META_APP_NAME, cleaned);
    }
  }

  if (input.iconType === 'default') {
    removeExistingCustomFile(db, dataDir);
    removeExistingPwaIcons(dataDir);
    setMeta(db, META_ICON_TYPE, 'default');
    deleteMeta(db, META_PRESET_ID);
  } else if (input.iconType === 'preset') {
    const presetId = (input.presetId ?? '').trim();
    const found = BRANDING_ICON_PRESETS.find((p) => p.id === presetId);
    if (!found) {
      throw new Error('Preset ikon tidak ditemukan');
    }
    removeExistingCustomFile(db, dataDir);
    setMeta(db, META_ICON_TYPE, 'preset');
    setMeta(db, META_PRESET_ID, found.id);
  }

  setMeta(db, META_UPDATED_AT, new Date().toISOString());
  return getAppBranding(db, dataDir);
}

export function saveCustomFavicon(
  db: TaktDb,
  dataDir: string,
  opts: { buffer: Buffer; mimeType: string; originalName?: string }
): AppBranding {
  if (opts.buffer.byteLength === 0) {
    throw new Error('File favicon kosong');
  }
  if (opts.buffer.byteLength > MAX_FAVICON_BYTES) {
    throw new Error('Ukuran favicon maksimal 2 MB');
  }

  const normalizedMime = opts.mimeType.split(';')[0].trim().toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[normalizedMime];
  if (!ext) {
    throw new Error('Format favicon harus PNG, SVG, ICO, WebP, atau JPG');
  }

  const dir = getBrandingDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  removeExistingCustomFile(db, dataDir);

  const filename = `favicon${ext}`;
  fs.writeFileSync(path.join(dir, filename), opts.buffer);

  setMeta(db, META_ICON_TYPE, 'custom');
  deleteMeta(db, META_PRESET_ID);
  setMeta(db, META_CUSTOM_FILE, filename);
  setMeta(db, META_CUSTOM_MIME, normalizedMime);
  setMeta(db, META_UPDATED_AT, new Date().toISOString());

  return getAppBranding(db, dataDir);
}

export function resetBrandingFavicon(db: TaktDb, dataDir: string): AppBranding {
  removeExistingCustomFile(db, dataDir);
  removeExistingPwaIcons(dataDir);
  setMeta(db, META_ICON_TYPE, 'default');
  deleteMeta(db, META_PRESET_ID);
  setMeta(db, META_UPDATED_AT, new Date().toISOString());
  return getAppBranding(db, dataDir);
}

function isPngBuffer(buf: Buffer): boolean {
  return (
    buf.byteLength >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

export function savePwaIcons(
  db: TaktDb,
  dataDir: string,
  opts: { icon192?: Buffer; icon512?: Buffer }
): AppBranding {
  const dir = getBrandingDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });

  if (opts.icon192) {
    if (opts.icon192.byteLength > MAX_FAVICON_BYTES || !isPngBuffer(opts.icon192)) {
      throw new Error('icon-192 harus berupa file PNG valid (maks. 2 MB)');
    }
    fs.writeFileSync(path.join(dir, 'icon-192.png'), opts.icon192);
  }
  if (opts.icon512) {
    if (opts.icon512.byteLength > MAX_FAVICON_BYTES || !isPngBuffer(opts.icon512)) {
      throw new Error('icon-512 harus berupa file PNG valid (maks. 2 MB)');
    }
    fs.writeFileSync(path.join(dir, 'icon-512.png'), opts.icon512);
  }

  setMeta(db, META_UPDATED_AT, new Date().toISOString());
  return getAppBranding(db, dataDir);
}

export function resolvePwaIconAsset(
  dataDir: string,
  size: 192 | 512
): { body: Buffer; mimeType: string } | null {
  const fullPath = path.join(getBrandingDir(dataDir), `icon-${size}.png`);
  if (!fs.existsSync(fullPath)) return null;
  return {
    body: fs.readFileSync(fullPath),
    mimeType: 'image/png',
  };
}

export function resolveFaviconAsset(
  db: TaktDb,
  dataDir: string
): { body: Buffer; mimeType: string } {
  const branding = getAppBranding(db, dataDir);

  if (branding.iconType === 'preset' && branding.presetId) {
    const preset = BRANDING_ICON_PRESETS.find((p) => p.id === branding.presetId);
    if (preset) {
      return {
        body: Buffer.from(preset.svg, 'utf8'),
        mimeType: 'image/svg+xml; charset=utf-8',
      };
    }
  }

  if (branding.iconType === 'custom') {
    const file = getMeta(db, META_CUSTOM_FILE);
    const mime = getMeta(db, META_CUSTOM_MIME) ?? 'image/png';
    if (file) {
      const fullPath = path.join(getBrandingDir(dataDir), path.basename(file));
      if (fs.existsSync(fullPath)) {
        return {
          body: fs.readFileSync(fullPath),
          mimeType: mime,
        };
      }
    }
  }

  return {
    body: Buffer.from(DEFAULT_TAKT_SVG, 'utf8'),
    mimeType: 'image/svg+xml; charset=utf-8',
  };
}
