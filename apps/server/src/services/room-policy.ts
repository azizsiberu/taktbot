import type { Room } from '@takt/shared';

type RoomShape = Pick<Room, 'type' | 'defaultBotId' | 'participantBotIds'>;

/**
 * The single bot allowed to speak in a personal/DM room.
 * Group rooms return null so existing mention and auto-relay routing stays in place.
 */
export function personalRoomBotId(room: RoomShape): string | null {
  if (room.type !== 'direct') return null;
  if (room.defaultBotId) return room.defaultBotId;
  return room.participantBotIds[0] ?? null;
}

export function botMayReplyInRoom(room: RoomShape, botId: string): boolean {
  const ownerId = personalRoomBotId(room);
  if (!ownerId) return true;
  return ownerId === botId;
}

/**
 * Personal rooms never auto-relay, even if a stale row still has the flag set.
 * Group rooms keep the stored autoRelay switch.
 */
export function roomAllowsAutoRelay(
  room: Pick<Room, 'type' | 'autoRelay' | 'defaultBotId' | 'participantBotIds'>
): boolean {
  if (room.type !== 'group') return false;
  if (personalRoomBotId(room)) return false;
  return Boolean(room.autoRelay);
}

export function clampDirectRoomFields<T extends RoomShape & { autoRelay: boolean; maxRelayHops: number }>(
  room: T
): T {
  if (room.type !== 'direct') return room;
  const only = room.defaultBotId ?? room.participantBotIds[0] ?? null;
  return {
    ...room,
    defaultBotId: only,
    participantBotIds: only ? [only] : [],
    autoRelay: false,
    maxRelayHops: 0,
  };
}
