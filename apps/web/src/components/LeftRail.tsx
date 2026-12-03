import { useState } from 'react';
import {
  Activity,
  BookOpen,
  Clock,
  KeyRound,
  LayoutGrid,
  LogOut,
  PlugZap,
  Plus,
  Search,
  Users,
  Bot as BotIcon,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  ActiveRunInfo,
  AppBranding,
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
    <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#0099FF] px-1.5 font-mono-tabular text-[10px] font-semibold leading-none text-white shadow-[0_0_8px_rgba(0,153,255,0.45)]">
      {formatUnread(count)}
    </span>
  );
}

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
  branding: AppBranding;
  onOpenBranding: () => void;
  onLogout?: () => void;
  onOpenCommandPalette: () => void;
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
  onOpenConnection,
  branding,
  onOpenBranding,
  onLogout,
  onOpenCommandPalette,
}: Omit<LeftRailProps, 'mobileOpen'>) {
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const botsById = new Map(bots.map((b) => [b.id, b]));
  const runningRoomIds = new Set(activeRuns.map((r) => r.roomId));
  const runningBotIds = new Set(activeRuns.map((r) => r.botId));

  const chiefBot = bots.find((b) => b.id === 'bot_chief') ?? bots[0] ?? null;
  const hqRoom = rooms.find((r) => r.id === 'room_hq') ?? null;
  const hqThreads = rooms.filter((r) => r.id === 'room_hq' || r.parentRoomId === 'room_hq');

  // Build unified friendly conversation list (Root group rooms + individual bots, aggregating all their threads)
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

  const conversations = [
    ...otherBots.map((bot) => {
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
        kind: 'dm' as const,
        id: bot.id,
        bot,
        room,
        threads: dmThreads,
        totalUnread,
        anyRunning,
        needsSecret: dmThreads.some((r) => pendingSecretRoomIds?.has(r.id)),
        lastActivityAt: maxIso(sortMessage, sortRun),
        createdAt: room?.createdAt ?? bot.createdAt,
      };
    }),
    ...groupRooms.map((rootRoom) => {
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
        kind: 'group' as const,
        id: rootRoom.id,
        room,
        rootRoom,
        threads: groupThreads,
        totalUnread,
        anyRunning,
        needsSecret: groupThreads.some((r) => pendingSecretRoomIds?.has(r.id)),
        lastActivityAt: maxIso(sortMessage, sortRun),
        createdAt: rootRoom.createdAt,
      };
    }),
  ].sort((a, b) => {
    if (a.needsSecret !== b.needsSecret) return a.needsSecret ? -1 : 1;
    if (a.lastActivityAt && !b.lastActivityAt) return -1;
    if (!a.lastActivityAt && b.lastActivityAt) return 1;
    if (a.lastActivityAt && b.lastActivityAt && a.lastActivityAt !== b.lastActivityAt) {
      return b.lastActivityAt.localeCompare(a.lastActivityAt);
    }
    return a.createdAt.localeCompare(b.createdAt);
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
    <div className="flex h-full w-full flex-col bg-[#121212] select-none">
      {/* Minimal Top Bar (Brand + Search + Add) */}
      <div className="relative flex h-13 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            onCloseMobile?.();
            onOpenBranding();
          }}
          title="Workspace Branding (ubah nama & favicon)"
          aria-label="Customize workspace branding"
          className="-ml-1.5 flex min-w-0 items-center rounded-[10px] px-1.5 py-1 transition-colors hover:bg-[#1C1C1C]"
        >
          <TaktLogo
            size={20}
            appName={branding.appName}
            faviconUrl={branding.faviconUrl}
          />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenCommandPalette();
            }}
            title="Search bots or rooms (Cmd/Ctrl + K)"
            aria-label="Search"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#BDBDBD] transition-colors hover:bg-[#252525] hover:text-[#F4F4F4]"
          >
            <Search className="h-4 w-4" strokeWidth={1.6} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setPlusMenuOpen((v) => !v)}
              title="Create new bot or room"
              aria-label="Create new"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#BDBDBD] transition-colors hover:bg-[#252525] hover:text-[#F4F4F4]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </button>

            {plusMenuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setPlusMenuOpen(false)} />
                <div className="absolute right-0 top-10 z-30 w-44 overflow-hidden rounded-[12px] border border-[rgba(255,255,255,0.12)] bg-[#1A1A1A] p-1 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onCloseMobile?.();
                      onOpenNewBot();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] text-[#E8E8E8] transition-colors hover:bg-[#262626]"
                  >
                    <BotIcon className="h-4 w-4 text-[#9A9A9A]" strokeWidth={1.6} />
                    <span>New Bot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onCloseMobile?.();
                      onOpenNewRoom();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] text-[#E8E8E8] transition-colors hover:bg-[#262626]"
                  >
                    <Users className="h-4 w-4 text-[#9A9A9A]" strokeWidth={1.6} />
                    <span>New Group</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#8A8A8A] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4] md:hidden"
            >
              <X className="h-4 w-4" strokeWidth={1.6} />
            </button>
          )}
        </div>
      </div>

      {/* Pinned Hero Chief of Staff Card */}
      {chiefBot && (
        <div className="px-4 pt-2 pb-4">
          <button
            type="button"
            onClick={handleOpenHero}
            className={`mx-auto flex w-[112px] flex-col items-center justify-center rounded-[18px] px-3 py-3.5 transition-all ${
              isHeroActive
                ? 'bg-[#202020] ring-1 ring-[rgba(255,255,255,0.14)]'
                : hqUnread > 0
                  ? 'bg-[rgba(0,153,255,0.08)] ring-1 ring-[rgba(0,153,255,0.28)] hover:bg-[rgba(0,153,255,0.12)]'
                  : 'bg-[#181818] hover:bg-[#1E1E1E]'
            }`}
          >
            <div className="relative">
              <BotAvatar id={chiefBot.id} isChief size={52} />
              {hqUnread > 0 && (
                <span className="absolute -top-1 -right-2">
                  <UnreadBadge count={hqUnread} />
                </span>
              )}
              {hqNeedsSecret && (
                <span
                  title="Waiting for secret input"
                  className="absolute -top-1 -left-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#D4A359] text-[#121212] ring-2 ring-[#181818]"
                >
                  <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                </span>
              )}
              {runningBotIds.has(chiefBot.id) && (
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#181818] animate-takt-pulse" />
              )}
            </div>
            <span className="mt-2.5 max-w-full truncate text-[12.5px] font-medium text-[#F4F4F4]">
              {chiefBot.name}
            </span>
          </button>
        </div>
      )}

      {/* Unified Friendly Chat List (Bots + Group Rooms with 1-line previews) */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {otherBots.length === 0 && groupRooms.length === 0 ? (
          <div className="mx-1.5 mt-2 rounded-[14px] border border-dashed border-[rgba(255,255,255,0.1)] bg-[#161616] px-3.5 py-4 text-center">
            <p className="text-[12.5px] font-medium text-[#D4D4D4]">No specialist bots yet</p>
            <p className="mt-1 text-[11.5px] leading-[1.5] text-[#7A7A7A]">
              Tell <span className="text-[#C8BFF4]">Chief of Staff</span> what bots you need, or
              create one manually.
            </p>
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenNewBot();
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#1E1E1E] px-3 py-1.5 text-[11.5px] font-medium text-[#E8E8E8] transition-colors hover:border-[rgba(255,255,255,0.24)] hover:bg-[#262626]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>Recruit Bot</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {conversations.map((item) => {
              if (item.kind === 'dm') {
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
                    className={`group relative flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'bg-[#202020]'
                        : unread > 0
                          ? 'bg-[rgba(0,153,255,0.07)] hover:bg-[rgba(0,153,255,0.12)]'
                          : 'hover:bg-[#191919]'
                    }`}
                  >
                    {unread > 0 && !active && (
                      <span className="absolute top-1/2 left-0.5 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#0099FF]" />
                    )}
                    <div className="relative shrink-0">
                      <BotAvatar id={bot.id} name={bot.name} color={bot.color} size={36} />
                      {needsSecret && (
                        <span
                          title="Waiting for secret input"
                          className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#D4A359] text-[#121212] ring-2 ring-[#121212]"
                        >
                          <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                        </span>
                      )}
                      {isRunning && (
                        <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#121212] animate-takt-pulse" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[13.5px] ${
                            unread > 0 ? 'font-bold text-white' : 'font-semibold text-[#F4F4F4]'
                          }`}
                        >
                          {bot.name}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {isRunning ? (
                            <span className="font-mono-tabular text-[10px] text-[#0099FF]">running</span>
                          ) : (
                            relTime && (
                              <span
                                className={`font-mono-tabular text-[10px] ${
                                  unread > 0 ? 'text-[#5BC0FF]' : 'text-[#666666]'
                                }`}
                              >
                                {relTime}
                              </span>
                            )
                          )}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={`min-w-0 flex-1 truncate text-[12px] ${
                            unread > 0 ? 'font-medium text-[#D6D6D6]' : 'text-[#8A8A8A]'
                          }`}
                        >
                          {preview}
                        </p>
                        <UnreadBadge count={unread} />
                      </div>
                    </div>
                  </motion.button>
                );
              }

              const { room, rootRoom, threads, totalUnread, anyRunning, needsSecret } = item;
              const active = threads.some((r) => r.id === activeRoomId);
              const isRunning = anyRunning || runningRoomIds.has(room.id);
              const unread = totalUnread;
              const leadBot = rootRoom.defaultBotId ? botsById.get(rootRoom.defaultBotId) : null;
              const rawPreview =
                room.lastMessagePreview || `${room.participantBotIds.length} bots ready to collaborate`;
              const preview = stripMarkdownPreview(rawPreview);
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
                  className={`group relative flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-[#202020]'
                      : unread > 0
                        ? 'bg-[rgba(0,153,255,0.07)] hover:bg-[rgba(0,153,255,0.12)]'
                        : 'hover:bg-[#191919]'
                  }`}
                >
                  {unread > 0 && !active && (
                    <span className="absolute top-1/2 left-0.5 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#0099FF]" />
                  )}
                  <div className="relative shrink-0">
                    <BotAvatar id={room.id} color={leadBot?.color ?? '#5FA777'} isGroup size={36} />
                    {needsSecret && (
                      <span
                        title="Waiting for secret input"
                        className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#D4A359] text-[#121212] ring-2 ring-[#121212]"
                      >
                        <KeyRound className="h-2.5 w-2.5" strokeWidth={2.2} />
                      </span>
                    )}
                    {isRunning && (
                      <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#121212] animate-takt-pulse" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13.5px] ${
                          unread > 0 ? 'font-bold text-white' : 'font-semibold text-[#F4F4F4]'
                        }`}
                      >
                        {rootRoom.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {isRunning ? (
                          <span className="font-mono-tabular text-[10px] text-[#0099FF]">running</span>
                        ) : (
                          relTime && (
                            <span
                              className={`font-mono-tabular text-[10px] ${
                                unread > 0 ? 'text-[#5BC0FF]' : 'text-[#666666]'
                              }`}
                            >
                              {relTime}
                            </span>
                          )
                        )}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`min-w-0 flex-1 truncate text-[12px] ${
                          unread > 0 ? 'font-medium text-[#D6D6D6]' : 'text-[#8A8A8A]'
                        }`}
                      >
                        {preview}
                      </p>
                      <span className="flex shrink-0 items-center gap-1">
                        {room.autoRelay && unread === 0 && (
                          <span
                            title="Bots can auto-relay replies via @mention"
                            className="rounded-full bg-[rgba(0,153,255,0.14)] px-1.5 py-0.5 text-[9.5px] font-medium text-[#7CC8FF]"
                          >
                            group
                          </span>
                        )}
                        <UnreadBadge count={unread} />
                      </span>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom 2-Row Compact Profile + Action Dock (Opsi A) */}
      <div className="shrink-0 space-y-2 border-t border-[rgba(255,255,255,0.06)] px-3 pt-2.5 pb-3 pb-safe">
        {/* Row 1: Full-width User Profile & Live Quota + Sign Out */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenUsage();
            }}
            title="View Usage & Quota"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-1.5 py-1 text-left transition-colors hover:bg-[#1B1B1B]"
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F1F1F] font-display text-[13px] font-semibold text-[#F4F4F4]">
              {(currentUser?.name?.[0] || 'T').toUpperCase()}
              <span
                className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#121212] ${
                  health ? 'bg-[#34A853]' : 'bg-[#EA4335]'
                }`}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-[#F4F4F4]">
                {currentUser?.name || 'Takt Workspace'}
              </div>
              <div className="truncate font-mono-tabular text-[10.5px] text-[#848484]">
                {usage?.quotas[0]
                  ? `Gemini ${usage.quotas[0].remainingPercent}% · ${
                      usage.quotas[1] ? `${usage.quotas[1].remainingPercent}% 5h` : 'live'
                    }`
                  : health
                    ? health.agyMode === 'cli'
                      ? `${health.agyTransport === 'ssh' ? 'SSH' : 'Local'} CLI · ${installedPluginsCount} plugins`
                      : `${health.agyTransport === 'ssh' ? 'SSH · ' : ''}Simulator mode`
                    : 'Offline'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenConnection();
            }}
            title={
              health
                ? `agy CLI Connection: ${health.agyTargetLabel} (${health.agyMode})`
                : 'agy CLI Connection Settings (Local / Remote SSH)'
            }
            aria-label="Connection settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#A6A6A6] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
          >
            <PlugZap
              className={`h-3.5 w-3.5 ${
                health?.agyTransport === 'ssh'
                  ? 'text-[#7CC8FF]'
                  : health?.agyAvailable
                    ? 'text-[#8BE0A4]'
                    : 'text-[#BDBDBD]'
              }`}
              strokeWidth={1.7}
            />
          </button>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={`Sign out (${currentUser.username})`}
              aria-label="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#7A7A7A] transition-colors hover:bg-[#1E1E1E] hover:text-[#E68A87]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          )}
        </div>

        {/* Row 2: Even 5-Button Utility Dock */}
        <div className="grid grid-cols-5 gap-1 rounded-[12px] bg-[#181818] p-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenKnowledge();
            }}
            title="Shared Memory & Knowledge Base"
            aria-label="Open Memory and Knowledge Base"
            className="flex flex-col items-center justify-center gap-0.5 rounded-[8px] py-1.5 text-[#A6A6A6] transition-colors hover:bg-[#232323] hover:text-[#F4F4F4]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#BDBDBD]" strokeWidth={1.7} />
            <span className="text-[9.5px] leading-none font-medium">Memory</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenUsage();
            }}
            title="Usage & Quota"
            aria-label="Open Usage and Quota"
            className="flex flex-col items-center justify-center gap-0.5 rounded-[8px] py-1.5 text-[#A6A6A6] transition-colors hover:bg-[#232323] hover:text-[#F4F4F4]"
          >
            <Activity className="h-3.5 w-3.5 text-[#BDBDBD]" strokeWidth={1.7} />
            <span className="text-[9.5px] leading-none font-medium">Usage</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenSecrets();
            }}
            title="Secret Vault (API Keys & Tokens)"
            aria-label="Open secret vault"
            className="flex flex-col items-center justify-center gap-0.5 rounded-[8px] py-1.5 text-[#A6A6A6] transition-colors hover:bg-[#232323] hover:text-[#F4F4F4]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#BDBDBD]" strokeWidth={1.7} />
            <span className="text-[9.5px] leading-none font-medium">Vault</span>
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
            className="relative flex flex-col items-center justify-center gap-0.5 rounded-[8px] py-1.5 text-[#A6A6A6] transition-colors hover:bg-[#232323] hover:text-[#F4F4F4]"
          >
            <Clock
              className={`h-3.5 w-3.5 ${failedRoutineCount > 0 ? 'text-[#E68A87]' : 'text-[#BDBDBD]'}`}
              strokeWidth={1.7}
            />
            <span className="text-[9.5px] leading-none font-medium">Routines</span>
            {failedRoutineCount > 0 && (
              <span className="absolute top-0.5 right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#D9534F] px-1 font-mono-tabular text-[9px] font-bold text-white shadow">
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
            className="relative flex flex-col items-center justify-center gap-0.5 rounded-[8px] py-1.5 text-[#A6A6A6] transition-colors hover:bg-[#232323] hover:text-[#F4F4F4]"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#BDBDBD]" strokeWidth={1.7} />
            <span className="text-[9.5px] leading-none font-medium">Studio</span>
            {installedPluginsCount > 0 && (
              <span className="absolute top-1 right-1.5 h-1.5 w-1.5 rounded-full bg-[#0099FF]" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LeftRail(props: LeftRailProps) {
  const { mobileOpen, onCloseMobile, ...rest } = props;

  return (
    <>
      {/* Desktop Static Left Rail */}
      <aside className="hidden h-full w-[264px] shrink-0 border-r border-[rgba(255,255,255,0.06)] md:flex">
        <RailInner {...rest} />
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/65"
          />
          <motion.aside
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', stiffness: 450, damping: 36 }}
            className="relative z-10 h-full w-[280px] max-w-[85vw] border-r border-[rgba(255,255,255,0.1)] shadow-2xl"
          >
            <RailInner {...rest} onCloseMobile={onCloseMobile} />
          </motion.aside>
        </div>
      )}
    </>
  );
}
