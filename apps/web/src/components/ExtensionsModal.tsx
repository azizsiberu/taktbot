import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Check,
  Download,
  Globe,
  Loader2,
  Package,
  Plug,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MCP_TEMPLATES,
  SKILL_TEMPLATES,
  type AgyPlugin,
  type Bot,
  type BotSkill,
  type BotWorkspaceMeta,
  type McpServerConfig,
  type PluginCatalogItem,
} from '@takt/shared';
import { api } from '../lib/api';

export type ExtensionsTab = 'plugins-mcp' | 'skills';

interface ExtensionsModalProps {
  bots: Bot[];
  initialBotId: string | null;
  initialTab?: ExtensionsTab;
  agyAvailable: boolean;
  plugins: AgyPlugin[];
  catalog: PluginCatalogItem[];
  onClose: () => void;
  onPluginsChange: (next: AgyPlugin[]) => void;
  onBotWorkspaceUpdated: (botId: string, next: BotWorkspaceMeta) => void;
}

const CATEGORIES: PluginCatalogItem['category'][] = [
  'Google Workspace',
  'Developer & Cloud',
  'Design & Productivity',
];

export function ExtensionsModal({
  bots,
  initialBotId,
  initialTab = 'plugins-mcp',
  agyAvailable,
  plugins,
  catalog,
  onClose,
  onPluginsChange,
  onBotWorkspaceUpdated,
}: ExtensionsModalProps) {
  const [tab, setTab] = useState<ExtensionsTab>(initialTab);
  const [targetBotId, setTargetBotId] = useState<string>(
    initialBotId ?? bots[0]?.id ?? ''
  );
  const [workspace, setWorkspace] = useState<BotWorkspaceMeta | null>(null);
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Plugin custom target
  const [customPluginTarget, setCustomPluginTarget] = useState('');

  // Custom per-bot MCP form
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'http'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('npx');
  const [mcpArgsText, setMcpArgsText] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpEnvText, setMcpEnvText] = useState('');

  // Skill URL import & custom form
  const [skillUrl, setSkillUrl] = useState('');
  const [skillSlug, setSkillSlug] = useState<string | undefined>(undefined);
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillContent, setSkillContent] = useState('');

  const targetBot = useMemo(
    () => bots.find((b) => b.id === targetBotId) ?? bots[0] ?? null,
    [bots, targetBotId]
  );

  useEffect(() => {
    if (!targetBot) {
      setWorkspace(null);
      return;
    }
    let active = true;
    void api
      .getBotWorkspace(targetBot.id)
      .then((meta) => {
        if (active) setWorkspace(meta);
      })
      .catch(() => {
        if (active) setWorkspace(null);
      });
    return () => {
      active = false;
    };
  }, [targetBot?.id]);

  const installedPluginsByName = useMemo(
    () => new Map(plugins.map((p) => [p.name.toLowerCase(), p])),
    [plugins]
  );

  const installedSkillSlugs = useMemo(
    () => new Set((workspace?.skills ?? []).map((s) => s.slug.toLowerCase())),
    [workspace]
  );

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (item) =>
        item.displayName.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [catalog, query]);

  const filteredSkillTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SKILL_TEMPLATES;
    return SKILL_TEMPLATES.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
    );
  }, [query]);

  const syncWorkspace = (botId: string, meta: BotWorkspaceMeta) => {
    setWorkspace(meta);
    onBotWorkspaceUpdated(botId, meta);
  };

  // --- Global Plugins Actions ---
  const handleInstallPlugin = async (target: string, key: string) => {
    setError(null);
    setNotice(null);
    setBusyKey(key);
    try {
      const res = await api.installPlugin(target);
      onPluginsChange(res.plugins);
      setNotice(res.output || `Installed ${target}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to install plugin');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePlugin = async (plugin: AgyPlugin) => {
    setError(null);
    setNotice(null);
    setBusyKey(`toggle:${plugin.name}`);
    try {
      const res = plugin.enabled
        ? await api.disablePlugin(plugin.name)
        : await api.enablePlugin(plugin.name);
      onPluginsChange(res.plugins);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update plugin');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUninstallPlugin = async (name: string) => {
    setError(null);
    setNotice(null);
    setBusyKey(`del-plugin:${name}`);
    try {
      const res = await api.uninstallPlugin(name);
      onPluginsChange(res.plugins);
      setNotice(`Uninstalled ${name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to uninstall plugin');
    } finally {
      setBusyKey(null);
    }
  };

  // --- Per-Bot MCP Actions ---
  const loadMcpIntoForm = (srv: McpServerConfig) => {
    setMcpName(srv.name);
    setMcpTransport(srv.transport);
    setMcpCommand(srv.command ?? 'npx');
    setMcpArgsText((srv.args ?? []).join(' '));
    setMcpUrl(srv.url ?? '');
    setMcpEnvText(
      srv.env
        ? Object.entries(srv.env)
            .map(([k, v]) => `${k}=${v}`)
            .join('\n')
        : ''
    );
  };

  const handleSaveMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBot || !mcpName.trim()) return;
    setError(null);
    setNotice(null);
    setBusyKey('save-mcp');
    try {
      const env: Record<string, string> = {};
      for (const line of mcpEnvText.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.includes('=')) continue;
        const eqIdx = trimmed.indexOf('=');
        const k = trimmed.slice(0, eqIdx).trim();
        const v = trimmed.slice(eqIdx + 1).trim();
        if (k) env[k] = v;
      }
      const res = await api.upsertBotMcp(targetBot.id, {
        name: mcpName.trim(),
        transport: mcpTransport,
        command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
        args:
          mcpTransport === 'stdio'
            ? mcpArgsText.trim().split(/\s+/).filter(Boolean)
            : undefined,
        url: mcpTransport === 'http' ? mcpUrl.trim() : undefined,
        env: Object.keys(env).length > 0 ? env : undefined,
      });
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Saved MCP "${res.server.name}" to ${targetBot.handle}`);
      setMcpName('');
      setMcpArgsText('');
      setMcpUrl('');
      setMcpEnvText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save MCP server');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleMcp = async (srv: McpServerConfig) => {
    if (!targetBot) return;
    setError(null);
    setBusyKey(`toggle-mcp:${srv.name}`);
    try {
      const res = await api.upsertBotMcp(targetBot.id, { ...srv, disabled: !srv.disabled });
      syncWorkspace(targetBot.id, res.workspace);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update MCP server');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteMcp = async (name: string) => {
    if (!targetBot) return;
    setError(null);
    setBusyKey(`del-mcp:${name}`);
    try {
      const res = await api.deleteBotMcp(targetBot.id, name);
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Removed MCP "${name}" from ${targetBot.handle}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete MCP server');
    } finally {
      setBusyKey(null);
    }
  };

  // --- Skill Actions ---
  const handleQuickInstallSkill = async (tpl: BotSkill) => {
    if (!targetBot) return;
    setError(null);
    setNotice(null);
    setBusyKey(`tpl-skill:${tpl.slug}`);
    try {
      const res = await api.upsertBotSkill(targetBot.id, tpl);
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Installed skill "${tpl.name}" to ${targetBot.handle}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to install skill');
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportSkillUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBot || !skillUrl.trim()) return;
    setError(null);
    setNotice(null);
    setBusyKey('import-skill-url');
    try {
      const res = await api.importBotSkillUrl(targetBot.id, skillUrl.trim());
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Imported skill "${res.skill.name}" into ${targetBot.handle}`);
      setSkillUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import skill URL');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveCustomSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBot || !skillName.trim() || !skillContent.trim()) return;
    setError(null);
    setNotice(null);
    setBusyKey('save-skill');
    try {
      const res = await api.upsertBotSkill(targetBot.id, {
        slug: skillSlug,
        name: skillName.trim(),
        description: skillDesc.trim(),
        content: skillContent.trim(),
      });
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Saved skill "${res.skill.name}" to ${targetBot.handle}`);
      setSkillSlug(undefined);
      setSkillName('');
      setSkillDesc('');
      setSkillContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save skill');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSkill = async (slug: string) => {
    if (!targetBot) return;
    setError(null);
    setBusyKey(`del-skill:${slug}`);
    try {
      const res = await api.deleteBotSkill(targetBot.id, slug);
      syncWorkspace(targetBot.id, res.workspace);
      setNotice(`Removed skill "${slug}" from ${targetBot.handle}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete skill');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Takt Extensions Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
        className="flex max-h-[90dvh] w-full max-w-[760px] flex-col overflow-hidden rounded-[10px] border border-[rgba(255,255,255,0.14)] bg-[#121212] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.08)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[#0099FF]" strokeWidth={1.5} />
              <h2 className="font-display truncate text-[16px] font-semibold text-[#F4F4F4]">
                Extensions Studio
              </h2>
            </div>
            <p className="mt-0.5 truncate font-mono-tabular text-[11px] text-[#666666]">
              Plugins, MCP servers, and Skills · synced directly with agy CLI &amp; .agents/
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#7A7A7A] transition-colors hover:bg-[#1C1C1C] hover:text-[#F4F4F4]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Tabs + Target Bot Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] px-4 sm:px-5">
          <div className="flex">
            <button
              type="button"
              onClick={() => {
                setTab('plugins-mcp');
                setError(null);
                setNotice(null);
              }}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 font-mono-tabular text-[12px] transition-colors ${
                tab === 'plugins-mcp'
                  ? 'border-[#0099FF] text-[#F4F4F4]'
                  : 'border-transparent text-[#7A7A7A] hover:text-[#CCCCCC]'
              }`}
            >
              <Plug className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>
                Plugins &amp; MCP ({plugins.length + (workspace?.mcpServers.length ?? 0)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('skills');
                setError(null);
                setNotice(null);
              }}
              className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 font-mono-tabular text-[12px] transition-colors ${
                tab === 'skills'
                  ? 'border-[#0099FF] text-[#F4F4F4]'
                  : 'border-transparent text-[#7A7A7A] hover:text-[#CCCCCC]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Skills ({workspace?.skills.length ?? 0})</span>
            </button>
          </div>

          {/* Bot scope picker */}
          {bots.length > 0 && (
            <div className="flex items-center gap-2 py-1.5">
              <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.06em] text-[#5C5C5C]">
                Bot:
              </span>
              <select
                value={targetBot?.id ?? ''}
                onChange={(e) => setTargetBotId(e.target.value)}
                className="rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-1 font-mono-tabular text-[11.5px] text-[#E8E8E8] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
              >
                {bots.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.handle} ({b.name})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Search Bar */}
        <div className="flex items-center gap-2.5 border-b border-[rgba(255,255,255,0.08)] bg-[#101010] px-4 py-2 sm:px-5">
          <Search className="h-3.5 w-3.5 text-[#5C5C5C]" strokeWidth={1.5} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === 'plugins-mcp'
                ? 'Search Google Workspace, Notion, Figma, or MCP servers…'
                : 'Search skill library (security-audit, repo-audit, docker-triage…)'
            }
            className="w-full bg-transparent text-[13px] text-[#F4F4F4] placeholder-[#5C5C5C] focus:outline-none"
          />
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {error && (
            <div className="rounded-[6px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#E68A87]">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-[6px] border border-[rgba(95,167,119,0.35)] bg-[rgba(95,167,119,0.1)] px-3 py-2 font-mono-tabular text-[12px] text-[#8AC99E]">
              {notice}
            </div>
          )}

          {tab === 'plugins-mcp' ? (
            <>
              {/* 1. Installed Global agy Plugins */}
              <section>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                    Global agy Plugins ({plugins.length}) — shared across all bots
                  </span>
                  {!agyAvailable && (
                    <span className="font-mono-tabular text-[10.5px] text-[#D4A359]">
                      agy CLI not detected
                    </span>
                  )}
                </div>

                {plugins.length === 0 ? (
                  <p className="rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0C0C0C] px-3 py-2.5 font-mono-tabular text-[12px] text-[#666666]">
                    No global agy plugins installed yet. Install Google Workspace or partner integrations below.
                  </p>
                ) : (
                  <div className="divide-y divide-[rgba(255,255,255,0.06)] rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D]">
                    {plugins.map((plugin) => {
                      const isBusy =
                        busyKey === `toggle:${plugin.name}` ||
                        busyKey === `del-plugin:${plugin.name}`;
                      return (
                        <div
                          key={plugin.name}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  plugin.enabled ? 'bg-[#5FA777]' : 'bg-[#525252]'
                                }`}
                              />
                              <span className="font-mono-tabular text-[12.5px] font-medium text-[#F4F4F4]">
                                {plugin.name}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-[#7A7A7A]">
                                {plugin.skills.length} skills · {plugin.mcpServers.length} MCP
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!agyAvailable || isBusy}
                              onClick={() => void handleTogglePlugin(plugin)}
                              className={`rounded border px-2 py-0.5 font-mono-tabular text-[11px] transition-colors disabled:opacity-40 ${
                                plugin.enabled
                                  ? 'border-[rgba(95,167,119,0.35)] bg-[rgba(95,167,119,0.1)] text-[#8AC99E]'
                                  : 'border-[rgba(255,255,255,0.1)] bg-[#141414] text-[#7A7A7A]'
                              }`}
                            >
                              {plugin.enabled ? 'Enabled' : 'Disabled'}
                            </button>
                            <button
                              type="button"
                              disabled={!agyAvailable || isBusy}
                              onClick={() => void handleUninstallPlugin(plugin.name)}
                              title={`Uninstall ${plugin.name}`}
                              className="rounded p-1 text-[#666666] transition-colors hover:bg-[#1E1E1E] hover:text-[#E68A87] disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 2. Marketplace Catalog (Google Workspace & Partners) */}
              {CATEGORIES.map((category) => {
                const items = filteredCatalog.filter((c) => c.category === category);
                if (items.length === 0) return null;
                return (
                  <section key={category}>
                    <div className="mb-2 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                      {category}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {items.map((item) => {
                        const installed = installedPluginsByName.get(item.name.toLowerCase());
                        const isInstalling = busyKey === `install:${item.name}`;
                        return (
                          <div
                            key={item.target}
                            className="flex items-start justify-between gap-3 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[13px] font-medium text-[#F4F4F4]">
                                  {item.displayName}
                                </span>
                                <span className="font-mono-tabular text-[10.5px] text-[#5C5C5C]">
                                  {item.name}
                                </span>
                              </div>
                              <p className="mt-1 text-[12px] leading-[1.45] text-[#8A8A8A]">
                                {item.description}
                              </p>
                            </div>

                            {installed ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[rgba(95,167,119,0.3)] bg-[rgba(95,167,119,0.1)] px-2 py-1 font-mono-tabular text-[11px] text-[#8AC99E]">
                                <Check className="h-3 w-3" strokeWidth={1.75} />
                                <span>Installed</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={!agyAvailable || busyKey !== null}
                                onClick={() =>
                                  void handleInstallPlugin(item.target, `install:${item.name}`)
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[rgba(255,255,255,0.14)] bg-[#171717] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E8E8E8] transition-colors hover:border-[#0099FF] hover:bg-[#0099FF] hover:text-white disabled:opacity-40"
                              >
                                {isInstalling ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Download className="h-3 w-3" strokeWidth={1.5} />
                                )}
                                <span>{isInstalling ? 'Installing' : 'Install'}</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              {/* 3. Custom Plugin Target */}
              <section className="rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D] p-3.5">
                <div className="mb-2 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#7A7A7A]">
                  Install Custom agy Plugin Target
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customPluginTarget.trim()) return;
                    void handleInstallPlugin(customPluginTarget.trim(), 'custom-plugin').then(
                      () => setCustomPluginTarget('')
                    );
                  }}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={customPluginTarget}
                    onChange={(e) => setCustomPluginTarget(e.target.value)}
                    placeholder="plugin@antigravity-plugins-official or /path/to/plugin"
                    className="flex-1 rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!agyAvailable || busyKey !== null || !customPluginTarget.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
                  >
                    {busyKey === 'custom-plugin' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Install</span>
                  </button>
                </form>
              </section>

              {/* 4. Per-Bot Custom MCP Servers (.agents/mcp_config.json) */}
              {targetBot && (
                <section className="space-y-3 border-t border-[rgba(255,255,255,0.08)] pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                      Workspace MCP Servers for {targetBot.handle} (.agents/mcp_config.json)
                    </span>
                  </div>

                  {workspace && workspace.mcpServers.length > 0 && (
                    <div className="divide-y divide-[rgba(255,255,255,0.06)] rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D]">
                      {workspace.mcpServers.map((srv) => (
                        <div
                          key={srv.name}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => loadMcpIntoForm(srv)}
                            className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  srv.disabled ? 'bg-[#525252]' : 'bg-[#5FA777]'
                                }`}
                              />
                              <span className="font-mono-tabular text-[12.5px] font-medium text-[#F4F4F4]">
                                {srv.name}
                              </span>
                              <span className="rounded border border-[rgba(255,255,255,0.08)] bg-[#161616] px-1.5 py-0.2 font-mono-tabular text-[10px] text-[#7A7A7A]">
                                {srv.transport}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate font-mono-tabular text-[11px] text-[#7A7A7A]">
                              {srv.transport === 'http'
                                ? srv.url
                                : `${srv.command ?? ''} ${(srv.args ?? []).join(' ')}`.trim()}
                            </p>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleToggleMcp(srv)}
                              className={`rounded border px-2 py-0.5 font-mono-tabular text-[10.5px] transition-colors ${
                                srv.disabled
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#141414] text-[#666666]'
                                  : 'border-[rgba(95,167,119,0.35)] bg-[rgba(95,167,119,0.1)] text-[#7CC092]'
                              }`}
                            >
                              {srv.disabled ? 'Off' : 'On'}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleDeleteMcp(srv.name)}
                              title="Remove MCP server"
                              className="rounded p-1 text-[#666666] transition-colors hover:bg-[#1E1E1E] hover:text-[#E68A87]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {MCP_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.name}
                        type="button"
                        onClick={() => loadMcpIntoForm(tpl)}
                        className="inline-flex items-center gap-1 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2.5 py-1 font-mono-tabular text-[11.5px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.22)] hover:text-[#F4F4F4]"
                      >
                        <Plus className="h-3 w-3" strokeWidth={1.5} />
                        <span>{tpl.name}</span>
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={handleSaveMcp}
                    className="space-y-2.5 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#8A8A8A]">
                        Add Custom MCP to {targetBot.handle}
                      </span>
                      <div className="flex gap-1">
                        {(['stdio', 'http'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setMcpTransport(t)}
                            className={`rounded px-2 py-0.5 font-mono-tabular text-[11px] ${
                              mcpTransport === t
                                ? 'bg-[#222222] text-[#F4F4F4]'
                                : 'text-[#666666] hover:text-[#BDBDBD]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={mcpName}
                        onChange={(e) => setMcpName(e.target.value)}
                        placeholder="Server name (e.g. github)"
                        className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                      />
                      {mcpTransport === 'stdio' ? (
                        <input
                          type="text"
                          value={mcpCommand}
                          onChange={(e) => setMcpCommand(e.target.value)}
                          placeholder="Command (npx, uvx, node)"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                        />
                      ) : (
                        <input
                          type="url"
                          value={mcpUrl}
                          onChange={(e) => setMcpUrl(e.target.value)}
                          placeholder="https://api.example.com/mcp/"
                          className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                        />
                      )}
                    </div>

                    {mcpTransport === 'stdio' && (
                      <input
                        type="text"
                        value={mcpArgsText}
                        onChange={(e) => setMcpArgsText(e.target.value)}
                        placeholder="Args (e.g. -y @modelcontextprotocol/server-github)"
                        className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                      />
                    )}

                    <textarea
                      rows={2}
                      value={mcpEnvText}
                      onChange={(e) => setMcpEnvText(e.target.value)}
                      placeholder="Optional env vars (KEY=VALUE per line)"
                      className="w-full resize-none rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                    />

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busyKey !== null || !mcpName.trim()}
                        className="rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
                      >
                        Save MCP to {targetBot.handle}
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </>
          ) : (
            /* SKILLS TAB */
            targetBot && (
              <>
                {/* Installed Skills on Target Bot */}
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                      Installed on {targetBot.handle} (.agents/skills/)
                    </span>
                    <span className="font-mono-tabular text-[10.5px] text-[#525252]">
                      Tip: You can also ask @chief to install skills
                    </span>
                  </div>

                  {!workspace || workspace.skills.length === 0 ? (
                    <p className="rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0C0C0C] px-3 py-2.5 font-mono-tabular text-[12px] text-[#666666]">
                      No local skills on {targetBot.handle} yet. Install one from the library or URL below.
                    </p>
                  ) : (
                    <div className="divide-y divide-[rgba(255,255,255,0.06)] rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D]">
                      {workspace.skills.map((skill) => (
                        <div
                          key={skill.slug}
                          className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSkillSlug(skill.slug);
                              setSkillName(skill.name);
                              setSkillDesc(skill.description);
                              setSkillContent(skill.content);
                            }}
                            className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                          >
                            <div className="font-mono-tabular text-[12.5px] font-medium text-[#F4F4F4]">
                              {skill.name}
                            </div>
                            {skill.description && (
                              <p className="mt-0.5 truncate text-[12px] text-[#8A8A8A]">
                                {skill.description}
                              </p>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleDeleteSkill(skill.slug)}
                            title="Delete skill"
                            className="shrink-0 rounded p-1 text-[#666666] transition-colors hover:bg-[#1E1E1E] hover:text-[#E68A87]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 1-Click Curated Skill Library */}
                <section>
                  <div className="mb-2 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                    Skill Library (1-Click Install to {targetBot.handle})
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredSkillTemplates.map((tpl) => {
                      const installed = installedSkillSlugs.has(tpl.slug.toLowerCase());
                      const isInstalling = busyKey === `tpl-skill:${tpl.slug}`;
                      return (
                        <div
                          key={tpl.slug}
                          className="flex items-start justify-between gap-3 rounded-[6px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-mono-tabular text-[12.5px] font-medium text-[#F4F4F4]">
                              {tpl.name}
                            </div>
                            <p className="mt-1 text-[12px] leading-[1.45] text-[#8A8A8A]">
                              {tpl.description}
                            </p>
                          </div>

                          {installed ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[rgba(95,167,119,0.3)] bg-[rgba(95,167,119,0.1)] px-2 py-1 font-mono-tabular text-[11px] text-[#8AC99E]">
                              <Check className="h-3 w-3" strokeWidth={1.75} />
                              <span>Installed</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleQuickInstallSkill(tpl)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[rgba(255,255,255,0.14)] bg-[#171717] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E8E8E8] transition-colors hover:border-[#0099FF] hover:bg-[#0099FF] hover:text-white disabled:opacity-40"
                            >
                              {isInstalling ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" strokeWidth={1.5} />
                              )}
                              <span>Install</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Install Skill from URL / GitHub */}
                <section className="rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D] p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#7A7A7A]">
                    <Globe className="h-3 w-3" strokeWidth={1.5} />
                    <span>Import SKILL.md from URL or GitHub</span>
                  </div>
                  <form onSubmit={handleImportSkillUrl} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={skillUrl}
                      onChange={(e) => setSkillUrl(e.target.value)}
                      placeholder="https://github.com/org/repo/blob/main/skills/my-skill/SKILL.md"
                      className="flex-1 rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busyKey !== null || !skillUrl.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
                    >
                      {busyKey === 'import-skill-url' && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      <span>Import</span>
                    </button>
                  </form>
                </section>

                {/* Author Custom SKILL.md */}
                <form
                  onSubmit={handleSaveCustomSkill}
                  className="space-y-3 rounded-[8px] border border-[rgba(255,255,255,0.08)] bg-[#0E0E0E] p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-[11px] uppercase tracking-[0.06em] text-[#8A8A8A]">
                      {skillSlug ? `Edit Skill: ${skillSlug}` : `Author Custom Skill for ${targetBot.handle}`}
                    </span>
                    {skillSlug && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkillSlug(undefined);
                          setSkillName('');
                          setSkillDesc('');
                          setSkillContent('');
                        }}
                        className="font-mono-tabular text-[11px] text-[#666666] hover:text-[#CCCCCC]"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                      placeholder="Skill slug (e.g. sql-optimizer)"
                      className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 font-mono-tabular text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={skillDesc}
                      onChange={(e) => setSkillDesc(e.target.value)}
                      placeholder="Description (when should agy activate this?)"
                      className="w-full rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-1.5 text-[12px] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                    />
                  </div>

                  <textarea
                    rows={4}
                    value={skillContent}
                    onChange={(e) => setSkillContent(e.target.value)}
                    placeholder="# Skill Instructions (Markdown)&#10;Write step-by-step protocols for this bot…"
                    className="w-full resize-none rounded-[6px] border border-[rgba(255,255,255,0.1)] bg-[#0A0A0A] px-3 py-2 font-mono-tabular text-[12px] leading-[1.55] text-[#F4F4F4] placeholder-[#4E4E4E] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busyKey !== null || !skillName.trim() || !skillContent.trim()}
                      className="rounded-[6px] bg-[#0099FF] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#19A3FF] disabled:opacity-40"
                    >
                      Save SKILL.md
                    </button>
                  </div>
                </form>
              </>
            )
          )}
        </div>
      </motion.div>
    </div>
  );
}
