import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  Eraser,
  History,
  Menu,
  MessageSquarePlus,
  Pencil,
  Pin,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveRunInfo, Bot, Room } from '@takt/shared';
import { BotAvatar } from './BotAvatar';

interface CanvasHeaderProps {
  room: Room | null;
  threadRooms: Room[];
  activeRuns: ActiveRunInfo[];
  botsById: Map<string, Bot>;
  selectedBot: Bot | null;
  inspectorOpen: boolean;
  onOpenMobileMenu: () => void;
  onToggleInspector: () => void;
  onToggleAutoRelay: (room: Room) => void;
  onSelectRoom: (roomId: string) => void;
  onNewConversation: (room: Room) => void;
  onRenameConversation: (roomId: string, title: string) => Promise<void>;
  onDeleteConversation: (roomId: string) => Promise<void>;
  onSetMainConversation: (roomId: string) => Promise<void>;
  onClearConversation: (roomId: string) => Promise<void>;
}

export function CanvasHeader({
  room,
  threadRooms,
  activeRuns,
  botsById,
  selectedBot,
  inspectorOpen,
  onOpenMobileMenu,
  onToggleInspector,
  onToggleAutoRelay,
  onSelectRoom,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onSetMainConversation,
  onClearConversation,
}: CanvasHeaderProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmClearId, setConfirmClearId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setHistoryOpen(false);
    setEditingId(null);
    setConfirmClearId(null);
  }, [room?.id]);

  const defaultBot = room?.defaultBotId ? botsById.get(room.defaultBotId) ?? selectedBot : selectedBot;
  const isChiefChat =
    room?.id === 'room_hq' ||
    (room?.type === 'direct' && defaultBot?.id === 'bot_chief');
  const isGroup = room?.type === 'group' && room.id !== 'room_hq';

  const displayTitle =
    room?.id === 'room_hq'
      ? 'Chief of Staff'
      : room?.type === 'direct'
        ? defaultBot?.name ?? room.title
        : room?.title ?? 'Takt';

  const subtitle =
    room?.parentRoomId
      ? room.title
      : room?.type === 'group'
        ? `${room.participantBotIds.length} bot`
        : defaultBot?.handle ?? '';

  const runningRoomIds = new Set(activeRuns.map((r) => r.roomId));
  const totalOtherUnread = threadRooms.reduce(
    (acc, r) => (r.id === room?.id ? acc : acc + (r.unreadCount ?? 0)),
    0
  );

  const startRename = (target: Room) => {
    setEditingId(target.id);
    setDraftTitle(target.parentRoomId ? target.title : 'Main');
  };

  const commitRename = async (roomId: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameConversation(roomId, trimmed);
  };

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between px-3 sm:px-5">
      {/* Left: Mobile Menu Button */}
      <div className="flex w-10 items-center sm:w-36">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] text-[#D4D4D4] transition-colors hover:bg-[#222222] hover:text-[#F4F4F4] md:hidden"
        >
          <Menu className="h-4 w-4" strokeWidth={1.6} />
        </button>
      </div>

      {/* Center: Floating Pill + History Dropdown */}
      {room && (
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleInspector}
            title="Open bot & session settings (Cmd/Ctrl + I)"
            className="flex max-w-[200px] items-center gap-2 rounded-full border border-[rgba(255,255,255,0.1)] bg-[#161616] py-1 pr-3.5 pl-1.5 shadow-lg transition-colors hover:border-[rgba(255,255,255,0.2)] hover:bg-[#1C1C1C] sm:max-w-[300px]"
          >
            <BotAvatar
              id={isGroup ? room.parentRoomId || room.id : defaultBot?.id ?? room.id}
              name={defaultBot?.name ?? room.title}
              color={defaultBot?.color ?? '#5B8DEF'}
              isChief={isChiefChat}
              isGroup={isGroup}
              size={26}
            />
            <span className="truncate text-[13.5px] font-semibold text-[#F4F4F4]">
              {displayTitle}
            </span>
            {subtitle && (
              <span className="hidden max-w-[140px] shrink-0 truncate font-mono-tabular text-[11px] text-[#7A7A7A] sm:inline">
                · {subtitle}
              </span>
            )}
          </button>

          {/* Thread History Dropdown Trigger */}
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            title={`Conversation history (${threadRooms.length})`}
            aria-label="Conversation history"
            className={`relative flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11.5px] transition-colors ${
              historyOpen
                ? 'border-[rgba(255,255,255,0.22)] bg-[#222222] text-[#F4F4F4]'
                : 'border-[rgba(255,255,255,0.08)] bg-[#161616] text-[#A0A0A0] hover:border-[rgba(255,255,255,0.16)] hover:text-[#F4F4F4]'
            }`}
          >
            <History className="h-3.5 w-3.5" strokeWidth={1.6} />
            {threadRooms.length > 1 && (
              <span className="font-mono-tabular text-[10.5px]">{threadRooms.length}</span>
            )}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${historyOpen ? 'rotate-180' : ''}`}
              strokeWidth={1.7}
            />
            {totalOtherUnread > 0 && (
              <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#0099FF] ring-2 ring-[#0A0A0A]" />
            )}
          </button>

          {/* Thread History Popover */}
          {historyOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setHistoryOpen(false)} />
              <div className="absolute top-full left-1/2 z-30 mt-2 w-80 max-w-[calc(100vw-24px)] -translate-x-1/2 overflow-hidden rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[#171717] p-1.5 shadow-2xl">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="text-[11px] font-medium text-[#8A8A8A]">
                    Conversations ({threadRooms.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmClearId((prev) => (prev === room.id ? null : room.id))
                      }
                      title="Bersihkan isi chat & reset memori agy di thread ini"
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        confirmClearId === room.id
                          ? 'bg-[rgba(217,83,79,0.22)] text-[#FF9B98]'
                          : 'bg-[rgba(255,255,255,0.06)] text-[#BDBDBD] hover:bg-[rgba(217,83,79,0.18)] hover:text-[#E68A87]'
                      }`}
                    >
                      <Eraser className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span>Clear</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setHistoryOpen(false);
                        onNewConversation(room);
                      }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[rgba(0,153,255,0.14)] px-2.5 py-1 text-[11.5px] font-medium text-[#7CC8FF] transition-colors hover:bg-[rgba(0,153,255,0.24)]"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                {confirmClearId === room.id && (
                  <div className="mx-1.5 mb-2 rounded-[10px] border border-[rgba(217,83,79,0.35)] bg-[rgba(217,83,79,0.1)] p-2.5">
                    <p className="text-[12px] leading-[1.4] text-[#F2C6C5]">
                      Bersihkan semua pesan &amp; reset memori bot di thread ini?
                    </p>
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={() => setConfirmClearId(null)}
                        className="rounded-[8px] border border-[rgba(255,255,255,0.12)] bg-[#1E1E1E] px-3 py-1.5 text-[12px] font-medium text-[#D4D4D4] transition-colors hover:bg-[#2A2A2A] disabled:opacity-50"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={async () => {
                          setClearing(true);
                          try {
                            await onClearConversation(room.id);
                            setConfirmClearId(null);
                            setHistoryOpen(false);
                          } finally {
                            setClearing(false);
                          }
                        }}
                        className="rounded-[8px] bg-[#D9534F] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#E06662] disabled:opacity-50"
                      >
                        {clearing ? 'Clearing…' : 'Ya, Bersihkan'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="max-h-[280px] space-y-0.5 overflow-y-auto">
                  {threadRooms.map((t) => {
                    const isActive = t.id === room.id;
                    const isRunning = runningRoomIds.has(t.id);
                    const unread = isActive ? 0 : t.unreadCount ?? 0;
                    const isMain = t.isMainThread ?? !t.parentRoomId;
                    const label = t.parentRoomId ? t.title : 'Original';

                    if (editingId === t.id) {
                      return (
                        <form
                          key={t.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename(t.id);
                          }}
                          className="flex items-center gap-1 rounded-[9px] bg-[#222222] px-2 py-1"
                        >
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[#F4F4F4] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded p-1 text-[#8BE0A4] hover:bg-[#2E2E2E]"
                            aria-label="Save"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded p-1 text-[#8E8E8E] hover:bg-[#2E2E2E]"
                            aria-label="Cancel"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={t.id}
                        className={`group flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 transition-colors ${
                          isActive ? 'bg-[#252525]' : 'hover:bg-[#1F1F1F]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryOpen(false);
                            onSelectRoom(t.id);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`truncate text-[12.5px] ${
                                isActive || unread > 0
                                  ? 'font-semibold text-[#F4F4F4]'
                                  : 'font-medium text-[#CCCCCC]'
                              }`}
                            >
                              {label}
                            </span>
                            {isMain && (
                              <span className="shrink-0 rounded-full border border-[rgba(66,133,244,0.35)] bg-[rgba(66,133,244,0.14)] px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold uppercase tracking-[0.04em] leading-none text-[#7CC8FF]">
                                Main
                              </span>
                            )}
                            {isRunning && (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0099FF] animate-takt-pulse" />
                            )}
                            {unread > 0 && (
                              <span className="rounded-full bg-[#0099FF] px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold leading-none text-white">
                                {unread}
                              </span>
                            )}
                          </div>
                          {t.lastMessagePreview && (
                            <p className="mt-0.5 truncate text-[11px] text-[#7A7A7A]">
                              {t.lastMessagePreview}
                            </p>
                          )}
                        </button>

                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          {!isMain && (
                            <button
                              type="button"
                              onClick={() => void onSetMainConversation(t.id)}
                              title="Jadikan thread Main"
                              className="rounded p-1 text-[#8A8A8A] hover:bg-[#2D2D2D] hover:text-[#7CC8FF]"
                            >
                              <Pin className="h-3 w-3" strokeWidth={1.7} />
                            </button>
                          )}
                          {t.parentRoomId && (
                            <>
                              <button
                                type="button"
                                onClick={() => startRename(t)}
                                title="Rename"
                                className="rounded p-1 text-[#8A8A8A] hover:bg-[#2D2D2D] hover:text-[#F4F4F4]"
                              >
                                <Pencil className="h-3 w-3" strokeWidth={1.6} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteConversation(t.id)}
                                title="Delete conversation"
                                className="rounded p-1 text-[#8A8A8A] hover:bg-[#2D2D2D] hover:text-[#E68A87]"
                              >
                                <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Right: New Conversation + Relay toggle (groups) + Inspector */}
      <div className="flex w-auto items-center justify-end gap-1.5 sm:w-36">
        {room && (
          <button
            type="button"
            onClick={() => onNewConversation(room)}
            title="New conversation (Cmd/Ctrl + Shift + O)"
            aria-label="New conversation"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[rgba(255,255,255,0.08)] bg-[#161616] text-[#A0A0A0] transition-colors hover:border-[rgba(255,255,255,0.18)] hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        )}

        {room && room.type === 'group' && (
          <button
            type="button"
            onClick={() => onToggleAutoRelay(room)}
            title={
              room.autoRelay
                ? 'Bot auto-relay enabled (click to disable)'
                : 'Bot auto-relay disabled (click to enable)'
            }
            className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 font-mono-tabular text-[11px] transition-colors ${
              room.autoRelay
                ? 'border-[rgba(0,153,255,0.3)] bg-[rgba(0,153,255,0.1)] text-[#7CC8FF] hover:bg-[rgba(0,153,255,0.16)]'
                : 'border-[rgba(255,255,255,0.08)] bg-[#161616] text-[#7A7A7A] hover:text-[#CCCCCC]'
            }`}
          >
            <ArrowRightLeft className="h-3 w-3" strokeWidth={1.6} />
            <span className="hidden sm:inline">{room.autoRelay ? 'Auto' : 'Off'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleInspector}
          title="Bot & Session Settings (Cmd/Ctrl + I)"
          aria-label="Toggle Inspector"
          className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
            inspectorOpen
              ? 'border-[rgba(255,255,255,0.2)] bg-[#222222] text-[#F4F4F4]'
              : 'border-[rgba(255,255,255,0.08)] bg-[#161616] text-[#8E8E8E] hover:border-[rgba(255,255,255,0.16)] hover:text-[#F4F4F4]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
