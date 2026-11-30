import { and, desc, eq, ne } from 'drizzle-orm';
import type { TaktDb } from '../db/index.js';
import { messages, roomReads, rooms } from '../db/schema.js';

export function ensureRoomRead(db: TaktDb, roomId: string, at = new Date().toISOString()): void {
  const existing = db.select().from(roomReads).where(eq(roomReads.roomId, roomId)).get();
  if (existing) return;
  db.insert(roomReads).values({ roomId, lastReadAt: at }).run();
}

export function backfillRoomReads(db: TaktDb, at = new Date().toISOString()): number {
  const known = new Set(
    db
      .select({ roomId: roomReads.roomId })
      .from(roomReads)
      .all()
      .map((row) => row.roomId)
  );
  const missing = db
    .select({ id: rooms.id })
    .from(rooms)
    .all()
    .filter((row) => !known.has(row.id));
  for (const row of missing) {
    db.insert(roomReads).values({ roomId: row.id, lastReadAt: at }).run();
  }
  return missing.length;
}

export function countRoomUnread(db: TaktDb, roomId: string): number {
  const counts = unreadCountsByRoom(db);
  return counts.get(roomId) ?? 0;
}

export function unreadCountsByRoom(db: TaktDb): Map<string, number> {
  const cursors = new Map(
    db
      .select()
      .from(roomReads)
      .all()
      .map((row) => [row.roomId, row.lastReadAt])
  );
  const rows = db
    .select({
      roomId: messages.roomId,
      createdAt: messages.createdAt,
      status: messages.status,
    })
    .from(messages)
    .where(and(eq(messages.senderType, 'bot'), ne(messages.status, 'canceled')))
    .all();

  const counts = new Map<string, number>();
  for (const row of rows) {
    const cursor = cursors.get(row.roomId) ?? '1970-01-01T00:00:00.000Z';
    if (row.createdAt > cursor) {
      counts.set(row.roomId, (counts.get(row.roomId) ?? 0) + 1);
    }
  }
  return counts;
}

export function markRoomRead(db: TaktDb, roomId: string): string {
  const latest = db
    .select({ createdAt: messages.createdAt })
    .from(messages)
    .where(
      and(
        eq(messages.roomId, roomId),
        eq(messages.senderType, 'bot'),
        ne(messages.status, 'canceled')
      )
    )
    .orderBy(desc(messages.createdAt))
    .limit(1)
    .get();
  const at = latest?.createdAt ?? new Date().toISOString();
  const existing = db.select().from(roomReads).where(eq(roomReads.roomId, roomId)).get();
  if (existing) {
    db.update(roomReads).set({ lastReadAt: at }).where(eq(roomReads.roomId, roomId)).run();
  } else {
    db.insert(roomReads).values({ roomId, lastReadAt: at }).run();
  }
  return at;
}
