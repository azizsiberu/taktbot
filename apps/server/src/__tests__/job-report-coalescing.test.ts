import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { BackgroundJob } from '@takt/shared';
import { createDatabase } from '../db/index.js';
import { bots, messages, rooms } from '../db/schema.js';
import type { AgentRunner, RunExecutionParams, RunExecutionResult } from '../runner/runner.js';
import { SessionQueue } from '../runner/queue.js';
import { StreamHub } from '../runner/stream-hub.js';
import { MessageDispatcher } from '../services/dispatcher.js';
import { JobManager } from '../services/jobs.js';

function cleanupDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    // ignore cleanup races
  }
}

test('MessageDispatcher coalesces back-to-back background job reports into a single queued bubble', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takt-job-coalesce-'));
  const { db, sqlite } = createDatabase(path.join(baseDir, 'takt.db'));
  try {
    const now = new Date().toISOString();
    const botDir = path.join(baseDir, 'bots', 'remotion');
    fs.mkdirSync(botDir, { recursive: true });

    db.insert(bots)
      .values({
        id: 'bot_remotion',
        name: 'Remotion Director',
        handle: '@remotion',
        role: 'Video Director',
        color: '#8B7EC8',
        cwd: botDir,
        model: null,
        permissionMode: 'workspace',
        systemRules: '',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(rooms)
      .values({
        id: 'room_remotion_dm',
        title: 'Remotion Director',
        type: 'direct',
        defaultBotId: 'bot_remotion',
        participantBotIdsJson: JSON.stringify(['bot_remotion']),
        autoRelay: false,
        maxRelayHops: 2,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    let releaseFirstRun!: () => void;
    const firstRunGate = new Promise<void>((resolve) => {
      releaseFirstRun = resolve;
    });
    let firstRunStarted!: () => void;
    const firstRunStartedPromise = new Promise<void>((resolve) => {
      firstRunStarted = resolve;
    });
    const receivedPrompts: string[] = [];

    const stubRunner: AgentRunner = {
      listActiveRuns: () => [],
      cancel: () => false,
      run: async (params: RunExecutionParams): Promise<RunExecutionResult> => {
        receivedPrompts.push(params.prompt);
        if (receivedPrompts.length === 1) {
          firstRunStarted();
          await firstRunGate;
        }
        params.onEvent({
          type: 'run.done',
          runId: params.runId,
          roomId: params.roomId,
          botId: params.bot.id,
          messageId: params.messageId,
          conversationId: 'conv_1',
          contentMd: `Reply #${receivedPrompts.length}`,
          usage: null,
          durationSeconds: 0.1,
          status: 'done',
          timestamp: new Date().toISOString(),
        });
        return {
          conversationId: 'conv_1',
          contentMd: `Reply #${receivedPrompts.length}`,
          thoughts: null,
          traces: [],
          segments: [{ id: 'text_0', kind: 'text', stepIndex: 0, contentMd: `Reply #${receivedPrompts.length}` }],
          usage: null,
          durationSeconds: 0.1,
          status: 'done',
          errorMessage: null,
        };
      },
    };

    const streamHub = new StreamHub();
    const queue = new SessionQueue();
    const jobManager = new JobManager({ db, streamHub });
    const dispatcher = new MessageDispatcher({
      db,
      runner: stubRunner,
      queue,
      streamHub,
      printTimeout: '30s',
      sessionSecret: 'test-session-secret',
      jobManager,
    });

    dispatcher.dispatch('room_remotion_dm', 'Render all 5 scenes');
    await firstRunStartedPromise;

    for (let i = 1; i <= 5; i++) {
      const fakeJob: BackgroundJob = {
        id: `job_${i}`,
        roomId: 'room_remotion_dm',
        botId: 'bot_remotion',
        label: `Render Scene ${i}`,
        command: `npm run render -- --scene=${i}`,
        cwd: botDir,
        pid: null,
        status: 'completed',
        exitCode: 0,
        followUpNotes: [],
        startedAt: now,
        finishedAt: now,
        reportMessageId: null,
      };
      dispatcher.triggerJobReport(fakeJob, `Scene ${i} done`);
    }

    const botMessagesBefore = db
      .select()
      .from(messages)
      .all()
      .filter((m) => m.senderType === 'bot');
    assert.equal(
      botMessagesBefore.length,
      2,
      `Expected 2 bot bubbles (1 running + 1 coalesced queued), got ${botMessagesBefore.length}`
    );

    releaseFirstRun();
    await new Promise((resolve) => setTimeout(resolve, 150));

    assert.equal(receivedPrompts.length, 2);
    for (let i = 1; i <= 5; i++) {
      assert.match(receivedPrompts[1], new RegExp(`Render Scene ${i}`));
    }
  } finally {
    sqlite.close();
    cleanupDir(baseDir);
  }
});
