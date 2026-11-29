import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, AtSign, Package, Plus, SlidersHorizontal, Square } from 'lucide-react';
import type { ActiveRunInfo, Bot, Room } from '@takt/shared';
import { BotAvatar } from './BotAvatar';

interface ComposerDockProps {
  room: Room | null;
  bots: Bot[];
  activeBot: Bot | null;
  roomActiveRuns: ActiveRunInfo[];
  sending: boolean;
  onSend: (content: string) => void;
  onCancelRun: (runId: string) => void;
  onOpenExtensions: () => void;
  onToggleInspector: () => void;
  externalDraft?: string | null;
  onClearExternalDraft?: () => void;
}

export function ComposerDock({
  room,
  bots,
  activeBot,
  roomActiveRuns,
  sending,
  onSend,
  onCancelRun,
  onOpenExtensions,
  onToggleInspector,
  externalDraft,
  onClearExternalDraft,
}: ComposerDockProps) {
  const [value, setValue] = useState('');
  const [mentionIdx, setMentionIdx] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (externalDraft) {
      setValue(externalDraft);
      onClearExternalDraft?.();
      textareaRef.current?.focus();
    }
  }, [externalDraft, onClearExternalDraft]);

  // Auto-grow textarea cleanly up to 140px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [value]);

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

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || !room || sending) return;
    onSend(trimmed);
    setValue('');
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

        {/* Grok-Bot-Style Floating Pill Composer */}
        <div className="flex items-end gap-2 rounded-[26px] border border-[rgba(255,255,255,0.1)] bg-[#171717] px-2.5 py-2 transition-colors focus-within:border-[rgba(255,255,255,0.22)]">
          <button
            type="button"
            onClick={() => setActionsOpen((v) => !v)}
            title="Aksi cepat"
            aria-label="Quick actions"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9A9A9A] transition-colors hover:bg-[#252525] hover:text-[#F4F4F4]"
          >
            <Plus className="h-5 w-5" strokeWidth={1.6} />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!room}
            placeholder={placeholderText}
            className="max-h-[140px] min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[14.5px] leading-[1.45] text-[#F4F4F4] placeholder-[#6B6B6B] focus:outline-none"
          />

          <div className="flex shrink-0 items-center gap-1.5">
            {roomActiveRuns.length > 0 && (
              <button
                type="button"
                onClick={() => onCancelRun(roomActiveRuns[0].runId)}
                title="Hentikan proses berjalan"
                aria-label="Stop"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[rgba(217,83,79,0.45)] bg-[rgba(217,83,79,0.16)] text-[#F0A09E] transition-colors hover:bg-[rgba(217,83,79,0.28)]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            )}

            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label="Send message"
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
                canSend
                  ? 'bg-[#F4F4F4] text-[#0A0A0A] hover:bg-white'
                  : 'bg-[#262626] text-[#666666] cursor-not-allowed'
              }`}
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
