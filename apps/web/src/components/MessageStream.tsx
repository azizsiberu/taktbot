import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bot, Message, Room, SecretRequest, SecretScope } from '@takt/shared';
import { distanceFromBottom, isNearBottom } from '../lib/scroll-follow';
import { BotAvatar } from './BotAvatar';
import { LiveActivityIndicator } from './LiveActivityIndicator';
import { MessageBlock } from './MessageBlock';
import { SecretRequestCard } from './SecretRequestCard';

export interface ActiveDelegationActivity {
  taskId: string;
  taskRoomId: string;
  botHandle: string;
  label: string;
  startedAt: string;
  runId?: string | null;
}

interface MessageStreamProps {
  room: Room | null;
  messages: Message[];
  secretRequests?: SecretRequest[];
  activeDelegations?: ActiveDelegationActivity[];
  botsById: Map<string, Bot>;
  onSelectBot: (botId: string) => void;
  onSelectRoom?: (roomId: string) => void;
  onCancelRun: (runId: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onOpenFile: (botId: string, fileRef: string, label?: string) => void;
  onReplyMessage: (message: Message) => void;
  onSaveMessageToMemory?: (message: Message) => void;
  onOpenMemoryEntry?: (entryId: string) => void;
  onSubmitSecretRequest?: (requestId: string, value: string, scope: SecretScope) => Promise<void>;
  onSkipSecretRequest?: (requestId: string) => Promise<void>;
}

export function MessageStream({
  room,
  messages,
  secretRequests = [],
  activeDelegations = [],
  botsById,
  onSelectBot,
  onSelectRoom,
  onCancelRun,
  onQuickPrompt,
  onOpenFile,
  onReplyMessage,
  onSaveMessageToMemory,
  onOpenMemoryEntry,
  onSubmitSecretRequest,
  onSkipSecretRequest,
}: MessageStreamProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const pinningRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (activeDelegations.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeDelegations.length]);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollerRef.current;
    if (!el) return;
    pinningRef.current = true;
    stickToBottomRef.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior });
    window.setTimeout(() => {
      pinningRef.current = false;
      stickToBottomRef.current = true;
    }, behavior === 'smooth' ? 450 : 0);
  }, []);

  const handleScroll = useCallback(() => {
    if (pinningRef.current) return;
    const el = scrollerRef.current;
    if (!el) return;
    const near = isNearBottom(distanceFromBottom(el.scrollHeight, el.scrollTop, el.clientHeight));
    stickToBottomRef.current = near;
    if (near) setShowJump(false);
  }, []);

  const messagesById = useMemo(
    () => new Map(messages.map((m) => [m.id, m])),
    [messages]
  );

  useEffect(() => {
    stickToBottomRef.current = true;
    setShowJump(false);
    const frame = window.requestAnimationFrame(() => scrollToLatest('auto'));
    return () => window.cancelAnimationFrame(frame);
  }, [room?.id, scrollToLatest]);

  useEffect(() => {
    if (stickToBottomRef.current) {
      scrollToLatest('auto');
      return;
    }
    setShowJump(true);
  }, [
    messages,
    secretRequests.length,
    scrollToLatest,
  ]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const handleJumpToMessage = useCallback((messageId: string) => {
    const el = document.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(messageId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId(null);
      }, 1600);
    }
  }, []);

  if (!room) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <p className="text-[13.5px] text-[#666666]">Select a bot or group to start chatting.</p>
      </div>
    );
  }

  const defaultBot = room.defaultBotId ? botsById.get(room.defaultBotId) : undefined;
  const isChief = room.id === 'room_hq' || defaultBot?.id === 'bot_chief';
  const isGroup = room.type === 'group';

  const starterPrompts = isChief
    ? [
        'I need a @coder bot for coding & code review, and @ops for server/Docker tasks',
        'Build a content team: @research for topic research and @writer for drafting docs',
        'Help me design an AI bot team tailored to my daily workflow',
      ]
    : isGroup
      ? [
          'Help split tasks across this group and outline the execution steps',
          'Discuss the best approach and agree on the most efficient work plan',
        ]
      : [
          defaultBot?.name
            ? `Hi ${defaultBot.name}, what can you help with in this workspace?`
            : 'Hi, what can you help with in this workspace?',
          'Help me put together a concise step-by-step work plan',
        ];

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      ref={scrollerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-6 sm:py-6"
    >
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-3.5">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center sm:py-20">
            <BotAvatar
              id={isGroup && !isChief ? room.id : defaultBot?.id ?? room.id}
              name={defaultBot?.name ?? room.title}
              color={defaultBot?.color ?? '#5B8DEF'}
              isChief={isChief}
              isGroup={isGroup && !isChief}
              size={64}
            />
            <h2 className="mt-4 font-display text-[22px] font-semibold text-[#F4F4F4]">
              {isChief ? 'Chief of Staff' : room.type === 'direct' ? defaultBot?.name ?? room.title : room.title}
            </h2>
            <p className="mt-1.5 max-w-[440px] text-[13.5px] leading-[1.6] text-[#8E8E8E]">
              {isChief
                ? 'Your primary assistant — can recruit new bots, install skills & plugins, and coordinate your whole team.'
                : defaultBot?.tagline || 'Send any message to start the conversation.'}
            </p>

            <div className="mt-7 flex w-full max-w-[520px] flex-col gap-2">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onQuickPrompt(prompt)}
                  className="rounded-[14px] border border-[rgba(255,255,255,0.08)] bg-[#161616] px-4 py-2.5 text-left text-[13px] text-[#D4D4D4] transition-colors hover:border-[rgba(255,255,255,0.16)] hover:bg-[#1E1E1E] hover:text-[#F4F4F4]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const replyTarget = msg.replyToMessageId
              ? messagesById.get(msg.replyToMessageId)
              : undefined;
            const replyBot = replyTarget?.botId ? botsById.get(replyTarget.botId) : undefined;
            return (
              <MessageBlock
                key={msg.id}
                message={msg}
                bot={msg.botId ? botsById.get(msg.botId) : undefined}
                botsById={botsById}
                triggeredByBot={
                  msg.triggeredByBotId ? botsById.get(msg.triggeredByBotId) : undefined
                }
                replyToMessage={replyTarget}
                replyToBot={replyBot}
                highlighted={highlightedId === msg.id}
                isGroupRoom={isGroup}
                onSelectBot={onSelectBot}
                onCancelRun={onCancelRun}
                onQuickPrompt={onQuickPrompt}
                onOpenFile={onOpenFile}
                onReply={onReplyMessage}
                onSaveToMemory={onSaveMessageToMemory}
                onOpenMemoryEntry={onOpenMemoryEntry}
                onJumpToMessage={handleJumpToMessage}
              />
            );
          })
        )}
        {activeDelegations.length > 0 && (
          <div className="flex flex-col gap-1 pt-1">
            {activeDelegations.map((item) => {
              const elapsedSec = Math.max(
                0,
                Math.floor((nowMs - Date.parse(item.startedAt)) / 1000)
              );
              return (
                <LiveActivityIndicator
                  key={item.taskId}
                  botPrefix={item.botHandle}
                  label={item.label}
                  elapsedSec={elapsedSec}
                  onClickLabel={
                    onSelectRoom ? () => onSelectRoom(item.taskRoomId) : undefined
                  }
                  onStop={item.runId ? () => onCancelRun(item.runId!) : undefined}
                />
              );
            })}
          </div>
        )}
        {secretRequests.length > 0 && onSubmitSecretRequest && onSkipSecretRequest && (
          <div className="flex flex-col gap-2.5 pt-1">
            {secretRequests.map((req) => (
              <SecretRequestCard
                key={req.id}
                request={req}
                bot={req.botId ? botsById.get(req.botId) : undefined}
                onSubmit={onSubmitSecretRequest}
                onSkip={onSkipSecretRequest}
              />
            ))}
          </div>
        )}
      </div>
    </div>
    {showJump && (
      <button
        type="button"
        onClick={() => scrollToLatest('smooth')}
        className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#1A1A1A] px-3.5 py-1.5 text-[12.5px] font-medium text-[#F4F4F4] shadow-lg transition-colors hover:bg-[#242424]"
      >
        Jump to latest
      </button>
    )}
    </div>
  );
}
