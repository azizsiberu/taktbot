import {
  Activity,
  ArrowUpCircle,
  BookOpen,
  Check,
  Clock,
  KeyRound,
  LayoutGrid,
  ListFilter,
  LogOut,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { motion } from 'motion/react';
import type {
  ActiveRunInfo,
  AppBranding,
  AppUpdateStatus,
  AuthUser,
  Bot,
  HealthResponse,
  Room,
  UsageResponse,
} from '@takt/shared';
import { BotAvatar } from './BotAvatar';
import { TaktLogo } from './TaktLogo';

function latestRunStartedAt(roomId: string | null, runs: ActiveRunInfo[]): string | null {
  if (!roomId) return null;
  let latest: string | null = null;
  for (const run of runs) {
    if (run.roomId !== roomId) continue;
    if (!latest || run.startedAt > latest) latest = run.startedAt;
  }
  return latest;
}

function maxIso(a: string | null | undefined, b: string | null | undefined): string | null {
  if (a && b) return a >= b ? a : b;
  return a || b || null;
}

function visibleUnread(room: Room | null | undefined, activeRoomId: string | null): number {
  if (!room || room.id === activeRoomId) return 0;
  return room.unreadCount ?? 0;
}

function formatUnread(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function stripMarkdownPreview(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1.5 font-mono-tabular text-[10px] font-semibold leading-none text-white">
      {formatUnread(count)}
    </span>
  );
}

type RailFilterMode = 'all' | 'unreads' | 'attention';

const FILTER_OPTIONS: { id: RailFilterMode; label: string }[] = [
  { id: 'all', label: 'All bots' },
  { id: 'unreads', label: 'Unreads' },
  { id: 'attention', label: 'Needs attention' },
];

interface LeftRailProps {
  bots: Bot[];
  rooms: Room[];
  activeRoomId: string | null;
  activeRuns: ActiveRunInfo[];
  pendingSecretRoomIds?: Set<string>;
  health: HealthResponse | null;
  usage: UsageResponse | null;
  currentUser: AuthUser | null;
  installedPluginsCount: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectRoom: (roomId: string) => void;
  onOpenBotDm: (bot: Bot) => void;
  onOpenNewBot: () => void;
  onOpenNewRoom: () => void;
  onOpenExtensions: () => void;
  onOpenKnowledge: () => void;
  onOpenSecrets: () => void;
  onOpenRoutines: () => void;
  failedRoutineCount?: number;
  onOpenUsage: () => void;
  onOpenConnection: () => void;
  onOpenSettings: () => void;
  branding: AppBranding;
  onOpenBranding: () => void;
  onLogout?: () => void;
  onOpenCommandPalette: () => void;
  updateStatus?: AppUpdateStatus | null;
  onOpenUpdateModal?: () => void;
}

function RailInner({
  bots,
  rooms,
  activeRoomId,
  activeRuns,
  pendingSecretRoomIds,
  health,
  usage,
  currentUser,
  installedPluginsCount,
  onToggleCollapse,
  onCloseMobile,
  onSelectRoom,
  onOpenBotDm,
  onOpenNewBot,
  onOpenNewRoom,
  onOpenExtensions,
  onOpenKnowledge,
  onOpenSecrets,
  onOpenRoutines,
  failedRoutineCount = 0,
  onOpenUsage,
  onOpenSettings,
  branding,
  onOpenBranding,
  onLogout,
  onOpenCommandPalette,
  updateStatus,
  onOpenUpdateModal,
}: Omit<LeftRailProps, 'mobileOpen'>) {
  const [filterMode, setFilterMode] = useState<RailFilterMode>('all');
  const [filterOpen, setFilterOpen] = useState(false);

  const botsById = new Map(bots.map((b) => [b.id, b]));
  const runningRoomIds = new Set(activeRuns.map((r) => r.roomId));
  const runningBotIds = new Set(activeRuns.map((r) => r.botId));

  const chiefBot = bots.find((b) => b.id === 'bot_chief') ?? bots[0] ?? null;
  const hqRoom = rooms.find((r) => r.id === 'room_hq') ?? null;
  const hqThreads = rooms.filter((r) => r.id === 'room_hq' || r.parentRoomId === 'room_hq');

  const groupRooms = rooms.filter(
    (r) => r.type === 'group' && r.id !== 'room_hq' && !r.parentRoomId
  );
  const otherBots = bots.filter((b) => b.id !== chiefBot?.id);
  const hqUnread = hqThreads.reduce((sum, r) => sum + visibleUnread(r, activeRoomId), 0);
  const hqNeedsSecret = hqThreads.some((r) => pendingSecretRoomIds?.has(r.id));

  const pickLatestThread = (list: Room[]): Room | null => {
    if (list.length === 0) return null;
    return [...list].sort((a, b) => {
      const aAct = maxIso(a.lastMessageAt, latestRunStartedAt(a.id, activeRuns)) ?? a.createdAt;
      const bAct = maxIso(b.lastMessageAt, latestRunStartedAt(b.id, activeRuns)) ?? b.createdAt;
      return bAct.localeCompare(aAct);
    })[0];
  };

  const latestHqThread = pickLatestThread(hqThreads) ?? hqRoom;
  const hqRunning =
    (chiefBot ? runningBotIds.has(chiefBot.id) : false) ||
    hqThreads.some((r) => runningRoomIds.has(r.id));
  const hqPreview = hqRunning
    ? 'Running verification…'
    : stripMarkdownPreview(
        latestHqThread?.lastMessagePreview || chiefBot?.tagline || 'Chief orchestrator'
      );
  const hqRelTime = formatRelativeTime(latestHqThread?.lastMessageAt);

  const directBotItems = otherBots
    .map((bot) => {
      const dmThreads = rooms.filter((r) => r.type === 'direct' && r.defaultBotId === bot.id);
      const room = pickLatestThread(dmThreads);
      const totalUnread = dmThreads.reduce((sum, r) => sum + visibleUnread(r, activeRoomId), 0);
      const anyRunning = dmThreads.some((r) => runningRoomIds.has(r.id));
      const sortRun = dmThreads.reduce<string | null>(
        (acc, r) => maxIso(acc, latestRunStartedAt(r.id, activeRuns)),
        null
      );
      const sortMessage = dmThreads.reduce<string | null>(
        (acc, r) => maxIso(acc, r.lastMessageAt),
        null
      );
      return {
        bot,
        room,
        threads: dmThreads,
        totalUnread,
        anyRunning,
        needsSecret: dmThreads.some((r) => pendingSecretRoomIds?.has(r.id)),
        lastActivityAt: maxIso(sortMessage, sortRun),
        createdAt: room?.createdAt ?? bot.createdAt,
      };
    })
    .sort((a, b) => {
      if (a.needsSecret !== b.needsSecret) return a.needsSecret ? -1 : 1;
      if (a.lastActivityAt && !b.lastActivityAt) return -1;
      if (!a.lastActivityAt && b.lastActivityAt) return 1;
      if (a.lastActivityAt && b.lastActivityAt && a.lastActivityAt !== b.lastActivityAt) {
        return b.lastActivityAt.localeCompare(a.lastActivityAt);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const groupRoomItems = groupRooms
    .map((rootRoom) => {
      const groupThreads = rooms.filter(
        (r) => r.id === rootRoom.id || r.parentRoomId === rootRoom.id
      );
      const room = pickLatestThread(groupThreads) ?? rootRoom;
      const totalUnread = groupThreads.reduce((sum, r) => sum + visibleUnread(r, activeRoomId), 0);
      const anyRunning = groupThreads.some((r) => runningRoomIds.has(r.id));
      const sortRun = groupThreads.reduce<string | null>(
        (acc, r) => maxIso(acc, latestRunStartedAt(r.id, activeRuns)),
        null
      );
      const sortMessage = groupThreads.reduce<string | null>(
        (acc, r) => maxIso(acc, r.lastMessageAt),
        null
      );
      return {
        room,
        rootRoom,
        threads: groupThreads,
        totalUnread,
        anyRunning,
        needsSecret: groupThreads.some((r) => pendingSecretRoomIds?.has(r.id)),
        lastActivityAt: maxIso(sortMessage, sortRun),
        createdAt: rootRoom.createdAt,
      };
    })
    .sort((a, b) => {
      if (a.needsSecret !== b.needsSecret) return a.needsSecret ? -1 : 1;
      if (a.lastActivityAt && !b.lastActivityAt) return -1;
      if (!a.lastActivityAt && b.lastActivityAt) return 1;
      if (a.lastActivityAt && b.lastActivityAt && a.lastActivityAt !== b.lastActivityAt) {
        return b.lastActivityAt.localeCompare(a.lastActivityAt);
      }
      return a.createdAt.localeCompare(b.createdAt);
    });

  const showHero =
    filterMode === 'all' ||
    (filterMode === 'unreads' && hqUnread > 0) ||
    (filterMode === 'attention' && (hqNeedsSecret || hqRunning || hqUnread > 0));

  const filteredDirectBotItems = directBotItems.filter((item) => {
    if (filterMode === 'all') return true;
    const isRunning = item.anyRunning || runningBotIds.has(item.bot.id);
    if (filterMode === 'unreads') return item.totalUnread > 0;
    return item.needsSecret || isRunning || item.totalUnread > 0;
  });

  const filteredGroupRoomItems = groupRoomItems.filter((item) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'unreads') return item.totalUnread > 0;
    return item.needsSecret || item.anyRunning || item.totalUnread > 0;
  });

  const isHeroActive =
    hqThreads.some((r) => r.id === activeRoomId) ||
    (chiefBot &&
      rooms.some(
        (r) => r.id === activeRoomId && r.type === 'direct' && r.defaultBotId === chiefBot.id
      ));

  const handleOpenHero = () => {
    if (hqRoom) {
      onSelectRoom(hqRoom.id);
    } else if (chiefBot) {
      onOpenBotDm(chiefBot);
    }
    onCloseMobile?.();
  };

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-panel)] select-none">
      {/* Compact Header (L04 / L05 / D02): Brand + Search, Filter, New Bot */}
      <div className="relative z-20 flex shrink-0 items-center justify-between gap-2 px-3 pt-3.5 pb-2.5">
        <div className="flex min-w-0 flex-col items-start">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenBranding();
            }}
            title="Workspace Branding (customize name & icon)"
            aria-label="Customize workspace branding"
            className="flex min-w-0 items-center rounded-[10px] px-1.5 py-1 transition-colors hover:bg-[var(--bg-hover)]"
          >
            <TaktLogo
              size={26}
              appName={branding.appName}
              faviconUrl={branding.faviconUrl}
            />
          </button>
          {updateStatus?.hasUpdate && onOpenUpdateModal && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenUpdateModal();
              }}
              title="View update details"
              className="ml-1.5 mt-0.5 inline-flex items-center gap-1 rounded-full border border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[10.5px] font-medium leading-none text-[var(--accent-primary)] transition-opacity hover:opacity-85"
            >
              <ArrowUpCircle className="h-3 w-3 shrink-0" strokeWidth={2} />
              <span>
                Update available
                {updateStatus.behindBy > 0 ? ` (+${updateStatus.behindBy})` : ''}
              </span>
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenCommandPalette();
            }}
            title="Search or jump to… (Cmd/Ctrl + K)"
            aria-label="Search bots and rooms"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterOpen((v) => !v)}
              title="Filter bots"
              aria-label="Filter bots"
              className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                filterMode !== 'all'
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListFilter className="h-3.5 w-3.5" strokeWidth={1.8} />
              {filterMode !== 'all' && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
              )}
            </button>

            {filterOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setFilterOpen(false)} />
                <div
                  className="absolute top-full right-0 z-30 mt-1.5 w-44 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1"
                  style={{ boxShadow: 'var(--shadow-modal)' }}
                >
                  {FILTER_OPTIONS.map((opt) => {
                    const active = filterMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setFilterMode(opt.id);
                          setFilterOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span>{opt.label}</span>
                        {active && (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2.2} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenNewBot();
            }}
            title="New bot"
            aria-label="New bot"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
          </button>

          {onToggleCollapse && !onCloseMobile && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar (Cmd/Ctrl + B)"
              aria-label="Collapse sidebar"
              className="hidden h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:flex"
            >
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] md:hidden"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}
        </div>
      </div>

      {/* Categorized Roster: PINNED / DIRECT BOTS / GROUP ROOMS */}
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {/* PINNED */}
        {chiefBot && showHero && (
          <div className="mb-3">
            <div className="flex items-center justify-between px-3 py-1.5">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Pinned
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenHero}
              className={`group relative flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                isHeroActive
                  ? 'bg-[var(--bg-active)]'
                  : hqUnread > 0
                    ? 'bg-[var(--accent-primary-soft)] hover:bg-[var(--bg-hover)]'
                    : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <div className="relative shrink-0">
                <BotAvatar id={chiefBot.id} isChief size={40} />
                {hqNeedsSecret && (
                  <span
                    title="Waiting for secret input"
                    className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-warn)] text-[#111111] ring-2 ring-[var(--bg-panel)]"
                  >
                    <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                    {chiefBot.name}
                  </span>
                  {hqRelTime && (
                    <span
                      className={`shrink-0 text-[12px] ${
                        hqRunning || hqUnread > 0
                          ? 'text-[var(--accent-primary)] font-medium'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {hqRelTime}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--text-secondary)]">
                    {hqPreview}
                  </p>
                  {hqUnread > 0 ? (
                    <UnreadBadge count={hqUnread} />
                  ) : hqRunning ? (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)] animate-takt-pulse" />
                  ) : null}
                </div>
              </div>
            </button>
          </div>
        )}

        {/* DIRECT BOTS */}
        <div className="mb-3">
          <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
              Bots
            </span>
          </div>

          {filteredDirectBotItems.length === 0 ? (
            <div className="mt-1 rounded-2xl bg-[var(--bg-elevated)]/70 px-3.5 py-4 text-center">
              <p className="text-[13px] text-[var(--text-secondary)]">
                {filterMode !== 'all' ? 'No matching bots' : 'No specialist bots yet'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (filterMode !== 'all') {
                    setFilterMode('all');
                  } else {
                    onCloseMobile?.();
                    onOpenNewBot();
                  }
                }}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-hover)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-active)]"
              >
                {filterMode !== 'all' ? (
                  <span>Show all</span>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>New bot</span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              {filteredDirectBotItems.map((item) => {
                const { bot, room: dmRoom, threads, totalUnread, anyRunning, needsSecret } = item;
                const active = threads.some((r) => r.id === activeRoomId);
                const isRunning = anyRunning || runningBotIds.has(bot.id);
                const unread = totalUnread;
                const rawPreview =
                  dmRoom?.lastMessagePreview || bot.tagline || `Chat with ${bot.handle}`;
                const preview = stripMarkdownPreview(rawPreview);
                const relTime = formatRelativeTime(dmRoom?.lastMessageAt);

                return (
                  <motion.button
                    key={bot.id}
                    layout="position"
                    transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                    type="button"
                    onClick={() => {
                      onOpenBotDm(bot);
                      onCloseMobile?.();
                    }}
                    className={`group relative flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'bg-[var(--bg-active)] ring-1 ring-[var(--border-hairline)]'
                        : unread > 0
                          ? 'bg-[var(--accent-primary-soft)] hover:bg-[var(--bg-hover)]'
                          : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <BotAvatar id={bot.id} name={bot.name} color={bot.color} size={40} />
                      {needsSecret && (
                        <span
                          title="Waiting for secret input"
                          className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-warn)] text-[#111111] ring-2 ring-[var(--bg-panel)]"
                        >
                          <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[15px] ${
                            unread > 0
                              ? 'font-bold text-[var(--text-primary)]'
                              : 'font-semibold text-[var(--text-primary)]'
                          }`}
                        >
                          {bot.name}
                        </span>
                        <span className="shrink-0 font-mono-tabular text-[11px]">
                          {isRunning ? (
                            <span className="text-[var(--accent-primary)]">now</span>
                          ) : (
                            relTime && (
                              <span
                                className={
                                  unread > 0
                                    ? 'text-[var(--accent-primary)]'
                                    : 'text-[var(--text-muted)]'
                                }
                              >
                                {relTime}
                              </span>
                            )
                          )}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={`min-w-0 flex-1 truncate text-[13px] ${
                            unread > 0
                              ? 'font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {preview}
                        </p>
                        {unread > 0 ? (
                          <UnreadBadge count={unread} />
                        ) : isRunning ? (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)] animate-takt-pulse" />
                        ) : null}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        {/* GROUP ROOMS */}
        <div>
          <div className="flex items-center justify-between px-3 py-1.5">
            <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
              Groups
            </span>
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenNewRoom();
              }}
              title="Create new group room"
              aria-label="Create new group room"
              className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>

          <div className="flex flex-col gap-0.5">
            {groupRoomItems.map((item) => {
              const { room, rootRoom, threads, totalUnread, anyRunning, needsSecret } = item;
              const active = threads.some((r) => r.id === activeRoomId);
              const isRunning = anyRunning || runningRoomIds.has(room.id);
              const unread = totalUnread;
              const leadBot = rootRoom.defaultBotId ? botsById.get(rootRoom.defaultBotId) : null;
              const fallbackSubtitle = `${room.participantBotIds.length} bots${room.autoRelay ? ' · Auto-Relay' : ''}`;
              const preview = room.lastMessagePreview
                ? stripMarkdownPreview(room.lastMessagePreview)
                : fallbackSubtitle;
              const relTime = formatRelativeTime(room.lastMessageAt);

              return (
                <motion.button
                  key={room.id}
                  layout="position"
                  transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                  type="button"
                  onClick={() => {
                    onSelectRoom(room.id);
                    onCloseMobile?.();
                  }}
                  className={`group relative flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[var(--bg-active)] ring-1 ring-[var(--border-hairline)]'
                      : unread > 0
                        ? 'bg-[var(--accent-primary-soft)] hover:bg-[var(--bg-hover)]'
                        : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <BotAvatar
                      id={room.id}
                      color={leadBot?.color ?? '#0099FF'}
                      isGroup
                      size={40}
                    />
                    {needsSecret && (
                      <span
                        title="Waiting for secret input"
                        className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-warn)] text-[#111111] ring-2 ring-[var(--bg-panel)]"
                      >
                        <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[15px] ${
                          unread > 0
                            ? 'font-bold text-[var(--text-primary)]'
                            : 'font-semibold text-[var(--text-primary)]'
                        }`}
                      >
                        {rootRoom.title.startsWith('#') ? rootRoom.title : `# ${rootRoom.title}`}
                      </span>
                      <span className="shrink-0 font-mono-tabular text-[11px]">
                        {isRunning ? (
                          <span className="text-[var(--accent-primary)]">now</span>
                        ) : (
                          relTime && (
                            <span
                              className={
                                unread > 0
                                  ? 'text-[var(--accent-primary)]'
                                  : 'text-[var(--text-muted)]'
                              }
                            >
                              {relTime}
                            </span>
                          )
                        )}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`min-w-0 flex-1 truncate text-[13px] ${
                          unread > 0
                            ? 'font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {preview}
                      </p>
                      {unread > 0 ? (
                        <UnreadBadge count={unread} />
                      ) : isRunning ? (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)] animate-takt-pulse" />
                      ) : null}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Utility Dock + Appearance Switcher + Profile Footer */}
      <div className="shrink-0 space-y-2.5 border-t border-[var(--border-hairline)] px-3 pt-2.5 pb-3 pb-safe">
        {/* 5-Button Utility Dock */}
        <div className="grid grid-cols-5 gap-0.5 rounded-2xl bg-[var(--bg-elevated)]/65 p-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenKnowledge();
            }}
            title="Shared Memory & Knowledge Base"
            aria-label="Open Memory and Knowledge Base"
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <BookOpen className="h-4 w-4" strokeWidth={1.7} />
            <span className="text-[10.5px] leading-none font-medium">Memory</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenUsage();
            }}
            title="Usage & Quota"
            aria-label="Open Usage and Quota"
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Activity className="h-4 w-4" strokeWidth={1.7} />
            <span className="text-[10.5px] leading-none font-medium">Usage</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenSecrets();
            }}
            title="Secret Vault (API Keys & Tokens)"
            aria-label="Open secret vault"
            className="flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <KeyRound className="h-4 w-4" strokeWidth={1.7} />
            <span className="text-[10.5px] leading-none font-medium">Vault</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenRoutines();
            }}
            title={
              failedRoutineCount > 0
                ? `Routines & Schedules (${failedRoutineCount} failed)`
                : 'Routines & Schedules'
            }
            aria-label="Open routines"
            className="relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Clock
              className={`h-4 w-4 ${failedRoutineCount > 0 ? 'text-[var(--accent-danger)]' : ''}`}
              strokeWidth={1.7}
            />
            <span className="text-[10.5px] leading-none font-medium">Routines</span>
            {failedRoutineCount > 0 && (
              <span className="absolute top-1 right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent-danger)] px-1 text-[9.5px] font-bold text-white">
                {failedRoutineCount > 9 ? '9+' : failedRoutineCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenExtensions();
            }}
            title={
              installedPluginsCount > 0
                ? `Extensions Studio (${installedPluginsCount} plugins installed)`
                : 'Extensions Studio (Plugins, MCP & Skills)'
            }
            aria-label="Open Extensions Studio"
            className="relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <LayoutGrid className="h-4 w-4" strokeWidth={1.7} />
            <span className="text-[10.5px] leading-none font-medium">Apps</span>
            {installedPluginsCount > 0 && (
              <span className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
            )}
          </button>
        </div>

        {/* User Profile & Settings Row */}
        <div className="flex items-center gap-1.5 rounded-2xl px-1.5 py-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenSettings();
            }}
            title="Settings & Account"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary-soft)] text-[14px] font-semibold text-[var(--accent-primary)]">
              {(currentUser?.name?.[0] || 'T').toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14.5px] font-semibold text-[var(--text-primary)]">
                {currentUser?.name || 'Takt Workspace'}
              </div>
              <div className="flex items-center gap-1.5 truncate text-[12.5px] text-[var(--text-secondary)]">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    health ? 'bg-[var(--accent-success)]' : 'bg-[var(--accent-danger)]'
                  }`}
                />
                <span className="truncate">
                  {usage?.quotas[0]
                    ? `Gemini ${usage.quotas[0].remainingPercent}% · ${
                        usage.quotas[1] ? `${usage.quotas[1].remainingPercent}% 5h` : 'live'
                      }`
                    : health
                      ? health.agyMode === 'cli'
                        ? `agy CLI · ${health.agyTransport === 'ssh' ? 'SSH' : 'Local'}`
                        : `${health.agyTransport === 'ssh' ? 'SSH · ' : ''}Simulator`
                      : 'Offline'}
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenSettings();
            }}
            title="Settings & Appearance"
            aria-label="Open settings"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={`Sign out (${currentUser.username})`}
              aria-label="Sign out"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--accent-danger)]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function LeftRail(props: LeftRailProps) {
  const { collapsed = false, onToggleCollapse, mobileOpen, onCloseMobile, ...rest } = props;

  return (
    <>
      {/* Desktop Static Left Rail (280px, collapsible) */}
      {!collapsed && (
        <aside className="hidden h-full w-[280px] shrink-0 border-r border-[var(--border-hairline)] md:flex">
          <RailInner {...rest} onToggleCollapse={onToggleCollapse} />
        </aside>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[var(--overlay-backdrop)]"
          />
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', stiffness: 450, damping: 36 }}
            className="relative z-10 h-full w-[280px] max-w-[85vw] border-r border-[var(--border-strong)] shadow-2xl"
          >
            <RailInner {...rest} onCloseMobile={onCloseMobile} />
          </motion.aside>
        </div>
      )}
    </>
  );
}
