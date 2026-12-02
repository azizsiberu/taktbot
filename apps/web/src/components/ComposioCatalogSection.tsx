import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  PlugZap,
  RefreshCw,
  Unplug,
} from 'lucide-react';
import type { ComposioStatusResponse, ComposioToolkitItem } from '@takt/shared';
import { api } from '../lib/api';

interface ComposioCatalogSectionProps {
  searchQuery: string;
}

export function ComposioCatalogSection({ searchQuery }: ComposioCatalogSectionProps) {
  const [status, setStatus] = useState<ComposioStatusResponse | null>(null);
  const [toolkits, setToolkits] = useState<ComposioToolkitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [awaitingOAuth, setAwaitingOAuth] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const PREFERRED_CATEGORY_ORDER = [
    'Social Media',
    'Design & Creative',
    'Developer & Cloud',
    'Communication',
    'Productivity',
    'CRM & Business',
  ];

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tk of toolkits) {
      const cat = tk.category?.trim() || 'Apps';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    const ordered = Array.from(counts.keys()).sort((a, b) => {
      const ia = PREFERRED_CATEGORY_ORDER.indexOf(a);
      const ib = PREFERRED_CATEGORY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return ordered.map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [toolkits]);

  const groupedToolkits = useMemo(() => {
    const filtered =
      selectedCategory === 'all'
        ? toolkits
        : selectedCategory === 'connected'
          ? toolkits.filter((t) => t.connected)
          : toolkits.filter((t) => (t.category?.trim() || 'Apps') === selectedCategory);

    const map = new Map<string, ComposioToolkitItem[]>();
    for (const tk of filtered) {
      const cat = tk.category?.trim() || 'Apps';
      const arr = map.get(cat) ?? [];
      arr.push(tk);
      map.set(cat, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const ia = PREFERRED_CATEGORY_ORDER.indexOf(a);
      const ib = PREFERRED_CATEGORY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [toolkits, selectedCategory]);

  const loadCatalog = useCallback(async (q?: string) => {
    try {
      setLoading(true);
      const res = await api.getComposioCatalog(q);
      setStatus(res.status);
      setToolkits(res.toolkits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Composio catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog(searchQuery);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadCatalog, searchQuery]);

  // Auto-refresh catalog when user finishes OAuth in the external tab and returns
  useEffect(() => {
    if (!awaitingOAuth) return;
    const onReturn = () => {
      if (!document.hidden) {
        setAwaitingOAuth(false);
        void loadCatalog(searchQuery);
      }
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [awaitingOAuth, loadCatalog, searchQuery]);

  const handleConnectKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = apiKeyInput.trim();
    if (!key) return;
    setError(null);
    setNotice(null);
    setBusySlug('__connect_key__');
    try {
      const res = await api.connectComposio(key);
      setStatus(res.status);
      setToolkits(res.toolkits);
      setApiKeyInput('');
      setNotice('Composio connected and global MCP `takt-composio` is now active for all bots.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect Composio API Key.');
    } finally {
      setBusySlug(null);
    }
  };

  const handleDisconnectComposio = async () => {
    setError(null);
    setNotice(null);
    setBusySlug('__disconnect_all__');
    try {
      const res = await api.disconnectComposio();
      setStatus(res.status);
      setToolkits([]);
      setNotice('Composio disconnected and `takt-composio` removed from global MCP.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect Composio.');
    } finally {
      setBusySlug(null);
    }
  };

  const handleConnectToolkit = async (toolkit: ComposioToolkitItem) => {
    setError(null);
    setNotice(null);
    setBusySlug(toolkit.slug);
    try {
      const res = await api.createComposioToolkitLink(toolkit.slug);
      setAwaitingOAuth(true);
      window.open(res.redirectUrl, '_blank', 'noopener,noreferrer');
      setNotice(
        `Opened OAuth tab for ${toolkit.name}. Complete sign-in in your browser and return here to refresh automatically.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to start OAuth for ${toolkit.name}.`);
    } finally {
      setBusySlug(null);
    }
  };

  const handleDisconnectToolkit = async (toolkit: ComposioToolkitItem) => {
    if (!toolkit.connectedAccountId) return;
    setError(null);
    setNotice(null);
    setBusySlug(toolkit.slug);
    try {
      const res = await api.disconnectComposioToolkit(toolkit.connectedAccountId);
      setStatus(res.status);
      setToolkits(res.toolkits);
      setNotice(`Disconnected ${toolkit.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to disconnect ${toolkit.name}.`);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <section className="space-y-3 border-t border-[rgba(255,255,255,0.08)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
            Composio MCP Catalog
          </span>
          {status?.configured && (
            <span className="inline-flex items-center gap-1 rounded border border-[rgba(95,167,119,0.3)] bg-[rgba(95,167,119,0.1)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8AC99E]">
              <Check className="h-2.5 w-2.5" strokeWidth={2} />
              <span>
                Connected · {status.connectedCount} app · {status.apiKeyHint}
              </span>
            </span>
          )}
        </div>

        {status?.configured && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || busySlug !== null}
              onClick={() => void loadCatalog(searchQuery)}
              className="inline-flex items-center gap-1 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#141414] px-2 py-1 font-mono-tabular text-[10.5px] text-[#BDBDBD] transition-colors hover:bg-[#1E1E1E] hover:text-white disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.7} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={busySlug !== null}
              onClick={() => void handleDisconnectComposio()}
              className="inline-flex items-center gap-1 rounded-[5px] border border-[rgba(217,83,79,0.3)] bg-[rgba(217,83,79,0.08)] px-2 py-1 font-mono-tabular text-[10.5px] text-[#E68A87] transition-colors hover:bg-[rgba(217,83,79,0.18)] disabled:opacity-40"
            >
              <Unplug className="h-3 w-3" strokeWidth={1.7} />
              <span>Disconnect</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-[6px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.08)] px-3 py-2 font-mono-tabular text-[11.5px] text-[#E68A87]">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-[6px] border border-[rgba(0,153,255,0.3)] bg-[rgba(0,153,255,0.08)] px-3 py-2 text-[11.5px] text-[#9FD4FF]">
          {notice}
        </div>
      )}

      {!status?.configured ? (
        <div className="rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#F4F4F4]">
              <PlugZap className="h-4 w-4 text-[#7CC8FF]" strokeWidth={1.7} />
              <span>Enable 1-Click OAuth Catalog via Composio</span>
            </div>
            <a
              href="https://app.composio.dev/settings"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] text-[#7CC8FF] hover:underline"
            >
              <span>Get API Key</span>
              <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
            </a>
          </div>
          <p className="mt-1.5 text-[12px] leading-[1.5] text-[#8A8A8A]">
            Enter your Composio API Key to unlock the 1-click OAuth catalog (Figma, Slack, GitHub,
            Linear, Jira, HubSpot, etc.). Native <code>agy</code> plugins (Google Workspace, Notion,
            Cloudflare, ClickUp) are automatically excluded to avoid duplicates.
          </p>
          <form onSubmit={(e) => void handleConnectKey(e)} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C5C5C]" />
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="ak_xxxxxxxxxxxxxxxxxxxx"
                autoComplete="off"
                className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#080808] py-1.5 pl-8 pr-3 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[#0099FF] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!apiKeyInput.trim() || busySlug !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
            >
              {busySlug === '__connect_key__' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Connect Composio</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[11.5px] text-[#7A7A7A]">
            Synced as global MCP <code className="text-[#A8A8A8]">{status.mcpKey}</code>.
            Google Workspace, Notion, Cloudflare, and ClickUp are excluded since they are available
            natively above.
          </p>

          {/* Category Filter Pills */}
          {toolkits.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`rounded-full px-2.5 py-1 font-mono-tabular text-[10.5px] transition-colors ${
                  selectedCategory === 'all'
                    ? 'bg-[#0099FF] text-white'
                    : 'border border-[rgba(255,255,255,0.08)] bg-[#121212] text-[#9A9A9A] hover:bg-[#1B1B1B] hover:text-[#E8E8E8]'
                }`}
              >
                All ({toolkits.length})
              </button>
              {status.connectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory('connected')}
                  className={`rounded-full px-2.5 py-1 font-mono-tabular text-[10.5px] transition-colors ${
                    selectedCategory === 'connected'
                      ? 'bg-[#5FA777] text-white'
                      : 'border border-[rgba(95,167,119,0.28)] bg-[rgba(95,167,119,0.08)] text-[#8AC99E] hover:bg-[rgba(95,167,119,0.16)]'
                  }`}
                >
                  Connected ({status.connectedCount})
                </button>
              )}
              {categories.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => setSelectedCategory(cat.name)}
                  className={`rounded-full px-2.5 py-1 font-mono-tabular text-[10.5px] transition-colors ${
                    selectedCategory === cat.name
                      ? 'bg-[#0099FF] text-white'
                      : 'border border-[rgba(255,255,255,0.08)] bg-[#121212] text-[#9A9A9A] hover:bg-[#1B1B1B] hover:text-[#E8E8E8]'
                  }`}
                >
                  {cat.name} ({cat.count})
                </button>
              ))}
            </div>
          )}

          {loading && toolkits.length === 0 ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0E0E0E] px-3.5 py-3 text-[12px] text-[#8A8A8A]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7CC8FF]" />
              <span>Loading Composio catalog…</span>
            </div>
          ) : groupedToolkits.length === 0 ? (
            <div className="rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0E0E0E] px-3.5 py-3 text-[12px] text-[#7A7A7A]">
              No Composio apps match this filter.
            </div>
          ) : (
            <div className="space-y-3.5 pt-1">
              {groupedToolkits.map(([categoryName, items]) => (
                <div key={categoryName} className="space-y-1.5">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                    {categoryName}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {items.map((tk) => {
                      const isBusy = busySlug === tk.slug;
                      return (
                        <div
                          key={tk.slug}
                          className="flex items-start justify-between gap-3 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13px] font-medium text-[#F4F4F4]">
                                {tk.name}
                              </span>
                              <span className="font-mono-tabular text-[10.5px] text-[#5C5C5C]">
                                {tk.slug}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[12px] leading-[1.45] text-[#8A8A8A]">
                              {tk.description}
                            </p>
                          </div>

                          {tk.connected ? (
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <span className="inline-flex items-center gap-1 rounded-[5px] border border-[rgba(95,167,119,0.3)] bg-[rgba(95,167,119,0.1)] px-2 py-1 font-mono-tabular text-[10.5px] text-[#8AC99E]">
                                <Check className="h-3 w-3" strokeWidth={1.8} />
                                <span>Connected</span>
                              </span>
                              {tk.connectedAccountId && (
                                <button
                                  type="button"
                                  disabled={busySlug !== null}
                                  onClick={() => void handleDisconnectToolkit(tk)}
                                  className="font-mono-tabular text-[10px] text-[#8A8A8A] hover:text-[#E68A87] disabled:opacity-40"
                                >
                                  {isBusy ? 'Disconnecting…' : 'Disconnect'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busySlug !== null}
                              onClick={() => void handleConnectToolkit(tk)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[rgba(0,153,255,0.45)] bg-[rgba(0,153,255,0.14)] px-2.5 py-1 font-mono-tabular text-[11px] text-[#5CC2FF] transition-colors hover:bg-[#0099FF] hover:text-white disabled:opacity-40"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Link2 className="h-3 w-3" strokeWidth={1.75} />
                              )}
                              <span>Connect</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
