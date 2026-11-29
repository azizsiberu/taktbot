import { ArrowRightLeft, Menu, SlidersHorizontal } from 'lucide-react';
import type { Bot, Room } from '@takt/shared';
import { BotAvatar } from './BotAvatar';

interface CanvasHeaderProps {
  room: Room | null;
  botsById: Map<string, Bot>;
  selectedBot: Bot | null;
  inspectorOpen: boolean;
  onOpenMobileMenu: () => void;
  onToggleInspector: () => void;
  onToggleAutoRelay: (room: Room) => void;
}

export function CanvasHeader({
  room,
  botsById,
  selectedBot,
  inspectorOpen,
  onOpenMobileMenu,
  onToggleInspector,
  onToggleAutoRelay,
}: CanvasHeaderProps) {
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
    room?.type === 'group'
      ? `${room.participantBotIds.length} bot`
      : defaultBot?.handle ?? '';

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between px-3 sm:px-5">
      {/* Left: Mobile Menu Button */}
      <div className="flex w-10 items-center sm:w-28">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-[#181818] text-[#D4D4D4] transition-colors hover:bg-[#222222] hover:text-[#F4F4F4] md:hidden"
        >
          <Menu className="h-4 w-4" strokeWidth={1.6} />
        </button>
      </div>

      {/* Center: Floating Grok-Bot-Style Pill */}
      {room && (
        <button
          type="button"
          onClick={onToggleInspector}
          title="Klik untuk buka pengaturan bot & sesi (Cmd/Ctrl + I)"
          className="flex max-w-[230px] items-center gap-2 rounded-full border border-[rgba(255,255,255,0.1)] bg-[#161616] py-1 pr-3.5 pl-1.5 shadow-lg transition-colors hover:border-[rgba(255,255,255,0.2)] hover:bg-[#1C1C1C] sm:max-w-[320px]"
        >
          <BotAvatar
            id={isGroup ? room.id : defaultBot?.id ?? room.id}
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
            <span className="hidden shrink-0 font-mono-tabular text-[11px] text-[#7A7A7A] sm:inline">
              · {subtitle}
            </span>
          )}
        </button>
      )}

      {/* Right: Subtle Relay toggle (groups) + Inspector settings icon */}
      <div className="flex w-auto items-center justify-end gap-1.5 sm:w-28">
        {room && room.type === 'group' && (
          <button
            type="button"
            onClick={() => onToggleAutoRelay(room)}
            title={
              room.autoRelay
                ? 'Kolaborasi otomatis antar-bot aktif (klik untuk matikan)'
                : 'Kolaborasi otomatis antar-bot mati (klik untuk aktifkan)'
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
          title="Pengaturan Bot & Sesi (Cmd/Ctrl + I)"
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
