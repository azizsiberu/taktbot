import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ActiveRunInfo,
  Bot,
  MessageSegment,
  TaktSseEvent,
  TokenUsage,
  ToolTraceItem,
} from '@takt/shared';
import type { AgyRequestedMode } from '../config.js';
import { parseAgyStreamLine, upsertToolTrace } from './agy-parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOCK_AGY_SCRIPT = path.resolve(__dirname, 'mock-agy.mjs');

export interface AgyBinaryStatus {
  available: boolean;
  version: string | null;
  effectiveMode: 'cli' | 'mock';
  requestedMode: AgyRequestedMode;
}

export interface RunExecutionParams {
  runId: string;
  roomId: string;
  messageId: string;
  bot: Bot;
  prompt: string;
  conversationId: string | null;
  printTimeout: string;
  onEvent: (event: TaktSseEvent) => void;
}

export interface RunExecutionResult {
  conversationId: string | null;
  contentMd: string;
  thoughts: string | null;
  traces: ToolTraceItem[];
  segments: MessageSegment[];
  usage: TokenUsage | null;
  durationSeconds: number | null;
  status: 'done' | 'error' | 'canceled';
  errorMessage: string | null;
}

interface ActiveRunEntry {
  info: ActiveRunInfo;
  child: ChildProcess;
  canceled: boolean;
}

export function buildAgyArgs(opts: {
  prompt: string;
  conversationId: string | null;
  bot: Bot;
  printTimeout: string;
}): string[] {
  const args: string[] = ['-p', opts.prompt, '--output-format', 'stream-json'];

  if (opts.conversationId) {
    args.push('--conversation', opts.conversationId);
  }
  if (opts.bot.agentName && opts.bot.agentName.trim()) {
    args.push('--agent', opts.bot.agentName.trim());
  }
  if (opts.bot.model && opts.bot.model.trim()) {
    args.push('--model', opts.bot.model.trim());
  }
  if (opts.printTimeout && opts.printTimeout !== '0s') {
    args.push('--print-timeout', opts.printTimeout);
  }

  // Map Takt permission policies onto official `agy` CLI flags
  switch (opts.bot.permissionMode) {
    case 'read-only':
      args.push('--mode', 'plan');
      break;
    case 'workspace':
      args.push(
        '--mode',
        'accept-edits',
        '--settings',
        JSON.stringify({ toolPermission: 'always-proceed', allowNonWorkspaceAccess: false })
      );
      break;
    case 'sandbox':
      args.push('--sandbox');
      break;
    case 'full':
      args.push('--dangerously-skip-permissions');
      break;
  }

  return args;
}

export class AgyRunner {
  private readonly agyBin: string;
  private resolvedAgyBin: string;
  private readonly requestedMode: AgyRequestedMode;
  private activeRuns = new Map<string, ActiveRunEntry>();
  private cachedStatus: AgyBinaryStatus | null = null;

  constructor(opts: { agyBin: string; requestedMode: AgyRequestedMode }) {
    this.agyBin = opts.agyBin;
    this.resolvedAgyBin = opts.agyBin;
    this.requestedMode = opts.requestedMode;
  }

  private getCandidateBinaries(): string[] {
    const candidates = [this.agyBin];
    if (this.agyBin === 'agy' || this.agyBin === 'agy.exe') {
      if (process.platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
        candidates.push(path.join(localAppData, 'agy', 'bin', 'agy.exe'));
      } else {
        candidates.push(path.join(os.homedir(), '.local', 'bin', 'agy'));
        candidates.push('/usr/local/bin/agy');
      }
    }
    return Array.from(new Set(candidates));
  }

  detectStatus(force = false): AgyBinaryStatus {
    if (this.cachedStatus && !force) {
      return this.cachedStatus;
    }

    let available = false;
    let version: string | null = null;

    if (this.requestedMode !== 'mock') {
      for (const candidate of this.getCandidateBinaries()) {
        try {
          if (path.isAbsolute(candidate) && !fs.existsSync(candidate)) {
            continue;
          }
          const probe = spawnSync(candidate, ['--version'], {
            encoding: 'utf8',
            timeout: 3000,
            shell: false,
          });
          if (!probe.error && probe.status === 0) {
            available = true;
            this.resolvedAgyBin = candidate;
            version = (probe.stdout || probe.stderr || '').trim().split('\n')[0] || 'installed';
            break;
          }
        } catch {
          // try next candidate
        }
      }
    }

    const effectiveMode: 'cli' | 'mock' =
      this.requestedMode === 'mock'
        ? 'mock'
        : this.requestedMode === 'cli'
          ? 'cli'
          : available
            ? 'cli'
            : 'mock';

    this.cachedStatus = {
      available,
      version,
      effectiveMode,
      requestedMode: this.requestedMode,
    };
    return this.cachedStatus;
  }

  listActiveRuns(): ActiveRunInfo[] {
    return Array.from(this.activeRuns.values()).map((entry) => ({ ...entry.info }));
  }

  getResolvedBinary(): string {
    this.detectStatus();
    return this.resolvedAgyBin;
  }

  cancel(runId: string): boolean {
    const entry = this.activeRuns.get(runId);
    if (!entry) return false;

    entry.canceled = true;
    const child = entry.child;

    try {
      child.kill('SIGTERM');
    } catch {
      // process may already have exited
    }

    const forceTimer = setTimeout(() => {
      if (!child.killed && child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 3000);
    forceTimer.unref?.();

    return true;
  }

  async run(params: RunExecutionParams): Promise<RunExecutionResult> {
    const status = this.detectStatus();
    const cliArgs = buildAgyArgs({
      prompt: params.prompt,
      conversationId: params.conversationId,
      bot: params.bot,
      printTimeout: params.printTimeout,
    });

    const cwd = params.bot.cwd;
    if (!fs.existsSync(cwd)) {
      fs.mkdirSync(cwd, { recursive: true });
    }

    const command = status.effectiveMode === 'mock' ? process.execPath : this.resolvedAgyBin;
    const spawnArgs = status.effectiveMode === 'mock' ? [MOCK_AGY_SCRIPT, ...cliArgs] : cliArgs;

    const startedAt = Date.now();
    const startedAtIso = new Date(startedAt).toISOString();

    return new Promise<RunExecutionResult>((resolve) => {
      let child: ChildProcess;
      try {
        // Never use shell: true to prevent command injection
        child = spawn(command, spawnArgs, {
          cwd,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: process.env,
        });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        params.onEvent({
          type: 'run.error',
          runId: params.runId,
          roomId: params.roomId,
          botId: params.bot.id,
          messageId: params.messageId,
          error: errorMsg,
          timestamp: new Date().toISOString(),
        });
        resolve({
          conversationId: params.conversationId,
          contentMd: '',
          thoughts: null,
          traces: [],
          segments: [],
          usage: null,
          durationSeconds: 0,
          status: 'error',
          errorMessage: errorMsg,
        });
        return;
      }

      const entry: ActiveRunEntry = {
        info: {
          runId: params.runId,
          roomId: params.roomId,
          botId: params.bot.id,
          messageId: params.messageId,
          pid: child.pid ?? null,
          status: 'running',
          startedAt: startedAtIso,
        },
        child,
        canceled: false,
      };
      this.activeRuns.set(params.runId, entry);

      let stdoutBuffer = '';
      let stderrBuffer = '';
      let conversationId: string | null = params.conversationId;
      let contentMd = '';
      let lastTextStepIndex: number | null = null;
      let thoughts = '';
      const traces: ToolTraceItem[] = [];
      const segments: MessageSegment[] = [];
      let usage: TokenUsage | null = null;
      let durationSeconds: number | null = null;
      let terminalStatus: 'done' | 'error' | 'canceled' | null = null;
      let terminalError: string | null = null;
      let emittedInit = false;

      const handleLine = (line: string) => {
        const action = parseAgyStreamLine(line);
        const nowIso = new Date().toISOString();

        switch (action.kind) {
          case 'init': {
            if (action.conversationId) {
              conversationId = action.conversationId;
            }
            emittedInit = true;
            params.onEvent({
              type: 'run.init',
              runId: params.runId,
              roomId: params.roomId,
              botId: params.bot.id,
              messageId: params.messageId,
              conversationId,
              pid: child.pid ?? null,
              model: action.model ?? params.bot.model ?? undefined,
              permissionMode: action.permissionMode,
              cwd: action.cwd ?? cwd,
              tools: action.tools,
              timestamp: nowIso,
            });
            break;
          }

          case 'thought_delta': {
            thoughts += action.delta;
            params.onEvent({
              type: 'thought.delta',
              runId: params.runId,
              roomId: params.roomId,
              messageId: params.messageId,
              delta: action.delta,
              timestamp: nowIso,
            });
            break;
          }

          case 'text_delta': {
            if (action.conversationId && !conversationId) {
              conversationId = action.conversationId;
            }
            if (
              lastTextStepIndex !== null &&
              lastTextStepIndex !== action.stepIndex &&
              contentMd.trim().length > 0 &&
              !contentMd.endsWith('\n\n')
            ) {
              contentMd += '\n\n';
            }
            lastTextStepIndex = action.stepIndex;
            contentMd += action.delta;

            const segId = `text_${action.stepIndex}`;
            const existingSeg = segments.find(
              (s): s is Extract<MessageSegment, { kind: 'text' }> =>
                s.kind === 'text' && s.id === segId
            );
            if (existingSeg) {
              existingSeg.contentMd += action.delta;
            } else {
              segments.push({
                id: segId,
                kind: 'text',
                stepIndex: action.stepIndex,
                contentMd: action.delta,
              });
            }

            params.onEvent({
              type: 'message.delta',
              runId: params.runId,
              roomId: params.roomId,
              messageId: params.messageId,
              stepIndex: action.stepIndex,
              delta: action.delta,
              timestamp: nowIso,
            });
            break;
          }

          case 'tool_update': {
            const { trace, isNew } = upsertToolTrace(traces, action, nowIso);
            const toolSegId = `tool_${trace.id}`;
            if (!segments.some((s) => s.id === toolSegId)) {
              segments.push({
                id: toolSegId,
                kind: 'tool',
                traceId: trace.id,
              });
            }
            params.onEvent({
              type: trace.state === 'running' && isNew ? 'tool.start' : trace.state === 'running' ? 'tool.start' : 'tool.end',
              runId: params.runId,
              roomId: params.roomId,
              messageId: params.messageId,
              trace,
              timestamp: nowIso,
            });
            break;
          }

          case 'result': {
            if (action.conversationId) {
              conversationId = action.conversationId;
            }
            if (action.usage) {
              usage = action.usage;
            }
            if (action.durationSeconds !== null) {
              durationSeconds = action.durationSeconds;
            }
            if (action.response && !contentMd) {
              contentMd = action.response;
              if (!segments.some((s) => s.kind === 'text')) {
                segments.push({
                  id: 'text_final',
                  kind: 'text',
                  stepIndex: 999,
                  contentMd: action.response,
                });
              }
            }

            if (action.status === 'CANCELED' || action.status === 'INTERRUPTED') {
              terminalStatus = 'canceled';
            } else if (action.status === 'ERROR' || action.error) {
              terminalStatus = 'error';
              terminalError = action.error ?? `agy exited with status ${action.status}`;
            } else {
              terminalStatus = 'done';
            }
            break;
          }

          case 'ignore':
            break;
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        stdoutBuffer += chunk.toString('utf8');
        let newlineIdx: number;
        while ((newlineIdx = stdoutBuffer.indexOf('\n')) !== -1) {
          const line = stdoutBuffer.slice(0, newlineIdx);
          stdoutBuffer = stdoutBuffer.slice(newlineIdx + 1);
          handleLine(line);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderrBuffer += chunk.toString('utf8');
      });

      let settled = false;
      const finish = (code: number | null, signal: NodeJS.Signals | null, spawnErr?: Error) => {
        if (settled) return;
        settled = true;
        this.activeRuns.delete(params.runId);

        if (stdoutBuffer.trim()) {
          handleLine(stdoutBuffer);
          stdoutBuffer = '';
        }

        const elapsed = Number(((Date.now() - startedAt) / 1000).toFixed(2));
        const finalDuration = durationSeconds ?? elapsed;
        const nowIso = new Date().toISOString();

        if (!emittedInit && !spawnErr) {
          params.onEvent({
            type: 'run.init',
            runId: params.runId,
            roomId: params.roomId,
            botId: params.bot.id,
            messageId: params.messageId,
            conversationId,
            pid: child.pid ?? null,
            timestamp: nowIso,
          });
        }

        if (spawnErr) {
          const friendly =
            (spawnErr as NodeJS.ErrnoException).code === 'ENOENT'
              ? `Binary "${this.agyBin}" was not found on PATH. Install Antigravity CLI or set TAKT_AGY_MODE=auto for local simulation.`
              : spawnErr.message;
          params.onEvent({
            type: 'run.error',
            runId: params.runId,
            roomId: params.roomId,
            botId: params.bot.id,
            messageId: params.messageId,
            error: friendly,
            stderr: stderrBuffer.trim() || undefined,
            timestamp: nowIso,
          });
          resolve({
            conversationId,
            contentMd,
            thoughts: thoughts || null,
            traces,
            segments,
            usage,
            durationSeconds: finalDuration,
            status: 'error',
            errorMessage: friendly,
          });
          return;
        }

        if (entry.canceled || terminalStatus === 'canceled' || signal === 'SIGTERM' || signal === 'SIGKILL') {
          params.onEvent({
            type: 'run.done',
            runId: params.runId,
            roomId: params.roomId,
            botId: params.bot.id,
            messageId: params.messageId,
            conversationId,
            contentMd,
            usage,
            durationSeconds: finalDuration,
            status: 'canceled',
            timestamp: nowIso,
          });
          resolve({
            conversationId,
            contentMd,
            thoughts: thoughts || null,
            traces,
            segments,
            usage,
            durationSeconds: finalDuration,
            status: 'canceled',
            errorMessage: null,
          });
          return;
        }

        if (terminalStatus === 'error' || (code !== null && code !== 0)) {
          const errMsg =
            terminalError ||
            stderrBuffer.trim() ||
            `agy process exited with code ${code}`;
          params.onEvent({
            type: 'run.error',
            runId: params.runId,
            roomId: params.roomId,
            botId: params.bot.id,
            messageId: params.messageId,
            error: errMsg,
            stderr: stderrBuffer.trim() || undefined,
            timestamp: nowIso,
          });
          resolve({
            conversationId,
            contentMd,
            thoughts: thoughts || null,
            traces,
            segments,
            usage,
            durationSeconds: finalDuration,
            status: 'error',
            errorMessage: errMsg,
          });
          return;
        }

        params.onEvent({
          type: 'run.done',
          runId: params.runId,
          roomId: params.roomId,
          botId: params.bot.id,
          messageId: params.messageId,
          conversationId,
          contentMd,
          usage,
          durationSeconds: finalDuration,
          status: 'done',
          timestamp: nowIso,
        });

        resolve({
          conversationId,
          contentMd,
          thoughts: thoughts || null,
          traces,
          segments,
          usage,
          durationSeconds: finalDuration,
          status: 'done',
          errorMessage: null,
        });
      };

      child.on('error', (err) => finish(null, null, err));
      child.on('close', (code, signal) => finish(code, signal));
    });
  }
}
