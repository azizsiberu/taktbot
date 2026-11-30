import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type {
  CreateRoutineInput,
  RoutineReportTarget,
  RoutineTimingMode,
  RoutineTriggerType,
  UpdateRoutineInput,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { mapRoutineRow } from '../db/index.js';
import { bots, rooms, routines } from '../db/schema.js';
import {
  computeNextRunAt,
  type RoutineScheduler,
  validateScheduleExpression,
} from '../services/routines.js';

export function createRoutinesRoutes(deps: {
  db: TaktDb;
  scheduler: RoutineScheduler;
}): Hono {
  const app = new Hono();

  app.get('/', (c) => {
    const rows = deps.db.select().from(routines).orderBy(desc(routines.createdAt)).all();
    return c.json({ routines: rows.map(mapRoutineRow) });
  });

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<CreateRoutineInput>;
    const name = body.name?.trim();
    const botId = body.botId?.trim();
    const prompt = body.prompt?.trim();
    if (!name) return c.json({ error: 'Nama routine wajib diisi' }, 400);
    if (!botId) return c.json({ error: 'Bot wajib dipilih' }, 400);
    if (!prompt) return c.json({ error: 'Prompt routine wajib diisi' }, 400);

    const bot = deps.db.select({ id: bots.id }).from(bots).where(eq(bots.id, botId)).get();
    if (!bot) return c.json({ error: 'Bot tidak ditemukan' }, 404);

    const roomId = body.roomId?.trim() || null;
    if (roomId) {
      const room = deps.db.select({ id: rooms.id }).from(rooms).where(eq(rooms.id, roomId)).get();
      if (!room) return c.json({ error: 'Room tujuan tidak ditemukan' }, 404);
    }

    const triggerType: RoutineTriggerType = body.triggerType === 'webhook' ? 'webhook' : 'schedule';
    const timingMode: RoutineTimingMode = body.timingMode === 'exact' ? 'exact' : 'flexible';
    const reportTarget: RoutineReportTarget =
      body.reportTarget === 'new_thread' || body.reportTarget === 'muted'
        ? body.reportTarget
        : 'room';
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : true;

    let schedule: string | null = null;
    try {
      schedule = validateScheduleExpression(triggerType, body.schedule);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Jadwal tidak valid' }, 400);
    }

    const id = `rtn_${crypto.randomUUID().slice(0, 8)}`;
    const webhookToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    const nextRunAt = enabled
      ? computeNextRunAt(triggerType, schedule, timingMode, new Date())
      : null;

    deps.db
      .insert(routines)
      .values({
        id,
        name,
        botId,
        roomId,
        triggerType,
        schedule,
        timingMode,
        reportTarget,
        prompt,
        enabled,
        webhookToken,
        lastRunAt: null,
        nextRunAt,
        lastStatus: null,
        lastError: null,
        runCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const created = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    return c.json({ routine: created ? mapRoutineRow(created) : null }, 201);
  });

  app.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const existing = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    if (!existing) return c.json({ error: 'Routine tidak ditemukan' }, 404);

    const body = (await c.req.json().catch(() => ({}))) as UpdateRoutineInput;
    const nextName = body.name !== undefined ? body.name.trim() || existing.name : existing.name;
    const nextBotId = body.botId !== undefined ? body.botId.trim() || existing.botId : existing.botId;
    const nextRoomId = body.roomId !== undefined ? body.roomId?.trim() || null : existing.roomId;
    const nextTrigger: RoutineTriggerType =
      body.triggerType !== undefined
        ? body.triggerType === 'webhook'
          ? 'webhook'
          : 'schedule'
        : (existing.triggerType as RoutineTriggerType);
    const nextTiming: RoutineTimingMode =
      body.timingMode !== undefined
        ? body.timingMode === 'exact'
          ? 'exact'
          : 'flexible'
        : (existing.timingMode as RoutineTimingMode);
    const nextReport: RoutineReportTarget =
      body.reportTarget !== undefined
        ? body.reportTarget === 'new_thread' || body.reportTarget === 'muted'
          ? body.reportTarget
          : 'room'
        : (existing.reportTarget as RoutineReportTarget);
    const nextPrompt =
      body.prompt !== undefined ? body.prompt.trim() || existing.prompt : existing.prompt;
    const nextEnabled = body.enabled !== undefined ? Boolean(body.enabled) : Boolean(existing.enabled);

    let nextSchedule: string | null = existing.schedule;
    if (body.schedule !== undefined || body.triggerType !== undefined) {
      try {
        nextSchedule = validateScheduleExpression(
          nextTrigger,
          body.schedule !== undefined ? body.schedule : existing.schedule
        );
      } catch (err) {
        return c.json({ error: err instanceof Error ? err.message : 'Jadwal tidak valid' }, 400);
      }
    }

    const nextRunAt = nextEnabled
      ? computeNextRunAt(nextTrigger, nextSchedule, nextTiming, new Date())
      : null;

    deps.db
      .update(routines)
      .set({
        name: nextName,
        botId: nextBotId,
        roomId: nextRoomId,
        triggerType: nextTrigger,
        schedule: nextSchedule,
        timingMode: nextTiming,
        reportTarget: nextReport,
        prompt: nextPrompt,
        enabled: nextEnabled,
        nextRunAt,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(routines.id, id))
      .run();

    const updated = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    return c.json({ routine: updated ? mapRoutineRow(updated) : null });
  });

  app.delete('/:id', (c) => {
    const id = c.req.param('id');
    const existing = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    if (!existing) return c.json({ error: 'Routine tidak ditemukan' }, 404);
    deps.db.delete(routines).where(eq(routines.id, id)).run();
    return c.json({ deleted: true, id });
  });

  app.post('/:id/run', async (c) => {
    const id = c.req.param('id');
    const existing = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    if (!existing) return c.json({ error: 'Routine tidak ditemukan' }, 404);
    const result = await deps.scheduler.executeRoutine(id, 'manual');
    const refreshed = deps.db.select().from(routines).where(eq(routines.id, id)).get();
    return c.json({
      ...result,
      routine: refreshed ? mapRoutineRow(refreshed) : null,
    });
  });

  return app;
}
