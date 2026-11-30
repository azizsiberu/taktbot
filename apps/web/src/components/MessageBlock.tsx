import { CornerDownRight, Reply } from 'lucide-react';
import type { Bot, Message, ToolTraceItem } from '@takt/shared';
import { formatClock, formatDuration, formatTokens } from '../lib/format';
import { BotAvatar } from './BotAvatar';
import { ExecutionTrace } from './ExecutionTrace';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageBlockProps {
  message: Message;
  bot?: Bot;
  triggeredByBot?: Bot;
  replyToMessage?: Message;
  replyToBot?: Bot;
  highlighted?: boolean;
  isGroupRoom?: boolean;
  onSelectBot?: (botId: string) => void;
  onCancelRun?: (runId: string) => void;
  onOpenFile?: (botId: string, fileRef: string, label?: string) => void;
  onReply?: (message: Message) => void;
  onJumpToMessage?: (messageId: string) => void;
}

type RenderGroup =
  | { id: string; kind: 'text'; contentMd: string }
  | { id: string; kind: 'tools'; traces: ToolTraceItem[] };

function buildRenderGroups(message: Message): RenderGroup[] {
  if (!message.segments || message.segments.length === 0) {
    const fallback: RenderGroup[] = [];
    if (message.traces.length > 0) {
      fallback.push({ id: 'tools-fallback', kind: 'tools', traces: message.traces });
    }
    if (message.contentMd.trim()) {
      fallback.push({ id: 'text-fallback', kind: 'text', contentMd: message.contentMd });
    }
    return fallback;
  }

  const traceById = new Map(message.traces.map((t) => [t.id, t]));
  const groups: RenderGroup[] = [];

  for (const seg of message.segments) {
    if (seg.kind === 'text') {
      if (!seg.contentMd.trim()) continue;
      groups.push({ id: seg.id, kind: 'text', contentMd: seg.contentMd });
    } else {
      const trace = traceById.get(seg.traceId);
      if (!trace) continue;
      const last = groups[groups.length - 1];
      if (last && last.kind === 'tools') {
        last.traces.push(trace);
      } else {
        groups.push({ id: `group-${seg.id}`, kind: 'tools', traces: [trace] });
      }
    }
  }

  return groups;
}

function summarizeReplyText(md: string): string {
  const cleaned = md
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Pesan';
  return cleaned.length > 140 ? `${cleaned.slice(0, 140)}…` : cleaned;
}

function ReplyQuoteBanner({
  replyToMessage,
  replyToBot,
  alignRight,
  onJump,
}: {
  replyToMessage: Message;
  replyToBot?: Bot;
  alignRight?: boolean;
  onJump?: () => void;
}) {
  const senderLabel =
    replyToMessage.senderType === 'user' ? 'Kamu' : replyToBot?.name ?? 'Bot';
  const accentColor =
    replyToMessage.senderType === 'user' ? '#4285F4' : replyToBot?.color ?? '#8B7EC8';

  return (
    <button
      type="button"
      onClick={onJump}
      title="Klik untuk lompat ke pesan yang dibalas"
      className={`mb-1.5 flex max-w-[85%] items-start gap-2 rounded-[10px] border border-[rgba(255,255,255,0.08)] bg-[#141414] px-2.5 py-1.5 text-left transition-colors hover:border-[rgba(255,255,255,0.18)] hover:bg-[#1B1B1B] sm:max-w-[70%] ${
        alignRight ? 'self-end' : 'self-start'
      }`}
      style={{ borderLeftWidth: '3px', borderLeftColor: accentColor }}
    >
      <Reply className="mt-0.5 h-3 w-3 shrink-0 text-[#7A7A7A]" strokeWidth={1.7} />
      <div className="min-w-0">
        <div className="truncate text-[11px] font-semibold text-[#C8C8C8]">{senderLabel}</div>
        <div className="truncate text-[11.5px] text-[#8A8A8A]">
          {summarizeReplyText(replyToMessage.contentMd)}
        </div>
      </div>
    </button>
  );
}

export function MessageBlock({
  message,
  bot,
  triggeredByBot,
  replyToMessage,
  replyToBot,
  highlighted = false,
  isGroupRoom = false,
  onSelectBot,
  onOpenFile,
  onReply,
  onJumpToMessage,
}: MessageBlockProps) {
  const isUser = message.senderType === 'user';
  const isLive = message.status === 'queued' || message.status === 'streaming';

  if (isUser) {
    return (
      <div
        data-message-id={message.id}
        className={`group flex flex-col items-end rounded-[16px] transition-all duration-300 ${
          highlighted ? 'bg-[rgba(66,133,244,0.12)] p-1.5 ring-1 ring-[rgba(66,133,244,0.45)]' : ''
        }`}
      >
        {replyToMessage && (
          <ReplyQuoteBanner
            replyToMessage={replyToMessage}
            replyToBot={replyToBot}
            alignRight
            onJump={() => onJumpToMessage?.(replyToMessage.id)}
          />
        )}

        <div className="flex max-w-[85%] items-center gap-1.5 sm:max-w-[72%]">
          {onReply && (
            <button
              type="button"
              onClick={() => onReply(message)}
              title="Balas pesan ini"
              aria-label="Reply to message"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6B6B6B] opacity-0 transition-all hover:bg-[#1E1E1E] hover:text-[#F4F4F4] group-hover:opacity-100 focus:opacity-100"
            >
              <Reply className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
          )}
          <div className="rounded-[22px] rounded-br-[6px] bg-[#262626] px-4 py-2.5 text-[14.5px] leading-[1.55] text-[#F4F4F4]">
            <div className="whitespace-pre-wrap break-words">{message.contentMd}</div>
          </div>
        </div>

        <span className="mt-1 pr-1 font-mono-tabular text-[10.5px] text-[#555555] opacity-0 transition-opacity group-hover:opacity-100">
          {formatClock(message.createdAt)}
        </span>
      </div>
    );
  }

  const renderGroups = buildRenderGroups(message);
  const hasAnyRenderedText = renderGroups.some((g) => g.kind === 'text');
  const hasAnyTools = renderGroups.some((g) => g.kind === 'tools');

  return (
    <div
      data-message-id={message.id}
      className={`group flex flex-col items-start rounded-[16px] transition-all duration-300 ${
        highlighted ? 'bg-[rgba(66,133,244,0.12)] p-1.5 ring-1 ring-[rgba(66,133,244,0.45)]' : ''
      }`}
    >
      {/* Show sender label on group rooms or bot-to-bot handoffs */}
      {(isGroupRoom || triggeredByBot) && bot && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 pl-1">
          <button
            type="button"
            onClick={() => onSelectBot?.(bot.id)}
            className="inline-flex items-center gap-1.5 text-left transition-opacity hover:opacity-80"
          >
            <BotAvatar
              id={bot.id}
              name={bot.name}
              color={bot.color}
              isChief={bot.id === 'bot_chief'}
              size={18}
            />
            <span className="text-[12.5px] font-semibold text-[#E8E8E8]">{bot.name}</span>
          </button>

          {triggeredByBot && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(0,153,255,0.1)] px-2 py-0.5 font-mono-tabular text-[10.5px] text-[#7CC8FF]">
              <CornerDownRight className="h-2.5 w-2.5" strokeWidth={1.6} />
              <span>dari {triggeredByBot.handle}</span>
            </span>
          )}
        </div>
      )}

      {replyToMessage && (
        <ReplyQuoteBanner
          replyToMessage={replyToMessage}
          replyToBot={replyToBot}
          onJump={() => onJumpToMessage?.(replyToMessage.id)}
        />
      )}

      {/* Chronological Multi-Bubble Stack (Grok Bot style: opening reply -> tool pill -> final summary) */}
      <div className="flex w-full max-w-[94%] flex-col items-start gap-2 sm:max-w-[80%]">
        {message.thoughts && !hasAnyTools && (
          <div className="w-full max-w-[520px]">
            <ExecutionTrace traces={[]} thoughts={message.thoughts} isStreaming={isLive} />
          </div>
        )}

        {renderGroups.map((item, idx) => {
          if (item.kind === 'tools') {
            return (
              <div key={item.id} className="w-full max-w-[540px]">
                <ExecutionTrace
                  traces={item.traces}
                  thoughts={idx === 0 ? message.thoughts : null}
                  isStreaming={isLive}
                />
              </div>
            );
          }

          return (
            <div
              key={item.id}
              className="w-fit max-w-full rounded-[20px] rounded-bl-[6px] border border-[rgba(255,255,255,0.06)] bg-[#171717] px-4 py-3"
            >
              <MarkdownRenderer
                content={item.contentMd}
                onOpenFile={
                  onOpenFile
                    ? (ref, lbl) => onOpenFile(bot?.id ?? message.botId ?? '_any', ref, lbl)
                    : undefined
                }
              />
            </div>
          );
        })}

        {/* Waiting / typing indicator when no text yet or still executing after opening reply */}
        {isLive && !hasAnyRenderedText && (
          <div className="w-fit rounded-[20px] rounded-bl-[6px] border border-[rgba(255,255,255,0.06)] bg-[#171717] px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] text-[#8E8E8E]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#0099FF] animate-takt-pulse" />
              <span>
                {message.status === 'queued' ? 'Menunggu antrean…' : 'Sedang mengetik…'}
              </span>
            </div>
          </div>
        )}

        {message.status === 'error' && message.errorMessage && (
          <div className="w-fit max-w-full rounded-[14px] border border-[rgba(217,83,79,0.28)] bg-[rgba(217,83,79,0.08)] px-3.5 py-2.5 font-mono-tabular text-[12px] text-[#E68A87]">
            {message.errorMessage}
          </div>
        )}
      </div>

      {/* Footer metadata + Reply action */}
      {!isLive && (
        <div className="mt-1 flex items-center gap-2 pl-1 font-mono-tabular text-[10.5px] text-[#5C5C5C] opacity-70 transition-opacity group-hover:opacity-100">
          {onReply && message.contentMd.trim() && (
            <button
              type="button"
              onClick={() => onReply(message)}
              title={`Balas pesan ${bot?.name ?? 'ini'}`}
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[#8A8A8A] transition-colors hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
            >
              <Reply className="h-3 w-3" strokeWidth={1.7} />
              <span>Reply</span>
            </button>
          )}
          <span>{formatClock(message.createdAt)}</span>
          {message.durationSeconds !== null && (
            <span>· {formatDuration(message.durationSeconds)}</span>
          )}
          {message.usage && (
            <span>· {formatTokens(message.usage.totalTokens)} tok</span>
          )}
          {message.status === 'canceled' && <span>· Dihentikan</span>}
        </div>
      )}
    </div>
  );
}
