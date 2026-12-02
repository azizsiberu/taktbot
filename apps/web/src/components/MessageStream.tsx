import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bot, Message, Room, SecretRequest, SecretScope } from '@takt/shared';
import { BotAvatar } from './BotAvatar';
import { MessageBlock } from './MessageBlock';
import { SecretRequestCard } from './SecretRequestCard';

interface MessageStreamProps {
  room: Room | null;
  messages: Message[];
  secretRequests?: SecretRequest[];
  botsById: Map<string, Bot>;
  onSelectBot: (botId: string) => void;
  onCancelRun: (runId: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onOpenFile: (botId: string, fileRef: string, label?: string) => void;
  onReplyMessage: (message: Message) => void;
  onSubmitSecretRequest?: (requestId: string, value: string, scope: SecretScope) => Promise<void>;
  onSkipSecretRequest?: (requestId: string) => Promise<void>;
}

export function MessageStream({
  room,
  messages,
  secretRequests = [],
  botsById,
  onSelectBot,
  onCancelRun,
  onQuickPrompt,
  onOpenFile,
  onReplyMessage,
  onSubmitSecretRequest,
  onSkipSecretRequest,
}: MessageStreamProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const messagesById = useMemo(
    () => new Map(messages.map((m) => [m.id, m])),
    [messages]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [
    messages.length,
    messages[messages.length - 1]?.contentMd,
    messages[messages.length - 1]?.traces.length,
    secretRequests.length,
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
        <p className="text-[13.5px] text-[#666666]">Pilih bot atau grup untuk mulai ngobrol.</p>
      </div>
    );
  }

  const defaultBot = room.defaultBotId ? botsById.get(room.defaultBotId) : undefined;
  const isChief = room.id === 'room_hq' || defaultBot?.id === 'bot_chief';
  const isGroup = room.type === 'group';

  const starterPrompts = isChief
    ? [
        'Aku butuh bot @coder buat ngoding & review kode, dan @ops buat urus server/Docker',
        'Bikinin tim konten: @research buat riset topik dan @writer buat nulis dokumen',
        'Bantu aku rancang susunan tim bot AI yang pas buat kerjaan harianku',
      ]
    : isGroup
      ? [
          'Bantu bagi tugas ke anggota grup ini dan rangkum langkah eksekusinya',
          'Diskusikan pendekatan terbaik lalu tentukan rencana kerja paling efisien',
        ]
      : [
          `Halo ${defaultBot?.name ?? ''}, kamu bisa bantu apa aja di workspace ini?`,
          'Bantu buatkan rencana kerja ringkas langkah demi langkah',
        ];

  return (
    <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-6 sm:py-6">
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
                ? 'Asisten utama kamu — bisa bikin bot baru, pasang skill & plugin, dan koordinasi semua bot lain.'
                : defaultBot?.tagline || 'Tulis pesan apa saja untuk mulai berdiskusi.'}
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
                onJumpToMessage={handleJumpToMessage}
              />
            );
          })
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
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
