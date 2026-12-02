import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import type { BackgroundJob, Bot } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { mapBackgroundJobRow, mapBotRow } from '../db/index.js';
import { backgroundJobs, bots, rooms } from '../db/schema.js';
import type { StreamHub } from '../runner/stream-hub.js';

export type JobFinishedHandler = (job: BackgroundJob, tailLogs: string) => void;

function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) return;
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      return;
    } catch {
      // Fallback below
    }
  }
  try {
    child.kill('SIGTERM');
  } catch {
    // ignore
  }
  setTimeout(() => {
    if (!child.killed && child.exitCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
  }, 3000).unref();
}

function resolveJobCwd(bot: Bot, requestedCwd?: string | null): string {
  const botRoot = path.resolve(bot.cwd);
  const defaultWorkspace = path.join(botRoot, 'workspace');
  const fallback = fs.existsSync(defaultWorkspace) ? defaultWorkspace : botRoot;

  if (!requestedCwd || !requestedCwd.trim()) {
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }

  const trimmed = requestedCwd.trim();
  const resolved = path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(botRoot, trimmed);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export class JobManager {
  private readonly db: TaktDb;
  private readonly streamHub: StreamHub;
  private readonly activeProcesses = new Map<string, ChildProcess>();
  private readonly canceledJobIds = new Set<string>();
  private readonly reportedJobIds = new Set<string>();
  private onJobFinished: JobFinishedHandler | null = null;

  constructor(deps: { db: TaktDb; streamHub: StreamHub }) {
    this.db = deps.db;
    this.streamHub = deps.streamHub;
  }

  setOnJobFinished(handler: JobFinishedHandler): void {
    this.onJobFinished = handler;
  }

  reconcileStaleJobs(): number {
    const stale = this.db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.status, 'running'))
      .all();

    const nowIso = new Date().toISOString();
    let count = 0;
    for (const row of stale) {
      if (this.activeProcesses.has(row.id)) continue;
      this.db
        .update(backgroundJobs)
        .set({
          status: 'failed',
          finishedAt: nowIso,
        })
        .where(eq(backgroundJobs.id, row.id))
        .run();
      count++;
    }
    return count;
  }

  listJobsForRoom(roomId: string, opts?: { activeOnly?: boolean; limit?: number }): BackgroundJob[] {
    const whereClause = opts?.activeOnly
      ? and(eq(backgroundJobs.roomId, roomId), eq(backgroundJobs.status, 'running'))
      : eq(backgroundJobs.roomId, roomId);

    const rows = this.db
      .select()
      .from(backgroundJobs)
      .where(whereClause)
      .orderBy(desc(backgroundJobs.startedAt))
      .limit(opts?.limit ?? 20)
      .all();

    return rows.map(mapBackgroundJobRow);
  }

  listActiveJobsForBot(roomId: string, botId: string): BackgroundJob[] {
    const rows = this.db
      .select()
      .from(backgroundJobs)
      .where(
        and(
          eq(backgroundJobs.roomId, roomId),
          eq(backgroundJobs.botId, botId),
          eq(backgroundJobs.status, 'running')
        )
      )
      .orderBy(desc(backgroundJobs.startedAt))
      .all();

    return rows.map(mapBackgroundJobRow);
  }

  getJob(jobId: string): BackgroundJob | null {
    const row = this.db.select().from(backgroundJobs).where(eq(backgroundJobs.id, jobId)).get();
    return row ? mapBackgroundJobRow(row) : null;
  }

  readJobLogs(jobId: string, maxLines = 80): string {
    const job = this.getJob(jobId);
    if (!job || !job.logPath || !fs.existsSync(job.logPath)) {
      return '';
    }
    try {
      const stat = fs.statSync(job.logPath);
      // Read at most the last 64KB to avoid loading giant render logs into memory
      const maxBytes = 64 * 1024;
      const start = Math.max(0, stat.size - maxBytes);
      const length = stat.size - start;
      if (length <= 0) return '';
      const fd = fs.openSync(job.logPath, 'r');
      try {
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, start);
        const text = buffer.toString('utf8');
        const lines = text.split(/\r?\n/);
        return lines.slice(-maxLines).join('\n').trim();
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return '';
    }
  }

  startJob(input: {
    roomId: string;
    botId: string;
    label: string;
    command: string;
    cwd?: string | null;
    extraEnv?: Record<string, string>;
  }): BackgroundJob {
    const roomRow = this.db.select().from(rooms).where(eq(rooms.id, input.roomId)).get();
    if (!roomRow) {
      throw new Error(`Room not found: ${input.roomId}`);
    }
    const botRow = this.db.select().from(bots).where(eq(bots.id, input.botId)).get();
    if (!botRow) {
      throw new Error(`Bot not found: ${input.botId}`);
    }
    const command = input.command.trim();
    if (!command) {
      throw new Error('Command is required');
    }

    const bot = mapBotRow(botRow);
    const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
    const jobCwd = resolveJobCwd(bot, input.cwd);
    const logsDir = path.join(path.resolve(bot.cwd), '.takt-jobs');
    fs.mkdirSync(logsDir, { recursive: true });
    const logPath = path.join(logsDir, `${jobId}.log`);
    const startedAt = new Date().toISOString();
    const label = input.label.trim() || command.slice(0, 60);

    const logFd = fs.openSync(logPath, 'a');
    fs.writeSync(logFd, `[takt-job ${jobId}] started at ${startedAt}\n[cwd] ${jobCwd}\n[cmd] ${command}\n\n`);

    const isWin = process.platform === 'win32';
    const shellBin = isWin ? 'powershell.exe' : '/bin/sh';
    const shellArgs = isWin
      ? ['-NoProfile', '-NonInteractive', '-Command', command]
      : ['-lc', command];

    const child = spawn(shellBin, shellArgs, {
      cwd: jobCwd,
      env: { ...process.env, ...(input.extraEnv ?? {}) },
      stdio: ['ignore', logFd, logFd],
      windowsHide: true,
    });

    // Close parent's copy of the FD; child process keeps its own inherited handle
    try {
      fs.closeSync(logFd);
    } catch {
      // ignore
    }

    this.activeProcesses.set(jobId, child);

    this.db
      .insert(backgroundJobs)
      .values({
        id: jobId,
        roomId: input.roomId,
        botId: input.botId,
        label,
        command,
        cwd: jobCwd,
        pid: child.pid ?? null,
        status: 'running',
        logPath,
        exitCode: null,
        followUpNotesJson: '[]',
        startedAt,
        finishedAt: null,
        reportMessageId: null,
      })
      .run();

    const created = this.getJob(jobId)!;
    this.publishJob(created);

    const finalize = (exitCode: number | null, spawnErr?: Error) => {
      this.activeProcesses.delete(jobId);

      if (spawnErr) {
        try {
          fs.appendFileSync(logPath, `\n[takt-job error] ${spawnErr.message}\n`);
        } catch {
          // ignore
        }
      }

      if (this.canceledJobIds.has(jobId)) {
        this.canceledJobIds.delete(jobId);
        return;
      }

      const current = this.getJob(jobId);
      if (!current || current.status !== 'running') {
        return;
      }

      const finishedAt = new Date().toISOString();
      const status = exitCode === 0 ? 'completed' : 'failed';

      this.db
        .update(backgroundJobs)
        .set({
          status,
          exitCode: exitCode ?? -1,
          finishedAt,
        })
        .where(eq(backgroundJobs.id, jobId))
        .run();

      const updated = this.getJob(jobId)!;
      this.publishJob(updated);

      if (!this.reportedJobIds.has(jobId) && !updated.reportMessageId && this.onJobFinished) {
        this.reportedJobIds.add(jobId);
        const tailLogs = this.readJobLogs(jobId, 60);
        try {
          this.onJobFinished(updated, tailLogs);
        } catch (err) {
          console.error(`[takt] failed to trigger auto-report for job ${jobId}:`, err);
        }
      }
    };

    child.on('error', (err) => finalize(-1, err));
    child.on('exit', (code) => finalize(code));

    return created;
  }

  appendFollowUpNote(jobId: string, note: string): BackgroundJob {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`Background job not found: ${jobId}`);
    }
    const clean = note.trim();
    if (!clean) return job;

    const nextNotes = [...job.followUpNotes, clean];
    this.db
      .update(backgroundJobs)
      .set({ followUpNotesJson: JSON.stringify(nextNotes) })
      .where(eq(backgroundJobs.id, jobId))
      .run();

    const updated = this.getJob(jobId)!;
    this.publishJob(updated);
    return updated;
  }

  markReportMessage(jobId: string, messageId: string): void {
    this.db
      .update(backgroundJobs)
      .set({ reportMessageId: messageId })
      .where(eq(backgroundJobs.id, jobId))
      .run();
    const updated = this.getJob(jobId);
    if (updated) {
      this.publishJob(updated);
    }
  }

  cancelJob(jobId: string): BackgroundJob | null {
    const job = this.getJob(jobId);
    if (!job) return null;

    if (job.status !== 'running') {
      return job;
    }

    this.canceledJobIds.add(jobId);
    const child = this.activeProcesses.get(jobId);
    if (child) {
      killProcessTree(child);
      this.activeProcesses.delete(jobId);
    }

    const finishedAt = new Date().toISOString();
    this.db
      .update(backgroundJobs)
      .set({
        status: 'canceled',
        finishedAt,
      })
      .where(eq(backgroundJobs.id, jobId))
      .run();

    try {
      fs.appendFileSync(job.logPath, `\n[takt-job ${jobId}] canceled at ${finishedAt}\n`);
    } catch {
      // ignore
    }

    const updated = this.getJob(jobId)!;
    this.publishJob(updated);
    return updated;
  }

  shutdownAll(): void {
    for (const [jobId, child] of this.activeProcesses.entries()) {
      this.canceledJobIds.add(jobId);
      killProcessTree(child);
    }
    this.activeProcesses.clear();
  }

  private publishJob(job: BackgroundJob): void {
    this.streamHub.publishRoom(job.roomId, {
      type: 'job.updated',
      roomId: job.roomId,
      job,
      timestamp: new Date().toISOString(),
    });
  }
}
