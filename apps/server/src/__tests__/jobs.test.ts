import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { BackgroundJob } from '@takt/shared';
import { createDatabase } from '../db/index.js';
import { seedDefaultData } from '../db/seed.js';
import { StreamHub } from '../runner/stream-hub.js';
import { JobManager } from '../services/jobs.js';

function setupEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-jobs-test-'));
  const dbPath = path.join(tmpDir, 'takt.db');
  const botsDir = path.join(tmpDir, 'bots');
  const { db, sqlite } = createDatabase(dbPath);
  seedDefaultData(db, botsDir);
  const streamHub = new StreamHub();
  const jobManager = new JobManager({ db, streamHub });

  return {
    tmpDir,
    db,
    sqlite,
    streamHub,
    jobManager,
    cleanup() {
      jobManager.shutdownAll();
      sqlite.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((r) => setTimeout(r, 40));
  }
}

test('JobManager completes a job, captures logs + followUpNotes, and fires auto-report exactly once', async () => {
  const env = setupEnv();
  try {
    const reports: Array<{ job: BackgroundJob; logs: string }> = [];
    env.jobManager.setOnJobFinished((job, logs) => {
      reports.push({ job, logs });
    });

    const job = env.jobManager.startJob({
      roomId: 'room_hq',
      botId: 'bot_chief',
      label: 'Echo test job',
      command: 'echo hello-background-job',
    });

    env.jobManager.appendFollowUpNote(job.id, 'Use English caption');

    await waitFor(() => reports.length === 1);
    await new Promise((r) => setTimeout(r, 150));

    assert.equal(reports.length, 1);
    assert.equal(reports[0].job.status, 'completed');
    assert.equal(reports[0].job.exitCode, 0);
    assert.match(reports[0].logs, /hello-background-job/);
    assert.deepEqual(reports[0].job.followUpNotes, ['Use English caption']);
  } finally {
    env.cleanup();
  }
});

test('JobManager reports failed jobs once with non-zero exitCode', async () => {
  const env = setupEnv();
  try {
    const reports: Array<{ job: BackgroundJob; logs: string }> = [];
    env.jobManager.setOnJobFinished((job, logs) => {
      reports.push({ job, logs });
    });

    env.jobManager.startJob({
      roomId: 'room_hq',
      botId: 'bot_chief',
      label: 'Failing job',
      command: 'echo boom-error; exit 2',
    });

    await waitFor(() => reports.length === 1);
    assert.equal(reports[0].job.status, 'failed');
    assert.notEqual(reports[0].job.exitCode, 0);
    assert.match(reports[0].logs, /boom-error/);
  } finally {
    env.cleanup();
  }
});

test('JobManager cancelJob stops a running process and suppresses auto-report', async () => {
  const env = setupEnv();
  try {
    const reports: Array<{ job: BackgroundJob; logs: string }> = [];
    env.jobManager.setOnJobFinished((job, logs) => {
      reports.push({ job, logs });
    });

    const sleepCmd =
      process.platform === 'win32' ? 'Start-Sleep -Seconds 30' : 'sleep 30';
    const job = env.jobManager.startJob({
      roomId: 'room_hq',
      botId: 'bot_chief',
      label: 'Long sleep job',
      command: sleepCmd,
    });

    const canceled = env.jobManager.cancelJob(job.id);
    assert.equal(canceled?.status, 'canceled');

    await new Promise((r) => setTimeout(r, 250));
    assert.equal(reports.length, 0);
  } finally {
    env.cleanup();
  }
});
