import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type {
  ComposioCatalogResponse,
  ComposioStatusResponse,
  ComposioToolkitItem,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { appMeta } from '../db/schema.js';
import type { AgyRunner } from '../runner/agy-runner.js';
import { deleteGlobalMcpEntry, upsertGlobalMcpEntry } from './plugin-connections.js';

const COMPOSIO_API_BASE = 'https://backend.composio.dev/api/v3';
const COMPOSIO_META_KEY = 'composio_config';
const COMPOSIO_MCP_KEY = 'takt-composio';
const DEFAULT_USER_ID = 'takt-owner';

/**
 * Toolkits already covered natively by official `agy` plugins (Google Workspace,
 * Notion, Cloudflare, ClickUp, Chrome DevTools). Excluded from the Composio
 * catalog to prevent duplicate/confusing connections.
 */
export const EXCLUDED_NATIVE_AGY_SLUGS = new Set([
  'gmail',
  'gdrive',
  'gdocs',
  'gsheets',
  'gslides',
  'gcalendar',
  'googledrive',
  'googledocs',
  'googlesheets',
  'googleslides',
  'googlecalendar',
  'googlemeet',
  'googlechat',
  'googleworkspace',
  'google_workspace',
  'google_drive',
  'google_docs',
  'google_sheets',
  'google_slides',
  'google_calendar',
  'google_meet',
  'google_chat',
  'notion',
  'cloudflare',
  'clickup',
  'chrome_devtools',
  'chromedevtools',
]);

export function isExcludedNativeSlug(slug: string): boolean {
  const norm = slug.trim().toLowerCase().replace(/-/g, '_');
  const compact = norm.replace(/_/g, '');
  return EXCLUDED_NATIVE_AGY_SLUGS.has(norm) || EXCLUDED_NATIVE_AGY_SLUGS.has(compact);
}

export function normalizeComposioCategory(raw?: string | null, slug?: string): string {
  const s = (slug ?? '').trim().toLowerCase();
  if (['instagram', 'tiktok', 'youtube', 'threads', 'twitter', 'linkedin', 'facebook', 'pinterest', 'reddit', 'bluesky'].includes(s)) {
    return 'Social media';
  }
  if (['figma', 'canva', 'dribbble', 'cloudinary', 'elevenlabs', 'loom', 'mux'].includes(s)) {
    return 'Design & media';
  }
  if (['github', 'gitlab', 'supabase', 'sentry', 'vercel', 'linear', 'datadog', 'neon', 'docker'].includes(s)) {
    return 'Developer tools';
  }
  if (['slack', 'discord', 'telegram', 'whatsapp', 'zoom', 'intercom', 'zendesk'].includes(s)) {
    return 'Communication';
  }

  const c = (raw ?? '').trim().toLowerCase();
  if (!c) return 'Productivity';
  if (c.includes('social')) return 'Social media';
  if (c.includes('design') || c.includes('image') || c.includes('video') || c.includes('audio') || c.includes('media')) {
    return 'Design & media';
  }
  if (c.includes('develop') || c.includes('database') || c.includes('code') || c.includes('git') || c.includes('devops') || c.includes('scraping') || c.includes('browser')) {
    return 'Developer tools';
  }
  if (c.includes('chat') || c.includes('communicat') || c.includes('email') || c.includes('messag')) {
    return 'Communication';
  }
  if (c.includes('crm') || c.includes('sales') || c.includes('market') || c.includes('payment') || c.includes('ecommerce') || c.includes('finance') || c.includes('business') || c.includes('signature')) {
    return 'CRM & business';
  }
  if (c.includes('ai') || c.includes('artificial') || c.includes('analytics') || c.includes('search') || c.includes('research') || c.includes('data')) {
    return 'AI & data';
  }
  return 'Productivity';
}

const CURATED_TOOLKITS: Array<{
  slug: string;
  name: string;
  description: string;
  category: string;
}> = [
  {
    slug: 'figma',
    name: 'Figma',
    description: 'Read designs, frames, styles, and assets from Figma files',
    category: 'Design & media',
  },
  {
    slug: 'instagram',
    name: 'Instagram',
    description: 'Publish posts & Reels, read insights, and manage comments',
    category: 'Social media',
  },
  {
    slug: 'tiktok',
    name: 'TikTok',
    description: 'Upload and publish videos, check status, and view stats',
    category: 'Social media',
  },
  {
    slug: 'github',
    name: 'GitHub',
    description: 'Manage repositories, issues, pull requests, and Actions',
    category: 'Developer tools',
  },
  {
    slug: 'slack',
    name: 'Slack',
    description: 'Send messages, read channels, and search threads',
    category: 'Communication',
  },
  {
    slug: 'youtube',
    name: 'YouTube',
    description: 'Manage videos, playlists, comments, and channel analytics',
    category: 'Social media',
  },
  {
    slug: 'threads',
    name: 'Threads',
    description: 'Publish posts, monitor discussions, and manage replies',
    category: 'Social media',
  },
  {
    slug: 'twitter',
    name: 'X (Twitter)',
    description: 'Post updates, read timelines, search tweets, and manage DMs',
    category: 'Social media',
  },
  {
    slug: 'linkedin',
    name: 'LinkedIn',
    description: 'Draft and publish posts and track profile activity',
    category: 'Social media',
  },
  {
    slug: 'supabase',
    name: 'Supabase',
    description: 'Inspect databases, run queries, and manage projects',
    category: 'Developer tools',
  },
  {
    slug: 'sentry',
    name: 'Sentry',
    description: 'Inspect production errors, stack traces, and issues',
    category: 'Developer tools',
  },
  {
    slug: 'linear',
    name: 'Linear',
    description: 'Create and update issues, cycles, and projects',
    category: 'Developer tools',
  },
  {
    slug: 'discord',
    name: 'Discord',
    description: 'Send messages, read channels, and manage servers',
    category: 'Communication',
  },
  {
    slug: 'jira',
    name: 'Jira',
    description: 'Track tickets, sprints, boards, and issue workflows',
    category: 'Productivity',
  },
  {
    slug: 'trello',
    name: 'Trello',
    description: 'Manage boards, lists, cards, checklists, and labels',
    category: 'Productivity',
  },
  {
    slug: 'airtable',
    name: 'Airtable',
    description: 'Query, create, and update bases, tables, and records',
    category: 'Productivity',
  },
  {
    slug: 'asana',
    name: 'Asana',
    description: 'Organize projects, tasks, sections, and deliverables',
    category: 'Productivity',
  },
  {
    slug: 'hubspot',
    name: 'HubSpot',
    description: 'Manage CRM contacts, companies, deals, and pipelines',
    category: 'CRM & business',
  },
  {
    slug: 'stripe',
    name: 'Stripe',
    description: 'Check customers, invoices, subscriptions, and payments',
    category: 'CRM & business',
  },
];

interface StoredComposioConfig {
  apiKeyEnc: string;
  apiKeyIv: string;
  apiKeyHint: string;
  userId: string;
  sessionId: string | null;
  mcpUrl: string | null;
  mcpHeadersEnc?: string | null;
  mcpHeadersIv?: string | null;
  connectedAt: string;
  lastError?: string | null;
}

function deriveKey(sessionSecret: string): Buffer {
  return crypto.createHash('sha256').update(`takt:composio:${sessionSecret}`).digest();
}

function encryptText(plain: string, sessionSecret: string): { enc: string; iv: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(sessionSecret), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    enc: Buffer.concat([encrypted, tag]).toString('base64'),
    iv: iv.toString('base64'),
  };
}

function decryptText(encB64: string, ivB64: string, sessionSecret: string): string {
  const raw = Buffer.from(encB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const ciphertext = raw.subarray(0, raw.length - 16);
  const tag = raw.subarray(raw.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(sessionSecret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

function loadStoredConfig(db: TaktDb): StoredComposioConfig | null {
  const row = db.select().from(appMeta).where(eq(appMeta.key, COMPOSIO_META_KEY)).get();
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as StoredComposioConfig;
  } catch {
    return null;
  }
}

function saveStoredConfig(db: TaktDb, cfg: StoredComposioConfig): void {
  db.insert(appMeta)
    .values({ key: COMPOSIO_META_KEY, value: JSON.stringify(cfg) })
    .onConflictDoUpdate({
      target: appMeta.key,
      set: { value: JSON.stringify(cfg) },
    })
    .run();
}

async function composioFetch<T>(
  apiKey: string,
  pathname: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${COMPOSIO_API_BASE}${pathname}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-api-key': apiKey,
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { message: text };
  }

  if (!res.ok) {
    const msg =
      (parsed as { message?: string; error?: string | { message?: string } })?.message ||
      (typeof (parsed as { error?: unknown })?.error === 'string'
        ? (parsed as { error: string }).error
        : (parsed as { error?: { message?: string } })?.error?.message) ||
      `Composio API error (${res.status})`;
    throw new Error(msg);
  }
  return parsed as T;
}

async function createComposioSession(
  apiKey: string,
  userId: string
): Promise<{ sessionId: string; mcpUrl: string; mcpHeaders: Record<string, string> }> {
  const disableSlugs = Array.from(EXCLUDED_NATIVE_AGY_SLUGS);
  let raw: Record<string, unknown>;
  try {
    raw = await composioFetch<Record<string, unknown>>(apiKey, '/tool_router/session', {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
        toolkits: { disable: disableSlugs },
      }),
    });
  } catch {
    // Fallback if Composio rejects any unknown slug in disable list
    raw = await composioFetch<Record<string, unknown>>(apiKey, '/tool_router/session', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  }

  const sessionId = String(raw.session_id ?? raw.id ?? '').trim();
  const mcpObj = (raw.mcp ?? {}) as { url?: string; headers?: Record<string, string> };
  const mcpUrl = String(mcpObj.url ?? raw.mcp_url ?? 'https://connect.composio.dev/mcp').trim();
  const mcpHeaders: Record<string, string> = {
    ...(mcpObj.headers && typeof mcpObj.headers === 'object' ? mcpObj.headers : {}),
  };
  if (!mcpHeaders['x-api-key'] && !mcpHeaders.Authorization) {
    mcpHeaders['x-api-key'] = apiKey;
  }

  if (!sessionId) {
    throw new Error('Composio tidak mengembalikan session_id. Pastikan API Key memiliki izin Session Management.');
  }
  return { sessionId, mcpUrl, mcpHeaders };
}

async function fetchConnectedAccountsMap(
  apiKey: string,
  userId: string
): Promise<Map<string, string>> {
  const connected = new Map<string, string>();
  try {
    const data = await composioFetch<{
      items?: Array<{
        id?: string;
        status?: string;
        toolkit?: { slug?: string } | string;
        appUniqueId?: string;
        appName?: string;
      }>;
    }>(apiKey, `/connected_accounts?user_ids=${encodeURIComponent(userId)}&limit=100`);

    for (const item of data.items ?? []) {
      const status = String(item.status ?? '').toUpperCase();
      if (status && status !== 'ACTIVE' && status !== 'CONNECTED') continue;
      const slug =
        typeof item.toolkit === 'string'
          ? item.toolkit
          : item.toolkit?.slug ?? item.appName ?? item.appUniqueId ?? '';
      const norm = slug.trim().toLowerCase();
      if (norm && item.id) {
        connected.set(norm, item.id);
      }
    }
  } catch {
    // Non-fatal: catalog still renders even if connected_accounts query fails
  }
  return connected;
}

export async function connectComposioApiKey(opts: {
  db: TaktDb;
  runner: AgyRunner;
  sessionSecret: string;
  apiKey: string;
}): Promise<ComposioStatusResponse> {
  const cleanKey = opts.apiKey.trim();
  if (!cleanKey || cleanKey.length < 8) {
    throw new Error('Composio API Key tidak valid.');
  }

  const userId = DEFAULT_USER_ID;
  const session = await createComposioSession(cleanKey, userId);

  // Sync global MCP entry `takt-composio` so all Takt bots immediately get Composio tools
  await upsertGlobalMcpEntry(opts.runner, COMPOSIO_MCP_KEY, {
    serverUrl: session.mcpUrl,
    headers: session.mcpHeaders,
  });

  const apiKeyBox = encryptText(cleanKey, opts.sessionSecret);
  const headersBox = encryptText(JSON.stringify(session.mcpHeaders), opts.sessionSecret);
  const connectedAt = new Date().toISOString();

  saveStoredConfig(opts.db, {
    apiKeyEnc: apiKeyBox.enc,
    apiKeyIv: apiKeyBox.iv,
    apiKeyHint: maskApiKey(cleanKey),
    userId,
    sessionId: session.sessionId,
    mcpUrl: session.mcpUrl,
    mcpHeadersEnc: headersBox.enc,
    mcpHeadersIv: headersBox.iv,
    connectedAt,
    lastError: null,
  });

  const connectedMap = await fetchConnectedAccountsMap(cleanKey, userId);
  return {
    configured: true,
    apiKeyHint: maskApiKey(cleanKey),
    sessionId: session.sessionId,
    mcpUrl: session.mcpUrl,
    mcpKey: COMPOSIO_MCP_KEY,
    connectedCount: connectedMap.size,
    connectedAt,
    lastError: null,
  };
}

export async function getComposioStatus(
  db: TaktDb,
  sessionSecret: string
): Promise<ComposioStatusResponse> {
  const cfg = loadStoredConfig(db);
  if (!cfg) {
    return {
      configured: false,
      apiKeyHint: null,
      sessionId: null,
      mcpUrl: null,
      mcpKey: COMPOSIO_MCP_KEY,
      connectedCount: 0,
      connectedAt: null,
      lastError: null,
    };
  }

  let connectedCount = 0;
  try {
    const apiKey = decryptText(cfg.apiKeyEnc, cfg.apiKeyIv, sessionSecret);
    const map = await fetchConnectedAccountsMap(apiKey, cfg.userId || DEFAULT_USER_ID);
    connectedCount = map.size;
  } catch {
    // ignore
  }

  return {
    configured: true,
    apiKeyHint: cfg.apiKeyHint,
    sessionId: cfg.sessionId,
    mcpUrl: cfg.mcpUrl,
    mcpKey: COMPOSIO_MCP_KEY,
    connectedCount,
    connectedAt: cfg.connectedAt,
    lastError: cfg.lastError ?? null,
  };
}

export async function getComposioCatalog(
  db: TaktDb,
  sessionSecret: string,
  searchQuery?: string
): Promise<ComposioCatalogResponse> {
  const cfg = loadStoredConfig(db);
  if (!cfg) {
    return {
      status: {
        configured: false,
        apiKeyHint: null,
        sessionId: null,
        mcpUrl: null,
        mcpKey: COMPOSIO_MCP_KEY,
        connectedCount: 0,
        connectedAt: null,
        lastError: null,
      },
      toolkits: [],
    };
  }

  const apiKey = decryptText(cfg.apiKeyEnc, cfg.apiKeyIv, sessionSecret);
  const userId = cfg.userId || DEFAULT_USER_ID;
  const connectedMap = await fetchConnectedAccountsMap(apiKey, userId);

  const bySlug = new Map<string, ComposioToolkitItem>();

  // Seed curated popular toolkits first (excluding native agy plugins)
  for (const item of CURATED_TOOLKITS) {
    if (isExcludedNativeSlug(item.slug)) continue;
    const connectedAccountId = connectedMap.get(item.slug) ?? null;
    bySlug.set(item.slug, {
      slug: item.slug,
      name: item.name,
      description: item.description,
      logo: null,
      category: item.category,
      connected: Boolean(connectedAccountId),
      connectedAccountId,
    });
  }

  // Merge live toolkits from Composio v3 API (filtering out native agy plugins)
  try {
    const qParam = searchQuery?.trim() ? `&search=${encodeURIComponent(searchQuery.trim())}` : '';
    const live = await composioFetch<{
      items?: Array<{
        slug?: string;
        name?: string;
        meta?: { description?: string; logo?: string; categories?: Array<{ name?: string }> };
        description?: string;
        logo?: string;
      }>;
    }>(apiKey, `/toolkits?limit=60${qParam}`);

    for (const tk of live.items ?? []) {
      const slug = String(tk.slug ?? '').trim().toLowerCase();
      if (!slug || isExcludedNativeSlug(slug)) continue;
      const connectedAccountId = connectedMap.get(slug) ?? null;
      const existing = bySlug.get(slug);
      bySlug.set(slug, {
        slug,
        name: tk.name?.trim() || existing?.name || slug,
        description:
          tk.meta?.description?.trim() ||
          tk.description?.trim() ||
          existing?.description ||
          `Connect ${tk.name || slug} via Composio MCP.`,
        logo: tk.meta?.logo ?? tk.logo ?? existing?.logo ?? null,
        category: existing?.category ?? normalizeComposioCategory(tk.meta?.categories?.[0]?.name, slug),
        connected: Boolean(connectedAccountId),
        connectedAccountId,
      });
    }
  } catch {
    // Fallback cleanly to curated list if live /toolkits fetch fails
  }

  let toolkits = Array.from(bySlug.values());
  const q = searchQuery?.trim().toLowerCase();
  if (q) {
    toolkits = toolkits.filter(
      (t) =>
        t.slug.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.category ?? '').toLowerCase().includes(q)
    );
  }

  // Sort: connected first, then curated order / alphabetical
  const curatedOrder = new Map(CURATED_TOOLKITS.map((c, idx) => [c.slug, idx]));
  toolkits.sort((a, b) => {
    if (a.connected !== b.connected) return a.connected ? -1 : 1;
    const rankA = curatedOrder.has(a.slug) ? curatedOrder.get(a.slug)! : 999;
    const rankB = curatedOrder.has(b.slug) ? curatedOrder.get(b.slug)! : 999;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  });

  return {
    status: {
      configured: true,
      apiKeyHint: cfg.apiKeyHint,
      sessionId: cfg.sessionId,
      mcpUrl: cfg.mcpUrl,
      mcpKey: COMPOSIO_MCP_KEY,
      connectedCount: connectedMap.size,
      connectedAt: cfg.connectedAt,
      lastError: cfg.lastError ?? null,
    },
    toolkits,
  };
}

export async function createComposioConnectLink(opts: {
  db: TaktDb;
  runner: AgyRunner;
  sessionSecret: string;
  toolkit: string;
  callbackUrl?: string;
}): Promise<{ redirectUrl: string; toolkit: string }> {
  const slug = opts.toolkit.trim().toLowerCase();
  if (!slug) throw new Error('Toolkit slug wajib diisi.');
  if (isExcludedNativeSlug(slug)) {
    throw new Error(`"${slug}" sudah tersedia langsung sebagai plugin native agy.`);
  }

  const cfg = loadStoredConfig(opts.db);
  if (!cfg) {
    throw new Error('Composio API Key belum diatur. Masukkan API Key Composio terlebih dahulu.');
  }

  const apiKey = decryptText(cfg.apiKeyEnc, cfg.apiKeyIv, opts.sessionSecret);
  const userId = cfg.userId || DEFAULT_USER_ID;
  let sessionId = cfg.sessionId;

  const requestLink = async (sid: string) => {
    const body: Record<string, unknown> = { toolkit: slug };
    if (opts.callbackUrl?.trim()) {
      body.callback_url = opts.callbackUrl.trim();
    }
    const res = await composioFetch<{ redirect_url?: string; url?: string; link?: string }>(
      apiKey,
      `/tool_router/session/${encodeURIComponent(sid)}/link`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );
    const redirectUrl = String(res.redirect_url ?? res.url ?? res.link ?? '').trim();
    if (!redirectUrl) {
      throw new Error('Composio tidak mengembalikan link OAuth untuk toolkit ini.');
    }
    return redirectUrl;
  };

  try {
    if (!sessionId) {
      const created = await createComposioSession(apiKey, userId);
      sessionId = created.sessionId;
      saveStoredConfig(opts.db, { ...cfg, sessionId, mcpUrl: created.mcpUrl });
    }
    const redirectUrl = await requestLink(sessionId);
    return { redirectUrl, toolkit: slug };
  } catch {
    // Session might have expired — refresh session once and retry
    const recreated = await createComposioSession(apiKey, userId);
    const headersBox = encryptText(JSON.stringify(recreated.mcpHeaders), opts.sessionSecret);
    saveStoredConfig(opts.db, {
      ...cfg,
      sessionId: recreated.sessionId,
      mcpUrl: recreated.mcpUrl,
      mcpHeadersEnc: headersBox.enc,
      mcpHeadersIv: headersBox.iv,
    });
    await upsertGlobalMcpEntry(opts.runner, COMPOSIO_MCP_KEY, {
      serverUrl: recreated.mcpUrl,
      headers: recreated.mcpHeaders,
    });
    const redirectUrl = await requestLink(recreated.sessionId);
    return { redirectUrl, toolkit: slug };
  }
}

export async function disconnectComposioToolkit(opts: {
  db: TaktDb;
  sessionSecret: string;
  connectedAccountId: string;
}): Promise<{ disconnected: boolean }> {
  const cfg = loadStoredConfig(opts.db);
  if (!cfg) throw new Error('Composio belum terhubung.');
  const apiKey = decryptText(cfg.apiKeyEnc, cfg.apiKeyIv, opts.sessionSecret);
  await composioFetch(apiKey, `/connected_accounts/${encodeURIComponent(opts.connectedAccountId)}`, {
    method: 'DELETE',
  });
  return { disconnected: true };
}

export async function disconnectComposio(opts: {
  db: TaktDb;
  runner: AgyRunner;
}): Promise<{ disconnected: boolean }> {
  opts.db.delete(appMeta).where(eq(appMeta.key, COMPOSIO_META_KEY)).run();
  await deleteGlobalMcpEntry(opts.runner, COMPOSIO_MCP_KEY).catch(() => {});
  return { disconnected: true };
}
