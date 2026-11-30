import { useState } from 'react';
import {
  Activity,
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

function visibleUnread(room: Room | null | undefined, activeRoomId: string | null): number {
  if (!room || room.id === activeRoomId) return 0;
  return room.unreadCount ?? 0;
}

function formatUnread(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="min-w-[18px] rounded-full bg-[#0099FF] px-1.5 py-0.5 text-center font-mono-tabular text-[10px] font-semibold leading-none text-white">
      {formatUnread(count)}
    </span>
  );
}

interface LeftRailProps {
  bots: Bot[];
  rooms: Room[];
  activeRoomId: string | null;
  activeRuns: ActiveRunInfo[];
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
  onOpenSecrets: () => void;
  onOpenUsage: () => void;
  onOpenConnection: () => void;
  onLogout?: () => void;
  onOpenCommandPalette: () => void;
}

function RailInner({
  bots,
  rooms,
  activeRoomId,
  activeRuns,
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
  onOpenSecrets,
  onOpenUsage,
  onOpenConnection,
  onLogout,
  onOpenCommandPalette,
}: Omit<LeftRailProps, 'mobileOpen'>) {
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const botsById = new Map(bots.map((b) => [b.id, b]));
  const runningRoomIds = new Set(activeRuns.map((r) => r.roomId));
  const runningBotIds = new Set(activeRuns.map((r) => r.botId));

  const chiefBot = bots.find((b) => b.id === 'bot_chief') ?? bots[0] ?? null;
  const hqRoom = rooms.find((r) => r.id === 'room_hq') ?? null;

  // Build unified friendly conversation list (Group rooms + individual bots, excluding pinned @chief hero)
  const groupRooms = rooms.filter((r) => r.type === 'group' && r.id !== 'room_hq');
  const otherBots = bots.filter((b) => b.id !== chiefBot?.id);
  const hqUnread = visibleUnread(hqRoom, activeRoomId);

  const conversations = [
    ...otherBots.map((bot) => {
      const room = rooms.find((r) => r.type === 'direct' && r.defaultBotId === bot.id) ?? null;
      return {
        kind: 'dm' as const,
        bot,
        room,
        sortRun: latestRunStartedAt(room?.id ?? null, activeRuns),
        sortMessage: room?.lastMessageAt ?? null,
        createdAt: room?.createdAt ?? bot.createdAt,
      };
    }),
    ...groupRooms.map((room) => ({
      kind: 'group' as const,
      room,
      sortRun: latestRunStartedAt(room.id, activeRuns),
      sortMessage: room.lastMessageAt ?? null,
      createdAt: room.createdAt,
    })),
  ].sort((a, b) => {
    if (a.sortRun && !b.sortRun) return -1;
    if (!a.sortRun && b.sortRun) return 1;
    if (a.sortRun && b.sortRun && a.sortRun !== b.sortRun) {
      return b.sortRun.localeCompare(a.sortRun);
    }
    if (a.sortMessage && !b.sortMessage) return -1;
    if (!a.sortMessage && b.sortMessage) return 1;
    if (a.sortMessage && b.sortMessage && a.sortMessage !== b.sortMessage) {
      return b.sortMessage.localeCompare(a.sortMessage);
    }
    return a.createdAt.localeCompare(b.createdAt);
  });

  const isHeroActive =
    (hqRoom && activeRoomId === hqRoom.id) ||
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
        <TaktLogo size={20} />

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenCommandPalette();
            }}
            title="Cari bot atau room (Cmd/Ctrl + K)"
            aria-label="Search"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#BDBDBD] transition-colors hover:bg-[#252525] hover:text-[#F4F4F4]"
          >
            <Search className="h-4 w-4" strokeWidth={1.6} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setPlusMenuOpen((v) => !v)}
              title="Buat Bot atau Room baru"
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
                    <span>Bot Baru</span>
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
                    <span>Grup Diskusi</span>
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
            <p className="text-[12.5px] font-medium text-[#D4D4D4]">Belum ada bot spesialis</p>
            <p className="mt-1 text-[11.5px] leading-[1.5] text-[#7A7A7A]">
              Ceritakan ke <span className="text-[#C8BFF4]">Chief of Staff</span> bot apa yang kamu
              butuhkan, atau buat manual.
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
              <span>Rekrut Bot Baru</span>
            </button>
          </div>
        ) : (
        <div className="flex flex-col gap-0.5">
          {conversations.map((item) => {
            if (item.kind === 'dm') {
              const { bot, room: dmRoom } = item;
              const active = Boolean(dmRoom && dmRoom.id === activeRoomId);
              const isRunning = runningBotIds.has(bot.id);
              const unread = visibleUnread(dmRoom, activeRoomId);
              const preview = dmRoom?.lastMessagePreview || bot.tagline || `Chat dengan ${bot.handle}`;

              return (
                <button
                  key={bot.id}
                  type="button"
                  onClick={() => {
                    onOpenBotDm(bot);
                    onCloseMobile?.();
                  }}
                  className={`group flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                    active ? 'bg-[#202020]' : 'hover:bg-[#191919]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <BotAvatar id={bot.id} name={bot.name} color={bot.color} size={36} />
                    {isRunning && (
                      <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#121212] animate-takt-pulse" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-[13.5px] font-semibold ${
                          unread > 0 ? 'text-white' : 'text-[#F4F4F4]'
                        }`}
                      >
                        {bot.name}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {isRunning && (
                          <span className="font-mono-tabular text-[10px] text-[#0099FF]">aktif</span>
                        )}
                        <UnreadBadge count={unread} />
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 truncate text-[12px] ${
                        unread > 0 ? 'text-[#C8C8C8]' : 'text-[#8A8A8A]'
                      }`}
                    >
                      {preview}
                    </p>
                  </div>
                </button>
              );
            }

            const { room } = item;
            const active = room.id === activeRoomId;
            const isRunning = runningRoomIds.has(room.id);
            const unread = visibleUnread(room, activeRoomId);
            const leadBot = room.defaultBotId ? botsById.get(room.defaultBotId) : null;
            const preview =
              room.lastMessagePreview || `${room.participantBotIds.length} bot siap kolaborasi`;

            return (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  onSelectRoom(room.id);
                  onCloseMobile?.();
                }}
                className={`group flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                  active ? 'bg-[#202020]' : 'hover:bg-[#191919]'
                }`}
              >
                <div className="relative shrink-0">
                  <BotAvatar id={room.id} color={leadBot?.color ?? '#5FA777'} isGroup size={36} />
                  {isRunning && (
                    <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#121212] animate-takt-pulse" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate text-[13.5px] font-semibold ${
                        unread > 0 ? 'text-white' : 'text-[#F4F4F4]'
                      }`}
                    >
                      {room.title}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {room.autoRelay && (
                        <span
                          title="Bot bisa saling balas otomatis"
                          className="rounded-full bg-[rgba(0,153,255,0.14)] px-1.5 py-0.5 text-[9.5px] font-medium text-[#7CC8FF]"
                        >
                          grup
                        </span>
                      )}
                      <UnreadBadge count={unread} />
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 truncate text-[12px] ${
                      unread > 0 ? 'text-[#C8C8C8]' : 'text-[#8A8A8A]'
                    }`}
                  >
                    {preview}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Bottom Profile + Usage + Extensions Grid Bar */}
      <div className="flex items-center justify-between gap-2 border-t border-[rgba(255,255,255,0.06)] px-3 py-3 pb-safe">
        <button
          type="button"
          onClick={() => {
            onCloseMobile?.();
            onOpenUsage();
          }}
          title="Lihat Usage & Kuota agy"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-1 py-0.5 text-left transition-colors hover:bg-[#1B1B1B]"
        >
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F1F1F] font-display text-[13px] font-semibold text-[#F4F4F4]">
            {(currentUser?.name?.[0] || 'T').toUpperCase()}
            <span
              className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#121212] ${
                health ? 'bg-[#34A853]' : 'bg-[#EA4335]'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium text-[#F4F4F4]">
              {currentUser?.name || 'Takt Workspace'}
            </div>
            <div className="truncate font-mono-tabular text-[10.5px] text-[#7A7A7A]">
              {usage?.quotas[0]
                ? `Gemini ${usage.quotas[0].remainingPercent}% · ${
                    usage.quotas[1] ? `${usage.quotas[1].remainingPercent}% 5h` : 'live'
                  }`
                : health
                  ? health.agyMode === 'cli'
                    ? `${health.agyTransport === 'ssh' ? 'SSH' : 'Local'} CLI · ${installedPluginsCount} plugin`
                    : `${health.agyTransport === 'ssh' ? 'SSH · ' : ''}Simulator mode`
                  : 'Offline'}
            </div>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenConnection();
            }}
            title={
              health
                ? `Koneksi agy CLI: ${health.agyTargetLabel} (${health.agyMode})`
                : 'Pengaturan Koneksi agy CLI (Lokal / Remote SSH)'
            }
            aria-label="Pengaturan Koneksi agy CLI"
            className={`flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] transition-colors hover:bg-[#262626] hover:text-[#FFFFFF] ${
              health?.agyTransport === 'ssh'
                ? 'text-[#7CC8FF]'
                : health?.agyAvailable
                  ? 'text-[#8BE0A4]'
                  : 'text-[#D4D4D4]'
            }`}
          >
            <PlugZap className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenUsage();
            }}
            title="Usage & Quota"
            aria-label="Open Usage and Quota"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#D4D4D4] transition-colors hover:bg-[#262626] hover:text-[#FFFFFF]"
          >
            <Activity className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenSecrets();
            }}
            title="Secret vault"
            aria-label="Open secret vault"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#D4D4D4] transition-colors hover:bg-[#262626] hover:text-[#FFFFFF]"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          <button
            title={
              installedPluginsCount > 0
                ? `Extensions Studio (${installedPluginsCount} plugin terpasang)`
                : 'Extensions Studio (Plugins, MCP & Skills)'
            }
            aria-label="Open Extensions Studio"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#D4D4D4] transition-colors hover:bg-[#262626] hover:text-[#FFFFFF]"
          >
            <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={`Keluar (${currentUser.username})`}
              aria-label="Sign out"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C1C1C] text-[#8E8E8E] transition-colors hover:bg-[#262626] hover:text-[#E68A87]"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          )}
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
