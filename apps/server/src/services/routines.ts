import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type {
  Bot,
  Message,
  Routine,
  RoutineTimingMode,
  RoutineTriggerType,
} from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { mapBotRow, mapRoomRow, mapRoutineRow } from '../db/index.js';
import { bots, messages, rooms, routines } from '../db/schema.js';
import type { AgyRunner } from '../runner/agy-runner.js';
import type { StreamHub } from '../runner/stream-hub.js';
import { getPluginRuntimeEnv } from './plugin-connections.js';
import { ensureRoomRead } from './room-reads.js';
import { botMayReplyInRoom, personalRoomBotId } from './room-policy.js';
import { resolveSecretsForBot } from './secrets.js';

export const MIN_ROUTINE_INTERVAL_MINUTES = 5;

function parseEveryExpression(raw: string): number | null {
  const match = /^@every\s+(\d+)\s*([mh])$/i.exec(raw.trim());
  if (!match) return null;
  const amount = Number.parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const minutes = unit === 'h' ? amount * 60 : amount;
  return minutes;
}

function parseCronField(field: string, min: number, max: number): Set<number> {
  const out = new Set<number>();
  const parts = field.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) throw new Error(`Field cron kosong: "${field}"`);
    const [rangePart, stepPart] = trimmed.split('/');
    const step = stepPart ? Number.parseInt(stepPart, 10) : 1;
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`Step cron tidak valid: "${trimmed}"`);
    }

    let start = min;
    let end = max;
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-').map((n) => Number.parseInt(n, 10));
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) {
          throw new Error(`Rentang cron tidak valid: "${trimmed}"`);
        }
        start = a;
        end = b;
      } else {
        const val = Number.parseInt(rangePart, 10);
        if (!Number.isInteger(val) || val < min || val > max) {
          throw new Error(`Nilai cron tidak valid: "${trimmed}"`);
        }
        start = val;
        end = stepPart ? max : val;
      }
    }

    for (let v = start; v <= end; v += step) {
      out.add(v);
    }
  }
  return out;
}

interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
}

function parseCronExpression(expr: string): ParsedCron {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error('Cron harus 5 bagian: menit jam tanggal bulan hari (misal: 0 8 * * *)');
  }
  const minutes = parseCronField(fields[0], 0, 59);
  const hours = parseCronField(fields[1], 0, 23);
  const daysOfMonth = parseCronField(fields[2], 1, 31);
  const months = parseCronField(fields[3], 1, 12);
  const daysOfWeekRaw = parseCronField(fields[4], 0, 7);
  if (daysOfWeekRaw.has(7)) {
    daysOfWeekRaw.add(0);
    daysOfWeekRaw.delete(7);
  }
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek: daysOfWeekRaw,
  };
}

export function validateScheduleExpression(
  triggerType: RoutineTriggerType,
  schedule: string | null | undefined
): string | null {
  if (triggerType === 'webhook') {
    return null;
  }
  const trimmed = (schedule ?? '').trim();
  if (!trimmed) {
    throw new Error('Jadwal wajib diisi (misal: "0 8 * * *" atau "@every 2h")');
  }
  const everyMin = parseEveryExpression(trimmed);
  if (everyMin !== null) {
    if (everyMin < MIN_ROUTINE_INTERVAL_MINUTES) {
      throw new Error(`Jarak minimal routine adalah ${MIN_ROUTINE_INTERVAL_MINUTES} menit`);
    }
    return `@every ${everyMin >= 60 && everyMin % 60 === 0 ? `${everyMin / 60}h` : `${everyMin}m`}`;
  }

  const parsed = parseCronExpression(trimmed);
  // Ensure minimum 5-minute spacing when minute field has multiple values
  const sortedMins = Array.from(parsed.minutes).sort((a, b) => a - b);
  if (sortedMins.length > 1) {
    for (let i = 1; i < sortedMins.length; i++) {
      if (sortedMins[i] - sortedMins[i - 1] < MIN_ROUTINE_INTERVAL_MINUTES) {
        throw new Error(`Jarak minimal antar-eksekusi cron adalah ${MIN_ROUTINE_INTERVAL_MINUTES} menit`);
      }
    }
  }
  return trimmed;
}

export function computeNextRunAt(
  triggerType: RoutineTriggerType,
  schedule: string | null | undefined,
  timingMode: RoutineTimingMode,
  fromDate = new Date()
): string | null {
  if (triggerType !== 'schedule' || !schedule?.trim()) return null;

  const everyMin = parseEveryExpression(schedule);
  let targetMs: number;

  if (everyMin !== null) {
    targetMs = fromDate.getTime() + everyMin * 60_000;
  } else {
    const cron = parseCronExpression(schedule);
    // Search minute-by-minute in local time up to 366 days ahead
    const cursor = new Date(fromDate.getTime());
    cursor.setSeconds(0, 0);
    cursor.setMinutes(cursor.getMinutes() + 1);

    let found: Date | null = null;
    const maxSteps = 366 * 24 * 60;
    for (let i = 0; i < maxSteps; i++) {
      if (
        cron.minutes.has(cursor.getMinutes()) &&
        cron.hours.has(cursor.getHours()) &&
        cron.daysOfMonth.has(cursor.getDate()) &&
        cron.months.has(cursor.getMonth() + 1) &&
        cron.daysOfWeek.has(cursor.getDay())
      ) {
        found = cursor;
        break;
      }
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    if (!found) return null;
    targetMs = found.getTime();
  }

  // Flexible timing adds deterministic-free +/- 2 min jitter, never earlier than +15s from now
  if (timingMode === 'flexible') {
    const jitterMs = Math.round((Math.random() * 4 - 2) * 60_000);
    targetMs = Math.max(fromDate.getTime() + 15_000, targetMs + jitterMs);
  }

  return new Date(targetMs).toISOString();
}

function isSilentReply(contentMd: string): boolean {
  const trimmed = contentMd.trim();
  if (!trimmed) return true;
  return /^(?:\[SILENT\]|NO_OP|SILENT)$/i.test(trimmed);
}

export class RoutineScheduler {
  private readonly db: TaktDb;
  private readonly runner: AgyRunner;
  private readonly streamHub: StreamHub;
  private readonly printTimeout: string;
  private readonly sessionSecret: string;
  private readonly runningIds = new Set<string>();
  private timer: NodeJS.Timeout | null = null;

  constructor(deps: {
    db: TaktDb;
    runner: AgyRunner;
    streamHub: StreamHub;
    printTimeout: string;
    sessionSecret: string;
  }) {
    this.db = deps.db;
    this.runner = deps.runner;
    this.streamHub = deps.streamHub;
    this.printTimeout = deps.printTimeout;
    this.sessionSecret = deps.sessionSecret;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    const nowIso = new Date().toISOString();
    const dueRows = this.db
      .select()
      .from(routines)
      .where(eq(routines.enabled, true))
      .all()
      .map(mapRoutineRow)
      .filter(
        (r) =>
          r.triggerType === 'schedule' &&
          r.nextRunAt !== null &&
          r.nextRunAt <= nowIso &&
          !this.runningIds.has(r.id)
      );

    for (const routine of dueRows) {
      void this.executeRoutine(routine.id, 'schedule');
    }
  }

  private ownPersonalRoomId(botId: string): string | null {
    const preferredId = botId === 'bot_chief' ? 'room_dm_chief' : `room_dm_${botId}`;
    const preferred = this.db
      .select({ id: rooms.id })
      .from(rooms)
      .where(eq(rooms.id, preferredId))
      .get();
    if (preferred) return preferred.id;

    const fallback = this.db
      .select()
      .from(rooms)
      .all()
      .map(mapRoomRow)
      .filter(
        (room) => room.type === 'direct' && !room.parentRoomId && personalRoomBotId(room) === botId
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    return fallback?.id ?? null;
  }

  private resolveTargetRoomId(routine: Routine, bot: Bot): string | null {
    if (routine.reportTarget === 'new_thread') {
      const baseRoomId = routine.roomId || `room_dm_${bot.id}`;
      const baseRow = this.db.select().from(rooms).where(eq(rooms.id, baseRoomId)).get();
      const baseRoom = baseRow ? mapRoomRow(baseRow) : null;
      if (baseRoom && !botMayReplyInRoom(baseRoom, bot.id)) {
        return this.fallbackRoomId(bot.id);
      }
      const rootId = baseRoom ? (baseRoom.parentRoomId ?? baseRoom.id) : null;
      const newId = `room_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const dateLabel = new Date().toLocaleDateString('en-US', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });

      this.db
        .insert(rooms)
        .values({
          id: newId,
          title: `${routine.name} · ${dateLabel}`,
          type: baseRoom?.type ?? 'direct',
          parentRoomId: rootId,
          defaultBotId: baseRoom?.defaultBotId ?? bot.id,
          participantBotIdsJson: JSON.stringify(baseRoom?.participantBotIds ?? [bot.id]),
          autoRelay: baseRoom?.autoRelay ?? false,
          maxRelayHops: baseRoom?.maxRelayHops ?? 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      ensureRoomRead(this.db, newId, now);
      return newId;
    }

    if (routine.roomId) {
      const row = this.db.select().from(rooms).where(eq(rooms.id, routine.roomId)).get();
      if (row) {
        const room = mapRoomRow(row);
        if (!botMayReplyInRoom(room, bot.id)) {
          return this.fallbackRoomId(bot.id);
        }
        return row.id;
      }
    }

    return this.fallbackRoomId(bot.id);
  }

  /**
   * Where a routine reports when its configured room is missing or off-limits:
   * the bot's own personal chat, else #hq if the bot may speak there, else nowhere
   * (the run is then recorded as an undelivered error instead of being dropped silently).
   */
  private fallbackRoomId(botId: string): string | null {
    const ownDm = this.ownPersonalRoomId(botId);
    if (ownDm) return ownDm;

    const hqRow = this.db.select().from(rooms).where(eq(rooms.id, 'room_hq')).get();
    if (hqRow && botMayReplyInRoom(mapRoomRow(hqRow), botId)) return hqRow.id;
    return null;
  }

  async executeRoutine(
    routineId: string,
    source: 'schedule' | 'webhook' | 'manual',
    webhookPayload?: unknown
  ): Promise<{ status: 'ok' | 'silent' | 'error'; messageId?: string; error?: string }> {
    if (this.runningIds.has(routineId)) {
      return { status: 'error', error: 'Routine is already running' };
    }
    const row = this.db.select().from(routines).where(eq(routines.id, routineId)).get();
    if (!row) {
      return { status: 'error', error: 'Routine not found' };
    }

    const routine = mapRoutineRow(row);
    const botRow = this.db.select().from(bots).where(eq(bots.id, routine.botId)).get();
    if (!botRow) {
      return { status: 'error', error: 'Routine bot was not found' };
    }
    const bot = mapBotRow(botRow);

    this.runningIds.add(routineId);
    const startedAt = new Date();
    const startedIso = startedAt.toISOString();

    try {
      const pluginRuntimeEnv = await getPluginRuntimeEnv(this.db, this.runner).catch(
        () => ({} as Record<string, string>)
      );
      const secretEnv = this.sessionSecret
        ? resolveSecretsForBot(this.db, this.sessionSecret, bot.id)
        : {};

      const guardrail = [
        `[Takt Routine Execution: "${routine.name}" | Trigger: ${source} | Fresh isolated session]`,
        '[Routine Guardrails:',
        '- This is a fresh automated session with NO prior chat history — rely on your workspace memory, skills, and connectors.',
        '- NEVER send emails/messages to external people, post publicly, or delete data UNLESS explicitly instructed in the routine prompt below.',
        '- If the prompt asks you to stay quiet when there are no updates/changes, reply ONLY with `[SILENT]` so no message is posted.',
        ']',
      ].join('\n');

      const payloadBlock =
        webhookPayload !== undefined
          ? `\n[Incoming Webhook Payload:\n${JSON.stringify(webhookPayload, null, 2).slice(0, 4000)}\n]`
          : '';

      const fullPrompt = `${guardrail}${payloadBlock}\n\n${routine.prompt}`;
      const runId = `run_rtn_${crypto.randomUUID().slice(0, 8)}`;
      const msgId = `msg_${crypto.randomUUID()}`;
      const postRoomId = this.resolveTargetRoomId(routine, bot);
      const targetRoomId = postRoomId ?? `room_dm_${bot.id}`;

      // Always start a fresh agy session (conversationId: null)
      const result = await this.runner.run({
        runId,
        roomId: targetRoomId,
        messageId: msgId,
        bot,
        prompt: fullPrompt,
        conversationId: null,
        printTimeout: this.printTimeout,
        extraEnv: {
          ...secretEnv,
          ...pluginRuntimeEnv,
          TAKT_BOT_ID: bot.id,
          TAKT_ROOM_ID: targetRoomId,
          TAKT_ROUTINE_ID: routine.id,
        },
        onEvent: () => {
          // Routine runs silently until completion so [SILENT] / muted runs leave no empty bubble
        },
      });

      const finishedIso = new Date().toISOString();
      const silent =
        routine.reportTarget === 'muted' ||
        (result.status === 'done' && isSilentReply(result.contentMd));

      let postedMessageId: string | undefined;
      const postRoom = postRoomId
        ? this.db.select().from(rooms).where(eq(rooms.id, postRoomId)).get()
        : undefined;
      const mayPost = postRoom ? botMayReplyInRoom(mapRoomRow(postRoom), bot.id) : false;
      if (!silent && mayPost && postRoomId && result.contentMd.trim().length > 0) {
        this.db
          .insert(messages)
          .values({
            id: msgId,
            roomId: targetRoomId,
            senderType: 'bot',
            botId: bot.id,
            runId,
            triggeredByBotId: null,
            relayHop: 0,
            contentMd: result.contentMd,
            attachmentsJson: '[]',
            thoughts: result.thoughts,
            tracesJson: JSON.stringify(result.traces),
            segmentsJson: JSON.stringify(result.segments),
            usageJson: result.usage ? JSON.stringify(result.usage) : null,
            durationSeconds:
              result.durationSeconds !== null ? String(result.durationSeconds) : null,
            status: result.status,
            errorMessage: result.errorMessage,
            createdAt: finishedIso,
            completedAt: finishedIso,
          })
          .run();

        this.db
          .update(rooms)
          .set({ updatedAt: finishedIso })
          .where(eq(rooms.id, targetRoomId))
          .run();

        const postedMsg: Message = {
          id: msgId,
          roomId: targetRoomId,
          senderType: 'bot',
          botId: bot.id,
          runId,
          triggeredByBotId: null,
          relayHop: 0,
          contentMd: result.contentMd,
          attachments: [],
          thoughts: result.thoughts,
          traces: result.traces,
          segments: result.segments,
          usage: result.usage,
          durationSeconds: result.durationSeconds,
          status: result.status,
          errorMessage: result.errorMessage,
          createdAt: finishedIso,
          completedAt: finishedIso,
        };

        this.streamHub.publishRoom(targetRoomId, {
          type: 'message.created',
          roomId: targetRoomId,
          message: postedMsg,
          timestamp: finishedIso,
        });
        this.streamHub.publishRoom(targetRoomId, {
          type: 'run.done',
          runId,
          roomId: targetRoomId,
          botId: bot.id,
          messageId: msgId,
          conversationId: result.conversationId,
          contentMd: result.contentMd,
          usage: result.usage,
          durationSeconds: result.durationSeconds,
          status: 'done',
          timestamp: finishedIso,
        });
        postedMessageId = msgId;
      }

      const nextRunAt = routine.enabled
        ? computeNextRunAt(routine.triggerType, routine.schedule, routine.timingMode, new Date())
        : null;

      // A report that had content but no room it was allowed to land in must not vanish quietly.
      const undelivered =
        !silent && !postedMessageId && result.status !== 'error' && result.contentMd.trim().length > 0;
      const status: 'ok' | 'error' | 'silent' = silent
        ? 'silent'
        : result.status === 'error' || undelivered
          ? 'error'
          : 'ok';
      const errorText = undelivered
        ? `Report not delivered: ${bot.name} has no room it is allowed to post in. Pick a group room or the bot's own personal chat as the target.`
        : result.errorMessage;

      this.db
        .update(routines)
        .set({
          lastRunAt: startedIso,
          nextRunAt,
          lastStatus: status,
          lastError: errorText,
          runCount: routine.runCount + 1,
          updatedAt: finishedIso,
        })
        .where(eq(routines.id, routine.id))
        .run();

      return {
        status,
        messageId: postedMessageId,
        error: errorText ?? undefined,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Routine failed to run';
      const nowIso = new Date().toISOString();
      const nextRunAt = routine.enabled
        ? computeNextRunAt(routine.triggerType, routine.schedule, routine.timingMode, new Date())
        : null;
      this.db
        .update(routines)
        .set({
          lastRunAt: startedIso,
          nextRunAt,
          lastStatus: 'error',
          lastError: errMsg,
          runCount: routine.runCount + 1,
          updatedAt: nowIso,
        })
        .where(eq(routines.id, routine.id))
        .run();
      return { status: 'error', error: errMsg };
    } finally {
      this.runningIds.delete(routineId);
    }
  }
}
