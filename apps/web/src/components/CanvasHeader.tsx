import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  Eraser,
  Info,
  Menu,
  MessageSquarePlus,
  MoreHorizontal,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  Pin,
  Plus,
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
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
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
  sidebarCollapsed = false,
  onToggleSidebar,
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
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmClearId, setConfirmClearId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState<Room | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setHistoryOpen(false);
    setOptionsOpen(false);
    setEditingId(null);
    setConfirmClearId(null);
    setConfirmDeleteThread(null);
    setConfirmDeleteGroup(false);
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

  const runningRoomIds = new Set(activeRuns.map((r) => r.roomId));
  const isCurrentRunning = Boolean(room && runningRoomIds.has(room.id));
  const totalOtherUnread = threadRooms.reduce(
    (acc, r) => (r.id === room?.id ? acc : acc + (r.unreadCount ?? 0)),
    0
  );

  const isCurrentMain = Boolean(room && (room.isMainThread ?? !room.parentRoomId));
  const threadCountLabel = `${threadRooms.length} ${threadRooms.length === 1 ? 'thread' : 'threads'}`;
  const rawRoomTitle = (room?.title ?? '').trim();
  const isDuplicateTitle = rawRoomTitle.toLowerCase() === displayTitle.trim().toLowerCase();
  const threadLabel = !room
    ? 'Main'
    : (isCurrentMain && !room.parentRoomId) || isDuplicateTitle
      ? threadRooms.length > 1
        ? `Main · ${threadCountLabel}`
        : 'Main'
      : rawRoomTitle || 'Main';

  const isDeletableThread = (target: Room) => {
    if (target.id === 'room_hq') return false;
    const isMain = target.isMainThread ?? !target.parentRoomId;
    return !isMain && threadRooms.length > 1;
  };

  const startRename = (target: Room) => {
    setEditingId(target.id);
    setDraftTitle(target.title || (target.parentRoomId ? '' : 'Original'));
  };

  const commitRename = async (roomId: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRenameConversation(roomId, trimmed);
  };

  return (
    <header className="relative z-30 flex h-[64px] shrink-0 items-center justify-between gap-2 px-3 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[var(--bg-canvas)]/95 backdrop-blur-md"
      />
      {/* Left: Mobile Menu + Clean Identity Pill & Thread Switcher */}
      <div className="relative flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] md:hidden"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>

        {sidebarCollapsed && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title="Expand sidebar (Cmd/Ctrl + B)"
            aria-label="Expand sidebar"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] md:flex"
          >
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}

        {room && (
          <div className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pr-3 pl-1 transition-colors hover:bg-[var(--bg-elevated)]/70">
            <button
              type="button"
              onClick={onToggleInspector}
              title="Open bot & session info (Cmd/Ctrl + I)"
              className="shrink-0 rounded-full transition-opacity hover:opacity-90"
            >
              <BotAvatar
                id={isGroup ? room.parentRoomId || room.id : defaultBot?.id ?? room.id}
                name={defaultBot?.name ?? room.title}
                color={defaultBot?.color ?? '#0099FF'}
                isChief={isChiefChat}
                isGroup={isGroup}
                size={32}
              />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleInspector}
                  className="truncate text-[16px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] hover:underline"
                >
                  {isGroup && !displayTitle.startsWith('#') ? `# ${displayTitle}` : displayTitle}
                </button>
                {isCurrentRunning && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)] animate-takt-pulse" />
                )}
              </div>

              <div className="flex items-center gap-1 text-[12.5px] text-[var(--text-muted)]">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((v) => !v)}
                  title={`Switch conversation thread (${threadCountLabel})`}
                  aria-label="Conversation history"
                  className="relative inline-flex max-w-[165px] items-center gap-1 text-[12.5px] font-normal text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:max-w-[260px]"
                >
                  <span className="truncate">{threadLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${historyOpen ? 'rotate-180' : ''}`}
                    strokeWidth={1.8}
                  />
                  {totalOtherUnread > 0 && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Thread History Popover */}
        {room && historyOpen && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setHistoryOpen(false)} />
            <div
              className="absolute top-full left-0 z-30 mt-2 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                <span className="font-mono-tabular text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Threads ({threadRooms.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteThread(null);
                      setConfirmClearId((prev) => (prev === room.id ? null : room.id));
                    }}
                    title="Clear messages and reset session memory in this thread"
                    className={`inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      confirmClearId === room.id
                        ? 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--accent-danger-soft)] hover:text-[var(--accent-danger)]'
                    }`}
                  >
                    <Eraser className="h-3 w-3" strokeWidth={1.7} />
                    <span>Clear</span>
                  </button>

                  {isDeletableThread(room) && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClearId(null);
                        setConfirmDeleteThread((prev) => (prev?.id === room.id ? null : room));
                      }}
                      title="Delete current thread"
                      aria-label="Delete current thread"
                      className={`inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        confirmDeleteThread?.id === room.id
                          ? 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--accent-danger-soft)] hover:text-[var(--accent-danger)]'
                      }`}
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.7} />
                      <span>Delete</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setHistoryOpen(false);
                      onNewConversation(room);
                    }}
                    className="inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-full bg-[var(--accent-primary-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent-primary)] transition-colors hover:opacity-90"
                  >
                    <MessageSquarePlus className="h-3 w-3" strokeWidth={1.7} />
                    <span>New</span>
                  </button>
                </div>
              </div>

              {confirmClearId === room.id && (
                <div className="mx-1.5 mb-2 rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] p-2.5">
                  <p className="text-[12px] leading-[1.4] text-[var(--text-primary)]">
                    Clear all messages and reset bot session memory in this thread?
                  </p>
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={clearing}
                      onClick={() => setConfirmClearId(null)}
                      className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    >
                      Cancel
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
                      className="rounded-[8px] bg-[var(--accent-danger)] px-3 py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {clearing ? 'Clearing…' : 'Clear Thread'}
                    </button>
                  </div>
                </div>
              )}

              {confirmDeleteThread && (
                <div className="mx-1.5 mb-2 rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] p-2.5">
                  <p className="text-[12px] leading-[1.4] text-[var(--text-primary)]">
                    Delete thread{' '}
                    <strong className="font-semibold">
                      &ldquo;{confirmDeleteThread.title}&rdquo;
                    </strong>{' '}
                    and all its messages? This cannot be undone.
                  </p>
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDeleteThread(null)}
                      className="min-h-[44px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50 md:min-h-0"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true);
                        try {
                          await onDeleteConversation(confirmDeleteThread.id);
                          setConfirmDeleteThread(null);
                          if (confirmDeleteThread.id === room.id) {
                            setHistoryOpen(false);
                          }
                        } finally {
                          setDeleting(false);
                        }
                      }}
                      className="min-h-[44px] rounded-[8px] bg-[var(--accent-danger)] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 md:min-h-0"
                    >
                      {deleting ? 'Deleting…' : 'Delete Thread'}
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
                  const canDelete = isDeletableThread(t);
                  const canRename = t.id !== 'room_hq' && (Boolean(t.parentRoomId) || !isMain);
                  const label = t.parentRoomId ? t.title : isMain ? 'Original' : t.title || 'Original';

                  if (editingId === t.id) {
                    return (
                      <form
                        key={t.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename(t.id);
                        }}
                        className="flex items-center gap-1 rounded-[9px] bg-[var(--bg-elevated)] px-2 py-1"
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded p-1 text-[var(--accent-success)] hover:bg-[var(--bg-hover)]"
                          aria-label="Save"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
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
                        isActive ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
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
                                ? 'font-semibold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-secondary)]'
                            }`}
                          >
                            {label}
                          </span>
                          {isMain && (
                            <span className="shrink-0 rounded-full border border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold uppercase tracking-[0.04em] leading-none text-[var(--accent-primary)]">
                              Main
                            </span>
                          )}
                          {isRunning && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)] animate-takt-pulse" />
                          )}
                          {unread > 0 && (
                            <span className="rounded-full bg-[var(--accent-primary)] px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold leading-none text-white">
                              {unread}
                            </span>
                          )}
                        </div>
                        {t.lastMessagePreview && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                            {t.lastMessagePreview}
                          </p>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                        {!isMain && (
                          <button
                            type="button"
                            onClick={() => void onSetMainConversation(t.id)}
                            title="Set as Main thread"
                            aria-label={`Set ${label} as Main thread`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)] md:h-7 md:w-7 md:rounded"
                          >
                            <Pin className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.7} />
                          </button>
                        )}
                        {canRename && (
                          <button
                            type="button"
                            onClick={() => startRename(t)}
                            title="Rename thread"
                            aria-label={`Rename ${label}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] md:h-7 md:w-7 md:rounded"
                          >
                            <Pencil className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.6} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmClearId(null);
                              setConfirmDeleteThread(t);
                            }}
                            title="Delete thread"
                            aria-label={`Delete ${label}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-danger)] md:h-7 md:w-7 md:rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.6} />
                          </button>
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

      {/* Right: New Thread + Inspector + Options Menu */}
      <div className="relative flex shrink-0 items-center gap-1">
        {room && (
          <button
            type="button"
            onClick={() => onNewConversation(room)}
            title="New thread (Cmd/Ctrl + Shift + O)"
            aria-label="New thread"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span className="hidden sm:inline">New chat</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleInspector}
          title="Bot & Session Info (Cmd/Ctrl + I)"
          aria-label="Toggle Inspector"
          className={`hidden h-9 w-9 items-center justify-center rounded-full transition-colors md:inline-flex ${
            inspectorOpen
              ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PanelRight className="h-4 w-4" strokeWidth={1.75} />
        </button>

        {room && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setOptionsOpen((v) => !v)}
              title="Chat options"
              aria-label="Chat options"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <MoreHorizontal className="h-5 w-5" strokeWidth={1.8} />
            </button>

            {optionsOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setOptionsOpen(false)} />
                <div
                  className="absolute top-full right-0 z-30 mt-2 w-56 overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5"
                  style={{ boxShadow: 'var(--shadow-modal)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOptionsOpen(false);
                      onToggleInspector();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <Info className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.7} />
                    <span>View profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOptionsOpen(false);
                      setHistoryOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <MessageSquarePlus className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.7} />
                    <span className="flex-1">Switch thread</span>
                    <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                      {threadRooms.length}
                    </span>
                  </button>

                  {room.type === 'group' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsOpen(false);
                        onToggleAutoRelay(room);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <ArrowRightLeft className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.7} />
                      <span className="flex-1">Auto-Relay</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                          room.autoRelay
                            ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                        }`}
                      >
                        {room.autoRelay ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[var(--border-hairline)]" />

                  <button
                    type="button"
                    onClick={() => {
                      setOptionsOpen(false);
                      setConfirmClearId(room.id);
                      setHistoryOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[var(--accent-danger)] transition-colors hover:bg-[var(--accent-danger-soft)]"
                  >
                    <Eraser className="h-4 w-4" strokeWidth={1.7} />
                    <span>Clear chat history</span>
                  </button>

                  {isGroup && room.parentRoomId !== 'room_hq' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOptionsOpen(false);
                        setConfirmDeleteGroup(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[var(--accent-danger)] transition-colors hover:bg-[var(--accent-danger-soft)]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.7} />
                      <span>Delete group</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {confirmDeleteGroup && room && isGroup && room.parentRoomId !== 'room_hq' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete group"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay-backdrop)] p-4"
          onClick={() => !deleting && setConfirmDeleteGroup(false)}
        >
          <div
            className="w-full max-w-[380px] rounded-[18px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5"
            style={{ boxShadow: 'var(--shadow-modal)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-[16px] font-semibold text-[var(--text-primary)]">
              Delete group
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Delete <strong className="font-semibold text-[var(--text-primary)]">{displayTitle}</strong> and all{' '}
              {threadRooms.length} {threadRooms.length === 1 ? 'thread' : 'threads'} inside it? Bots, skills, and Knowledge Base memories are preserved.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteGroup(false)}
                className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    const groupRootId = room.parentRoomId ?? room.id;
                    await onDeleteConversation(groupRootId);
                    setConfirmDeleteGroup(false);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="rounded-full bg-[var(--accent-danger)] px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete group'}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
