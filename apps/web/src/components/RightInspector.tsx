import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  BookOpen,
  Download,
  FileText,
  Pin,
  Plug,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import type {
  ActiveRunInfo,
  AgyModelOption,
  AgyPlugin,
  Bot,
  BotWorkspaceMeta,
  MemoryContextPreview,
  PermissionMode,
  Room,
  UpdateBotInput,
  UsageResponse,
} from '@takt/shared';
import { api } from '../lib/api';
import { formatTokens, shortenPath } from '../lib/format';
import { BotAvatar } from './BotAvatar';

interface RightInspectorProps {
  bot: Bot | null;
  room: Room | null;
  workspaceMeta: BotWorkspaceMeta | null;
  globalPlugins: AgyPlugin[];
  models: AgyModelOption[];
  usage: UsageResponse | null;
  activeRuns: ActiveRunInfo[];
  memoryRefreshTick?: number;
  onCloseMobile: () => void;
  onEditBot: (bot: Bot) => void;
  onOpenExtensions: (tab: 'plugins-mcp' | 'skills') => void;
  onOpenKnowledge: (opts?: { entryId?: string; createNew?: boolean }) => void;
  onOpenUsage: () => void;
  onOpenFile: (botId: string, fileRef: string, label?: string) => void;
  onQuickUpdateBot: (botId: string, patch: UpdateBotInput) => Promise<void>;
  onResetSession: (roomId: string, botId: string) => Promise<void>;
  onCancelRun: (runId: string) => void;
}

const PERMISSION_OPTIONS: Array<{ value: PermissionMode; label: string }> = [
  { value: 'read-only', label: 'read-only (--mode plan)' },
  { value: 'workspace', label: 'workspace (accept-edits)' },
  { value: 'sandbox', label: 'sandbox (--sandbox)' },
  { value: 'full', label: 'full (skip-permissions)' },
];

function InspectorBody({
  bot,
  room,
  workspaceMeta,
  globalPlugins,
  models,
  usage,
  activeRuns,
  memoryRefreshTick = 0,
  onCloseMobile,
  onEditBot,
  onOpenExtensions,
  onOpenKnowledge,
  onOpenUsage,
  onOpenFile,
  onQuickUpdateBot,
  onResetSession,
  onCancelRun,
}: RightInspectorProps) {
  const [resetting, setResetting] = useState(false);
  const [memoryCtx, setMemoryCtx] = useState<MemoryContextPreview | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getMemoryContext(room?.id ?? null, bot?.id ?? null)
      .then((res) => {
        if (active) setMemoryCtx(res.context);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [room?.id, bot?.id, memoryRefreshTick]);

  const groupedModels = useMemo(() => {
    const groups = new Map<string, AgyModelOption[]>();
    for (const m of models) {
      const list = groups.get(m.group) ?? [];
      list.push(m);
      groups.set(m.group, list);
    }
    return Array.from(groups.entries());
  }, [models]);

  const botUsage = useMemo(
    () => (bot && usage ? usage.byBot.find((b) => b.botId === bot.id) ?? null : null),
    [bot, usage]
  );

  const botSession =
    room && bot ? room.sessions?.find((s) => s.botId === bot.id) ?? null : null;

  const activeRun = bot
    ? activeRuns.find((r) => r.botId === bot.id && (!room || r.roomId === room.id)) ??
      activeRuns.find((r) => r.botId === bot.id) ??
      null
    : null;

  const handleReset = async () => {
    if (!room || !bot || resetting) return;
    setResetting(true);
    try {
      await onResetSession(room.id, bot.id);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#111111]">
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[rgba(255,255,255,0.08)] px-4">
        <span className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-[#7A7A7A]">
          Inspector
        </span>
        <div className="flex items-center gap-1.5">
          {bot && (
            <button
              type="button"
              onClick={() => onEditBot(bot)}
              className="inline-flex items-center gap-1.5 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-1 font-mono-tabular text-[11px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#F4F4F4]"
            >
              <SlidersHorizontal className="h-3 w-3" strokeWidth={1.5} />
              <span>Edit Bot</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close inspector"
            className="rounded p-1 text-[#7A7A7A] transition-colors hover:bg-[#1C1C1C] hover:text-[#F4F4F4] lg:hidden"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {!bot ? (
        <div className="p-4 text-[13px] text-[#5C5C5C]">Select a bot to inspect its runtime.</div>
      ) : (
        <div className="flex flex-1 flex-col divide-y divide-[rgba(255,255,255,0.08)] pb-safe">
          {/* Active Bot Section */}
          <section className="p-4">
            <div className="mb-2 flex items-center gap-2.5">
              <BotAvatar
                id={bot.id}
                name={bot.name}
                color={bot.color}
                isChief={bot.id === 'bot_chief'}
                size={26}
              />
              <span className="font-mono-tabular text-[13.5px] font-medium text-[#F4F4F4]">
                {bot.handle}
              </span>
              <span className="text-[12px] text-[#666666]">· {bot.name}</span>
            </div>
            {bot.tagline && (
              <p className="mb-4 text-[12.5px] leading-[1.5] text-[#8E8E8E]">{bot.tagline}</p>
            )}

            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-mono-tabular text-[10.5px] uppercase tracking-[0.06em] text-[#5C5C5C]">
                    Model ({models.length} available)
                  </label>
                </div>
                <select
                  value={bot.model ?? ''}
                  onChange={(e) =>
                    void onQuickUpdateBot(bot.id, { model: e.target.value || null })
                  }
                  className="w-full rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#E8E8E8] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                >
                  <option value="">Default (CLI setting)</option>
                  {groupedModels.map(([group, opts]) => (
                    <optgroup key={group} label={group}>
                      {opts.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {bot.model && !models.some((m) => m.id === bot.model) && (
                    <option value={bot.model}>{bot.model}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-mono-tabular text-[10.5px] uppercase tracking-[0.06em] text-[#5C5C5C]">
                  Permission Policy
                </label>
                <select
                  value={bot.permissionMode}
                  onChange={(e) =>
                    void onQuickUpdateBot(bot.id, {
                      permissionMode: e.target.value as PermissionMode,
                    })
                  }
                  className="w-full rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2.5 py-1.5 font-mono-tabular text-[12px] text-[#E8E8E8] focus:border-[rgba(255,255,255,0.24)] focus:outline-none"
                >
                  {PERMISSION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-[54px_1fr] items-baseline gap-2 pt-1 font-mono-tabular text-[11.5px]">
                <span className="text-[#5C5C5C]">CWD</span>
                <span className="truncate text-[#BDBDBD]" title={bot.cwd}>
                  {shortenPath(bot.cwd)}
                </span>
                {bot.agentName && (
                  <>
                    <span className="text-[#5C5C5C]">Agent</span>
                    <span className="truncate text-[#BDBDBD]">{bot.agentName}</span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Skills & MCP */}
          <section className="p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                Extensions (Skills &amp; MCP)
              </span>
              <button
                type="button"
                onClick={() => onOpenExtensions('skills')}
                className="inline-flex items-center gap-1 rounded border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#F4F4F4]"
              >
                <Plug className="h-2.5 w-2.5" strokeWidth={1.5} />
                <span>Manage</span>
              </button>
            </div>

            {(workspaceMeta &&
              (workspaceMeta.skills.length > 0 || workspaceMeta.mcpServers.length > 0)) ||
            globalPlugins.some((p) => p.enabled) ? (
              <div className="space-y-1.5 font-mono-tabular text-[12px]">
                {workspaceMeta?.skills.map((skill) => (
                  <button
                    key={`skill-${skill.slug}`}
                    type="button"
                    onClick={() => onOpenExtensions('skills')}
                    className="flex w-full items-center justify-between rounded-[5px] border border-[rgba(255,255,255,0.06)] bg-[#0D0D0D] px-2.5 py-1.5 text-left transition-colors hover:border-[rgba(255,255,255,0.16)]"
                  >
                    <span className="truncate text-[#D4D4D4]">{skill.name}</span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#666666]">skill</span>
                  </button>
                ))}
                {workspaceMeta?.mcpServers.map((mcp) => (
                  <button
                    key={`mcp-${mcp.name}`}
                    type="button"
                    onClick={() => onOpenExtensions('plugins-mcp')}
                    className="flex w-full items-center justify-between rounded-[5px] border border-[rgba(255,255,255,0.06)] bg-[#0D0D0D] px-2.5 py-1.5 text-left transition-colors hover:border-[rgba(255,255,255,0.16)]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          mcp.disabled ? 'bg-[#525252]' : 'bg-[#5FA777]'
                        }`}
                      />
                      <span className="truncate text-[#D4D4D4]">{mcp.name}</span>
                    </span>
                    <span className="ml-2 shrink-0 text-[10px] text-[#666666]">mcp</span>
                  </button>
                ))}
                {globalPlugins
                  .filter((p) => p.enabled)
                  .map((plugin) => (
                    <button
                      key={`plugin-${plugin.name}`}
                      type="button"
                      onClick={() => onOpenExtensions('plugins-mcp')}
                      className="flex w-full items-center justify-between rounded-[5px] border border-[rgba(0,153,255,0.18)] bg-[rgba(0,153,255,0.05)] px-2.5 py-1.5 text-left transition-colors hover:border-[rgba(0,153,255,0.35)]"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0099FF]" />
                        <span className="truncate text-[#E6E6E6]">{plugin.name}</span>
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] text-[#7CC8FF]">plugin/mcp</span>
                    </button>
                  ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenExtensions('skills')}
                className="w-full rounded-[6px] border border-dashed border-[rgba(255,255,255,0.12)] bg-[#0C0C0C] px-3 py-2.5 text-left font-mono-tabular text-[11.5px] text-[#7A7A7A] transition-colors hover:border-[rgba(255,255,255,0.22)] hover:text-[#CCCCCC]"
              >
                + Add Skill or Plugin/MCP
              </button>
            )}
          </section>

          {/* Workspace Files (Click to preview in Document Viewer) */}
          {workspaceMeta && workspaceMeta.workspaceFiles.filter((f) => !f.endsWith('/')).length > 0 && (
            <section className="p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                  Workspace Files
                </span>
                <span className="font-mono-tabular text-[10px] text-[#555555]">
                  {workspaceMeta.workspaceFiles.filter((f) => !f.endsWith('/')).length}
                </span>
              </div>
              <div className="space-y-1 font-mono-tabular text-[11.5px]">
                {workspaceMeta.workspaceFiles
                  .filter((f) => !f.endsWith('/'))
                  .slice(0, 12)
                  .map((fileName) => (
                    <button
                      key={fileName}
                      type="button"
                      onClick={() => onOpenFile(bot.id, `workspace/${fileName}`, fileName)}
                      title={`Open ${fileName}`}
                      className="flex w-full items-center gap-2 rounded-[5px] border border-[rgba(255,255,255,0.06)] bg-[#0D0D0D] px-2.5 py-1.5 text-left text-[#D4D4D4] transition-colors hover:border-[rgba(66,133,244,0.4)] hover:bg-[#141A24] hover:text-white"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#7CC8FF]" strokeWidth={1.6} />
                      <span className="truncate">{fileName}</span>
                    </button>
                  ))}
              </div>
            </section>
          )}

          {/* Memory & Pinned Context */}
          <section className="p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                Memory &amp; Context
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenKnowledge({ createNew: true })}
                  title="Create new memory note"
                  className="inline-flex items-center gap-1 rounded border border-[rgba(255,255,255,0.1)] bg-[#161616] px-1.5 py-0.5 font-mono-tabular text-[10.5px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#F4F4F4]"
                >
                  <Plus className="h-2.5 w-2.5" strokeWidth={1.8} />
                  <span>Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenKnowledge()}
                  className="inline-flex items-center gap-1 rounded border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#F4F4F4]"
                >
                  <BookOpen className="h-2.5 w-2.5 text-[#7CC8FF]" strokeWidth={1.6} />
                  <span>Browse</span>
                </button>
              </div>
            </div>

            <div className="rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0C0C0C] p-2.5 font-mono-tabular text-[11px]">
              <div className="flex items-center justify-between text-[#8E8E8E]">
                <span>Pinned prompt budget</span>
                <span className="text-[#D4D4D4]">
                  {memoryCtx ? `${memoryCtx.usedChars} / ${memoryCtx.budgetChars} ch` : '—'}
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#1C1C1C]">
                <div
                  className="h-full rounded-full bg-[#0099FF] transition-all"
                  style={{
                    width: `${
                      memoryCtx && memoryCtx.budgetChars > 0
                        ? Math.min(100, Math.round((memoryCtx.usedChars / memoryCtx.budgetChars) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>

              {memoryCtx && memoryCtx.pinnedEntries.length > 0 ? (
                <div className="mt-2.5 space-y-1">
                  {memoryCtx.pinnedEntries.slice(0, 5).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onOpenKnowledge({ entryId: entry.id })}
                      className="flex w-full items-center justify-between gap-2 rounded bg-[#141414] px-2 py-1 text-left text-[11px] text-[#E0E0E0] transition-colors hover:bg-[#1E1E1E]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                        <Pin className="h-2.5 w-2.5 shrink-0 fill-current text-[#7CC8FF]" />
                        <span className="truncate">{entry.title}</span>
                      </span>
                      <span className="shrink-0 text-[9.5px] uppercase text-[#7A7A7A]">
                        {entry.scope}
                      </span>
                    </button>
                  ))}
                  {memoryCtx.pinnedEntries.length > 5 && (
                    <div className="pt-0.5 text-[10px] text-[#6E6E6E]">
                      +{memoryCtx.pinnedEntries.length - 5} more pinned
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 text-[11px] text-[#666666]">
                  No pinned context in this room/bot yet.
                </div>
              )}

              {memoryCtx && memoryCtx.unpinnedCount > 0 && (
                <div className="mt-2 border-t border-[rgba(255,255,255,0.06)] pt-1.5 text-[10.5px] text-[#7E7E7E]">
                  {memoryCtx.unpinnedCount} searchable doc{memoryCtx.unpinnedCount === 1 ? '' : 's'} indexed
                </div>
              )}
            </div>
          </section>

          {/* Usage Telemetry */}
          <section className="p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
                Usage &amp; Quota
              </span>
              <button
                type="button"
                onClick={onOpenUsage}
                className="inline-flex items-center gap-1 rounded border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#CCCCCC] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#F4F4F4]"
              >
                <Activity className="h-2.5 w-2.5 text-[#4285F4]" strokeWidth={1.6} />
                <span>Details</span>
              </button>
            </div>
            <div className="rounded-[6px] border border-[rgba(255,255,255,0.06)] bg-[#0C0C0C] px-3 py-2 font-mono-tabular text-[11.5px]">
              <div className="flex items-center justify-between">
                <span className="text-[#7A7A7A]">{bot.handle} tokens</span>
                <span className="text-[#F4F4F4]">
                  {formatTokens(botUsage?.totalTokens ?? 0)} ({botUsage?.runs ?? 0} runs)
                </span>
              </div>
              {usage?.quotas[0] && (
                <div className="mt-1.5 flex items-center justify-between border-t border-[rgba(255,255,255,0.06)] pt-1.5 text-[11px]">
                  <span className="text-[#7A7A7A]">Gemini weekly</span>
                  <span className="text-[#8AC99E]">{usage.quotas[0].remainingPercent}% left</span>
                </div>
              )}
            </div>
          </section>

          {/* Session Controls */}
          <section className="p-4">
            <div className="mb-2.5 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
              Session
            </div>
            <div className="mb-3 rounded-[5px] border border-[rgba(255,255,255,0.06)] bg-[#0C0C0C] px-2.5 py-2 font-mono-tabular text-[11.5px] text-[#9A9A9A]">
              ID:{' '}
              <span className="text-[#E0E0E0]">
                {botSession?.agyConversationId
                  ? `${botSession.agyConversationId.slice(0, 14)}…`
                  : 'new on next prompt'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleReset}
                disabled={!room || resetting}
                className="inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-[#D4D4D4] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#FFFFFF] disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                <span>Reset</span>
              </button>
              {room && (
                <a
                  href={api.exportRoomUrl(room.id)}
                  download
                  className="inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[rgba(255,255,255,0.1)] bg-[#161616] px-2.5 py-1.5 font-mono-tabular text-[11.5px] text-[#D4D4D4] transition-colors hover:border-[rgba(255,255,255,0.2)] hover:text-[#FFFFFF]"
                >
                  <Download className="h-3 w-3" strokeWidth={1.5} />
                  <span>Export MD</span>
                </a>
              )}
            </div>
          </section>

          {/* Process Telemetry */}
          <section className="p-4">
            <div className="mb-2.5 font-mono-tabular text-[10.5px] uppercase tracking-[0.08em] text-[#5C5C5C]">
              Process
            </div>
            <div className="flex items-center justify-between rounded-[5px] border border-[rgba(255,255,255,0.08)] bg-[#0D0D0D] px-3 py-2 font-mono-tabular text-[12px]">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    activeRun ? 'bg-[#0099FF] animate-takt-pulse' : 'bg-[#4A4A4A]'
                  }`}
                />
                <span className={activeRun ? 'text-[#F4F4F4]' : 'text-[#8E8E8E]'}>
                  {activeRun ? `Running${activeRun.pid ? ` · ${activeRun.pid}` : ''}` : 'Idle'}
                </span>
              </div>

              {activeRun && (
                <button
                  type="button"
                  onClick={() => onCancelRun(activeRun.runId)}
                  className="inline-flex items-center gap-1 rounded border border-[rgba(217,83,79,0.4)] bg-[rgba(217,83,79,0.12)] px-2 py-0.5 text-[11px] text-[#F0A09E] transition-colors hover:bg-[rgba(217,83,79,0.22)]"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  <span>Kill</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function RightInspector(props: RightInspectorProps) {
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  if (isDesktop) {
    return (
      <motion.aside
        initial={{ width: 0, opacity: 0 }}
        animate={{ width: 300, opacity: 1 }}
        exit={{ width: 0, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
        className="h-full shrink-0 overflow-hidden border-l border-[rgba(255,255,255,0.08)]"
      >
        <div className="h-full w-[300px]">
          <InspectorBody {...props} />
        </div>
      </motion.aside>
    );
  }

  // Mobile / Tablet Slide-Over Sheet
  return (
    <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={props.onCloseMobile}
        className="fixed inset-0 bg-black/65"
      />
      <motion.aside
        initial={{ x: 320 }}
        animate={{ x: 0 }}
        exit={{ x: 320 }}
        transition={{ type: 'spring', stiffness: 450, damping: 36 }}
        className="relative z-10 h-full w-[312px] max-w-[88vw] border-l border-[rgba(255,255,255,0.12)] shadow-2xl"
      >
        <InspectorBody {...props} />
      </motion.aside>
    </div>
  );
}
