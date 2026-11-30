import { CornerDownRight } from 'lucide-react';
import type { Bot, Message, ToolTraceItem } from '@takt/shared';
import { formatClock, formatDuration, formatTokens } from '../lib/format';
import { BotAvatar } from './BotAvatar';
import { ExecutionTrace } from './ExecutionTrace';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageBlockProps {
  message: Message;
  bot?: Bot;
  triggeredByBot?: Bot;
  isGroupRoom?: boolean;
  onSelectBot?: (botId: string) => void;
  onCancelRun?: (runId: string) => void;
  onOpenFile?: (botId: string, fileRef: string, label?: string) => void;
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

export function MessageBlock({
  message,
  bot,
  triggeredByBot,
  isGroupRoom = false,
  onSelectBot,
  onCancelRun,
  onOpenFile,
}: MessageBlockProps) {
  const isUser = message.senderType === 'user';
  const isLive = message.status === 'queued' || message.status === 'streaming';

  if (isUser) {
    return (
      <div className="group flex flex-col items-end">
        <div className="max-w-[85%] rounded-[22px] rounded-br-[6px] bg-[#262626] px-4 py-2.5 text-[14.5px] leading-[1.55] text-[#F4F4F4] sm:max-w-[72%]">
          <div className="whitespace-pre-wrap break-words">{message.contentMd}</div>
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
    <div className="group flex flex-col items-start">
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

      {/* Subtle footer metadata (visible on hover after completion) */}
      {!isLive && (
        <div className="mt-1 flex items-center gap-2 pl-1 font-mono-tabular text-[10.5px] text-[#5C5C5C] opacity-0 transition-opacity group-hover:opacity-100">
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
