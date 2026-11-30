import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  AtSign,
  Check,
  ChevronDown,
  Package,
  Plus,
  Reply,
  Shield,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import type {
  ActiveRunInfo,
  AgyModelOption,
  Bot,
  Message,
  PermissionMode,
  Room,
} from '@takt/shared';
import { BotAvatar } from './BotAvatar';

interface ComposerDockProps {
  room: Room | null;
  bots: Bot[];
  activeBot: Bot | null;
  models: AgyModelOption[];
  roomActiveRuns: ActiveRunInfo[];
  sending: boolean;
  replyTo?: { message: Message; bot?: Bot } | null;
  onCancelReply?: () => void;
  focusTrigger?: number;
  disableAutoFocus?: boolean;
  onSend: (content: string) => void;
  onCancelRun: (runId: string) => void;
  onSelectModel: (botId: string, model: string | null) => Promise<void> | void;
  onOpenExtensions: () => void;
  onToggleInspector: () => void;
  externalDraft?: string | null;
  onClearExternalDraft?: () => void;
}

const PERMISSION_LABEL: Record<PermissionMode, string> = {
  'read-only': 'Plan',
  workspace: 'Workspace',
  sandbox: 'Sandbox',
  full: 'Full',
};

export function ComposerDock({
  room,
  bots,
  activeBot,
  models,
  roomActiveRuns,
  sending,
  replyTo = null,
  onCancelReply,
  focusTrigger = 0,
  disableAutoFocus = false,
  onSend,
  onCancelRun,
  onSelectModel,
  onOpenExtensions,
  onToggleInspector,
  externalDraft,
  onClearExternalDraft,
}: ComposerDockProps) {
  const [value, setValue] = useState('');
  const [mentionIdx, setMentionIdx] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [updatingModel, setUpdatingModel] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Instant autofocus whenever user selects a bot/room or closes a modal
  useEffect(() => {
    if (!room || disableAutoFocus) return;
    const raf = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el && !el.disabled) {
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore selection error
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [room?.id, activeBot?.id, replyTo?.message.id, focusTrigger, disableAutoFocus]);

  useEffect(() => {
    if (externalDraft) {
      setValue(externalDraft);
      onClearExternalDraft?.();
      textareaRef.current?.focus();
    }
  }, [externalDraft, onClearExternalDraft]);

  // Auto-grow textarea cleanly up to 160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const groupedModels = useMemo(() => {
    const groups = new Map<string, AgyModelOption[]>();
    for (const m of models) {
      const list = groups.get(m.group) ?? [];
      list.push(m);
      groups.set(m.group, list);
    }
    return Array.from(groups.entries());
  }, [models]);

  const activeModelLabel = useMemo(() => {
    if (!activeBot?.model) return 'Default Model';
    const found = models.find((m) => m.id === activeBot.model);
    return found?.label ?? activeBot.model;
  }, [activeBot?.model, models]);

  const mentionQuery = useMemo(() => {
    const match = /(?:^|\s)@([a-zA-Z0-9_-]*)$/.exec(value);
    return match ? match[1].toLowerCase() : null;
  }, [value]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    return bots.filter(
      (b) =>
        b.isActive &&
        (b.handle.toLowerCase().includes(mentionQuery) ||
          b.name.toLowerCase().includes(mentionQuery))
    );
  }, [bots, mentionQuery]);

  useEffect(() => {
    setMentionIdx(0);
  }, [mentionQuery]);

  const insertMention = (bot: Bot) => {
    const replaced = value.replace(/(^|\s)@([a-zA-Z0-9_-]*)$/, `$1${bot.handle} `);
    setValue(replaced);
    textareaRef.current?.focus();
  };

  const handleChooseModel = async (modelId: string | null) => {
    if (!activeBot) return;
    setModelMenuOpen(false);
    setUpdatingModel(true);
    try {
      await onSelectModel(activeBot.id, modelId);
    } finally {
      setUpdatingModel(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  };

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || !room || sending) return;
    onSend(trimmed);
    setValue('');
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIdx((i) => (i + 1) % mentionCandidates.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        insertMention(mentionCandidates[mentionIdx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setValue((v) => v + ' ');
        return;
      }
    }

    if (e.key === 'Escape' && replyTo && onCancelReply) {
      e.preventDefault();
      onCancelReply();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const isDisabled = !room || sending;
  const canSend = Boolean(value.trim()) && !isDisabled;

  const placeholderText =
    room?.id === 'room_hq'
      ? 'Message Chief of Staff…'
      : room?.type === 'group'
        ? `Message ${room.title}…`
        : `Message ${activeBot?.name ?? 'bot'}…`;

  return (
    <div className="bg-[#0A0A0A] px-3 pt-2 pb-safe sm:px-6 sm:pb-4">
      <div className="relative mx-auto w-full max-w-[760px]">
        {/* @mention autocomplete popover */}
        {mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-0 z-20 mb-2 w-72 max-w-[calc(100vw-24px)] overflow-hidden rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[#181818] p-1 shadow-2xl">
            <div className="px-2.5 py-1 text-[11px] font-medium text-[#7A7A7A]">
              Panggil Bot
            </div>
            {mentionCandidates.map((bot, idx) => (
              <button
                key={bot.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(bot);
                }}
                className={`flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                  idx === mentionIdx
                    ? 'bg-[#262626] text-[#F4F4F4]'
                    : 'text-[#BDBDBD] hover:bg-[#202020]'
                }`}
              >
                <BotAvatar
                  id={bot.id}
                  name={bot.name}
                  color={bot.color}
                  isChief={bot.id === 'bot_chief'}
                  size={24}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium text-[#F4F4F4]">{bot.name}</span>
                    <span className="font-mono-tabular text-[11px] text-[#7A7A7A]">
                      {bot.handle}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Quick "+" Actions Popover */}
        {actionsOpen && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setActionsOpen(false)} />
            <div className="absolute bottom-full left-0 z-30 mb-2 w-56 overflow-hidden rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[#181818] p-1 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  setValue((v) => (v && !v.endsWith(' ') ? `${v} @` : `${v}@`));
                  textareaRef.current?.focus();
                }}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-[#E8E8E8] transition-colors hover:bg-[#262626]"
              >
                <AtSign className="h-4 w-4 text-[#9A9A9A]" strokeWidth={1.6} />
                <span>Panggil Bot (@mention)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onOpenExtensions();
                }}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-[#E8E8E8] transition-colors hover:bg-[#262626]"
              >
                <Package className="h-4 w-4 text-[#0099FF]" strokeWidth={1.6} />
                <span>Extensions (Plugins &amp; Skills)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  onToggleInspector();
                }}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[13px] text-[#E8E8E8] transition-colors hover:bg-[#262626]"
              >
                <SlidersHorizontal className="h-4 w-4 text-[#9A9A9A]" strokeWidth={1.6} />
                <span>Pengaturan Bot &amp; Sesi</span>
              </button>
            </div>
          </>
        )}

        {/* Inline Model Picker Popover (Antigravity Desktop style) */}
        {modelMenuOpen && activeBot && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setModelMenuOpen(false)} />
            <div className="absolute bottom-full left-10 z-30 mb-2 max-h-[340px] w-72 max-w-[calc(100vw-32px)] overflow-y-auto rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[#181818] p-1.5 shadow-2xl">
              <div className="flex items-center justify-between px-2.5 py-1 text-[11px] font-medium text-[#7A7A7A]">
                <span>Model untuk {activeBot.name}</span>
                <span className="font-mono-tabular text-[10px]">{models.length}</span>
              </div>

              <button
                type="button"
                onClick={() => void handleChooseModel(null)}
                className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                  !activeBot.model
                    ? 'bg-[#262626] text-[#F4F4F4]'
                    : 'text-[#BDBDBD] hover:bg-[#202020] hover:text-[#F4F4F4]'
                }`}
              >
                <span className="truncate">Default (CLI setting)</span>
                {!activeBot.model && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#4285F4]" strokeWidth={2} />
                )}
              </button>

              {groupedModels.map(([group, opts]) => (
                <div key={group} className="mt-1.5 border-t border-[rgba(255,255,255,0.06)] pt-1.5">
                  <div className="px-2.5 pb-1 font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[#666666]">
                    {group}
                  </div>
                  {opts.map((m) => {
                    const selected = activeBot.model === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void handleChooseModel(m.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                          selected
                            ? 'bg-[#262626] text-[#F4F4F4]'
                            : 'text-[#CFCFCF] hover:bg-[#202020] hover:text-[#FFFFFF]'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#4285F4]" strokeWidth={2} />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Antigravity-Desktop-Style Two-Row Composer Card */}
        <div className="overflow-hidden rounded-[22px] border border-[rgba(255,255,255,0.1)] bg-[#171717] transition-colors focus-within:border-[rgba(255,255,255,0.22)]">
          {/* Quoted Reply Preview Bar */}
          {replyTo && (
            <div className="flex items-center justify-between gap-2.5 border-b border-[rgba(255,255,255,0.07)] bg-[#131313] px-3.5 py-2">
              <div
                className="flex min-w-0 flex-1 items-start gap-2 border-l-2 pl-2.5"
                style={{
                  borderLeftColor:
                    replyTo.message.senderType === 'user'
                      ? '#4285F4'
                      : replyTo.bot?.color ?? '#8B7EC8',
                }}
              >
                <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7CC8FF]" strokeWidth={1.7} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-semibold text-[#E2E2E2]">
                    Membalas{' '}
                    {replyTo.message.senderType === 'user'
                      ? 'pesanmu'
                      : replyTo.bot?.name ?? 'Bot'}
                  </div>
                  <div className="truncate text-[11.5px] text-[#8A8A8A]">
                    {replyTo.message.contentMd
                      .replace(/```[\s\S]*?```/g, ' [code] ')
                      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
                      .replace(/[*_`>#]/g, '')
                      .replace(/\s+/g, ' ')
                      .trim()
                      .slice(0, 140) || 'Pesan'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancelReply}
                title="Batal balas (Esc)"
                aria-label="Cancel reply"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#7A7A7A] transition-colors hover:bg-[#242424] hover:text-[#F4F4F4]"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.7} />
              </button>
            </div>
          )}

          {/* Top Row: Text Input */}
          <div className="px-4 pt-3 pb-1">
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!room}
              placeholder={placeholderText}
              className="max-h-[160px] min-h-[28px] w-full resize-none bg-transparent text-[14.5px] leading-[1.5] text-[#F4F4F4] placeholder-[#6B6B6B] focus:outline-none"
            />
          </div>

          {/* Bottom Toolbar: + | Model Picker ... Permission | Stop / Send */}
          <div className="flex items-center justify-between gap-2 px-2.5 pt-1 pb-2.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setModelMenuOpen(false);
                  setActionsOpen((v) => !v);
                }}
                title="Aksi cepat"
                aria-label="Quick actions"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#222222] text-[#BDBDBD] transition-colors hover:bg-[#2C2C2C] hover:text-[#F4F4F4]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>

              {activeBot && (
                <button
                  type="button"
                  disabled={updatingModel}
                  onClick={() => {
                    setActionsOpen(false);
                    setModelMenuOpen((v) => !v);
                  }}
                  title={`Ganti model untuk ${activeBot.name}`}
                  className="inline-flex max-w-[230px] items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-[#D4D4D4] transition-colors hover:bg-[#232323] hover:text-[#FFFFFF] disabled:opacity-50 sm:max-w-[300px]"
                >
                  <span className="truncate">{activeModelLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-[#8A8A8A] transition-transform ${
                      modelMenuOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.7}
                  />
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {activeBot && (
                <button
                  type="button"
                  onClick={onToggleInspector}
                  title={`Permission policy: ${activeBot.permissionMode} (klik untuk buka pengaturan bot)`}
                  className="hidden items-center gap-1 rounded-full px-2.5 py-1 text-[12px] text-[#8E8E8E] transition-colors hover:bg-[#232323] hover:text-[#E0E0E0] sm:inline-flex"
                >
                  <Shield className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>{PERMISSION_LABEL[activeBot.permissionMode]}</span>
                </button>
              )}

              {roomActiveRuns.length > 0 && (
                <button
                  type="button"
                  onClick={() => onCancelRun(roomActiveRuns[0].runId)}
                  title="Hentikan proses berjalan"
                  aria-label="Stop"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[rgba(217,83,79,0.45)] bg-[rgba(217,83,79,0.16)] text-[#F0A09E] transition-colors hover:bg-[rgba(217,83,79,0.28)]"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                aria-label="Send message"
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                  canSend
                    ? 'bg-[#4285F4] text-white hover:bg-[#5390F5]'
                    : 'cursor-not-allowed bg-[#262626] text-[#666666]'
                }`}
              >
                <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
