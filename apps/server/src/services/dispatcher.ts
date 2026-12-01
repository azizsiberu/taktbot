import crypto from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Bot, Message, MessageDelegation, Room, SendMessageResponse, TaktSseEvent } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { mapBotRow, mapMessageRow, mapRoomRow } from '../db/index.js';
import { bots, messages, roomBotSessions, rooms, type RoomAttachmentRow } from '../db/schema.js';
import { botMayReplyInRoom, personalRoomBotId, roomAllowsAutoRelay } from './room-policy.js';
import type { AgyRunner } from '../runner/agy-runner.js';
import type { SessionQueue } from '../runner/queue.js';
import type { StreamHub } from '../runner/stream-hub.js';
import {
  resolveRoomAttachments,
  stageAttachmentsForBot,
  type StagedBotAttachment,
} from './attachments.js';
import { getPluginRuntimeEnv } from './plugin-connections.js';
import { listSecrets, resolveSecretsForBot } from './secrets.js';
import { inspectBotWorkspace } from './workspace.js';

export function stripMarkdownCode(text: string): string {
  // Remove fenced code blocks and inline code spans so code examples don't trigger accidental bot relays
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
}

export function extractMentionedHandles(text: string, ignoreCode = false): string[] {
  const source = ignoreCode ? stripMarkdownCode(text) : text;
  const regex = /(?:^|[\s([{"'])(@[a-zA-Z0-9_-]+)/g;
  const seen = new Set<string>();
  const handles: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    const handle = match[1].toLowerCase();
    if (!seen.has(handle)) {
      seen.add(handle);
      handles.push(handle);
    }
  }
  return handles;
}

const MAX_RELAY_TARGETS = 2;

/** Max depth of a bot -> bot -> bot chain started through explicit delegation (takt_delegate). */
export const MAX_DELEGATION_HOPS = 3;

export class PersonalRoomIsolationError extends Error {
  readonly status = 403;
  constructor() {
    super('Personal chats are isolated to their bot. Other bots cannot post or delegate into this thread.');
    this.name = 'PersonalRoomIsolationError';
  }
}

export class DelegationLimitError extends Error {
  readonly status = 429;
  constructor(limit: number) {
    super(
      `Delegation chain limit reached (${limit} hops). Finish the task yourself or report back to the user instead of delegating again.`
    );
    this.name = 'DelegationLimitError';
  }
}

export function selectAutoRelayTargets(opts: {
  room: Pick<Room, 'type' | 'autoRelay' | 'maxRelayHops' | 'defaultBotId' | 'participantBotIds'>;
  sourceBotId: string;
  triggeredByBotId: string | null;
  responseText: string;
  currentHop: number;
  bots: Bot[];
}): Bot[] {
  if (!roomAllowsAutoRelay(opts.room)) return [];
  if (opts.currentHop >= opts.room.maxRelayHops) return [];

  const mentionedHandles = extractMentionedHandles(opts.responseText, true);
  if (mentionedHandles.length === 0) return [];

  const byHandle = new Map(
    opts.bots.filter((bot) => bot.isActive).map((bot) => [bot.handle.toLowerCase(), bot])
  );
  const relayTargets: Bot[] = [];
  for (const handle of mentionedHandles) {
    const target = byHandle.get(handle);
    if (
      target &&
      target.id !== opts.sourceBotId &&
      target.id !== opts.triggeredByBotId &&
      botMayReplyInRoom(opts.room, target.id)
    ) {
      relayTargets.push(target);
    }
    if (relayTargets.length >= MAX_RELAY_TARGETS) break;
  }
  return relayTargets;
}

function delegationColumns(delegation: MessageDelegation | null | undefined): {
  delegationKind: string | null;
  delegationSourceBotId: string | null;
  delegationTargetBotId: string | null;
  delegationTargetsJson: string | null;
} {
  if (!delegation) {
    return {
      delegationKind: null,
      delegationSourceBotId: null,
      delegationTargetBotId: null,
      delegationTargetsJson: null,
    };
  }
  return {
    delegationKind: delegation.kind,
    delegationSourceBotId: delegation.sourceBotId,
    delegationTargetBotId: delegation.targetBotId,
    delegationTargetsJson: JSON.stringify(delegation.targetBotIds),
  };
}

export interface DispatcherDeps {
  db: TaktDb;
  runner: AgyRunner;
  queue: SessionQueue;
  streamHub: StreamHub;
  printTimeout: string;
  sessionSecret: string;
}

export class MessageDispatcher {
  private readonly db: TaktDb;
  private readonly runner: AgyRunner;
  private readonly queue: SessionQueue;
  private readonly streamHub: StreamHub;
  private readonly printTimeout: string;
  private readonly sessionSecret: string;
  private readonly trackedRuns = new Map<
    string,
    { roomId: string; botId: string; messageId: string }
  >();
  private readonly canceledQueuedRuns = new Set<string>();

  constructor(deps: DispatcherDeps) {
    this.db = deps.db;
    this.runner = deps.runner;
    this.queue = deps.queue;
    this.streamHub = deps.streamHub;
    this.printTimeout = deps.printTimeout;
    this.sessionSecret = deps.sessionSecret;
  }

  /**
   * Reconcile orphaned `queued` / `streaming` messages left behind by a prior
   * process crash/restart or unhandled failure.
   */
  reconcileStaleMessages(roomId?: string): number {
    const activeRunnerIds = new Set(this.runner.listActiveRuns().map((r) => r.runId));
    const whereClause = roomId
      ? and(eq(messages.roomId, roomId), inArray(messages.status, ['queued', 'streaming']))
      : inArray(messages.status, ['queued', 'streaming']);

    const staleRows = this.db.select().from(messages).where(whereClause).all();
    let reconciled = 0;
    const nowIso = new Date().toISOString();

    for (const row of staleRows) {
      const runId = row.runId;
      if (runId && (this.trackedRuns.has(runId) || activeRunnerIds.has(runId))) {
        continue;
      }

      this.db
        .update(messages)
        .set({ status: 'canceled' })
        .where(eq(messages.id, row.id))
        .run();
      reconciled++;

      if (runId) {
        this.streamHub.publish(runId, {
          type: 'run.done',
          runId,
          roomId: row.roomId,
          botId: row.botId ?? '',
          messageId: row.id,
          conversationId: null,
          contentMd: row.contentMd,
          usage: null,
          durationSeconds: null,
          status: 'canceled',
          timestamp: nowIso,
        });
      }
    }

    return reconciled;
  }

  /**
   * Cancel an active, queued, or orphaned run cleanly so the UI never stays stuck loading.
   */
  cancelRun(runId: string): boolean {
    if (this.runner.cancel(runId)) {
      return true;
    }

    const tracked = this.trackedRuns.get(runId);
    if (tracked) {
      this.canceledQueuedRuns.add(runId);
      const nowIso = new Date().toISOString();
      this.db
        .update(messages)
        .set({ status: 'canceled' })
        .where(eq(messages.id, tracked.messageId))
        .run();
      this.streamHub.publish(runId, {
        type: 'run.done',
        runId,
        roomId: tracked.roomId,
        botId: tracked.botId,
        messageId: tracked.messageId,
        conversationId: null,
        contentMd: '',
        usage: null,
        durationSeconds: 0,
        status: 'canceled',
        timestamp: nowIso,
      });
      return true;
    }

    // Fallback: reconcile orphaned DB row matching this runId
    const row = this.db
      .select()
      .from(messages)
      .where(and(eq(messages.runId, runId), inArray(messages.status, ['queued', 'streaming'])))
      .get();

    if (row) {
      this.db
        .update(messages)
        .set({ status: 'canceled' })
        .where(eq(messages.id, row.id))
        .run();
      this.streamHub.publish(runId, {
        type: 'run.done',
        runId,
        roomId: row.roomId,
        botId: row.botId ?? '',
        messageId: row.id,
        conversationId: null,
        contentMd: row.contentMd,
        usage: null,
        durationSeconds: null,
        status: 'canceled',
        timestamp: new Date().toISOString(),
      });
      return true;
    }

    return false;
  }

  resolveTargetBots(room: Room, content: string, explicitTargetIds?: string[]): Bot[] {
    const allBots = this.db
      .select()
      .from(bots)
      .where(eq(bots.isActive, true))
      .all()
      .map(mapBotRow);

    const byHandle = new Map(allBots.map((b) => [b.handle.toLowerCase(), b]));
    const byId = new Map(allBots.map((b) => [b.id, b]));

    // A personal/DM thread belongs to one bot. Mentions, reply targets, and
    // explicit ids must not pull the orchestrator or any other bot into it.
    if (room.type === 'direct') {
      const onlyId = personalRoomBotId(room);
      if (!onlyId) return [];
      const only = byId.get(onlyId);
      return only ? [only] : [];
    }

    const mentionedHandles = extractMentionedHandles(content);
    const mentionedBots: Bot[] = [];
    for (const handle of mentionedHandles) {
      const bot = byHandle.get(handle);
      if (bot) mentionedBots.push(bot);
    }

    if (mentionedBots.length > 0) {
      return mentionedBots;
    }

    if (explicitTargetIds && explicitTargetIds.length > 0) {
      const resolved = explicitTargetIds
        .map((id) => byId.get(id))
        .filter((b): b is Bot => Boolean(b));
      if (resolved.length > 0) return resolved;
    }

    if (room.defaultBotId) {
      const fallback = byId.get(room.defaultBotId);
      if (fallback) return [fallback];
    }

    if (room.participantBotIds.length > 0) {
      const firstParticipant = byId.get(room.participantBotIds[0]);
      if (firstParticipant) return [firstParticipant];
    }

    return allBots.slice(0, 1);
  }

  private getRecentRoomMessages(roomId: string): Message[] {
    return this.db
      .select()
      .from(messages)
      .where(eq(messages.roomId, roomId))
      .orderBy(desc(messages.createdAt))
      .limit(10)
      .all()
      .reverse()
      .map(mapMessageRow);
  }

  private buildPromptWithHabits(opts: {
    room: Room;
    targetBot: Bot;
    promptText: string;
    recentMessages: Message[];
    botLookup: Map<string, Bot>;
    triggeredByBot?: Bot | null;
    replyToMessage?: Message | null;
    stagedAttachments?: StagedBotAttachment[];
    relayHop: number;
  }): string {
    const identityParts = [
      `[Takt Bot Identity: You are ${opts.targetBot.name} (${opts.targetBot.handle}).`,
      opts.targetBot.tagline ? `Role: ${opts.targetBot.tagline}.` : '',
      opts.targetBot.systemRules ? `Persona: ${opts.targetBot.systemRules.replace(/\s+/g, ' ').slice(0, 600)}` : '',
      ']',
    ].filter(Boolean);
    const identityLine = identityParts.join(' ');

    const replyFirstHabit =
      '[Takt Habit — Reply-First: For simple questions about your role or casual chat, answer directly without running unnecessary tools. Whenever a task DOES require running tools/commands/edits/installs, ALWAYS write a brief, friendly 1–2 sentence opening reply FIRST explaining the steps you are about to do, then immediately execute the tools and close with a clear summary. Prefer built-in file tools (list_dir, view_file, grep_search) over shell commands for reading workspace files.]';

    const secretVaultHabit =
      '[Takt Habit — Secret Vault: NEVER ask the user to paste API keys, tokens, or passwords directly in chat. Check `takt_list_secrets` first; if missing, call `takt_request_secret` (with env variable name, short title, and placeholder like `sk-...`) to open a masked secret card in chat. Takt saves it outside your workspace and returns only `{ status, name, filePath }` — read it from `filePath` directly in commands without ever printing, logging, writing it to workspace files, or putting it in chat. If `skipped`, do not insist.]';

    const workspaceToolsLine = (() => {
      const ws = inspectBotWorkspace(opts.targetBot.id, opts.targetBot.cwd);
      const activeMcps = ws.mcpServers.filter((m) => !m.disabled).map((m) => m.name);
      const skillNames = ws.skills.map((s) => s.slug);
      const availableSecretNames = listSecrets(this.db)
        .filter((s) => s.scope === 'all' || s.botIds.includes(opts.targetBot.id))
        .map((s) => s.name);

      const segments = [
        `Permission mode: ${opts.targetBot.permissionMode}`,
        activeMcps.length > 0 ? `MCP servers: ${activeMcps.join(', ')}` : 'MCP servers: none',
        skillNames.length > 0 ? `Skills: ${skillNames.join(', ')}` : '',
        availableSecretNames.length > 0
          ? `Vault env keys already injected: ${availableSecretNames.join(', ')}`
          : '',
        'Deliverables saved under `./workspace/` can be embedded inline via `![caption](workspace/image.png)` or linked as `[file](workspace/file.mp4)` / `[doc.md](workspace/doc.md)` for Takt inline media & Document Viewer.',
      ].filter(Boolean);

      return `[Takt Tools Available: ${segments.join(' | ')}]`;
    })();

    const attachmentsBlock = (() => {
      const items = opts.stagedAttachments ?? [];
      if (items.length === 0) return '';
      const list = items
        .map(
          (item) =>
            `- ${item.name} (${item.kind}, ${item.mimeType}, ${Math.max(1, Math.round(item.sizeBytes / 1024))} KB) -> \`${item.workspaceRelPath}\``
        )
        .join('\n');
      return `[User Attachments staged in your workspace — inspect images, PDFs, audio/video, or code files directly with view_file/read tools:\n${list}\n]`;
    })();

    const replyContextLine = (() => {
      if (!opts.replyToMessage) return '';
      const replySender =
        opts.replyToMessage.senderType === 'user'
          ? 'User'
          : opts.botLookup.get(opts.replyToMessage.botId ?? '')?.handle ?? 'Bot';
      const replySnippet = opts.replyToMessage.contentMd.replace(/\s+/g, ' ').trim().slice(0, 800);
      if (!replySnippet) return '';
      return `[Replying to ${replySender}'s message: "${replySnippet}"]`;
    })();

    const effectivePrompt =
      opts.promptText.trim() ||
      (attachmentsBlock ? 'Tolong lihat dan bantu proses file/gambar yang saya lampirkan.' : '');

    if (opts.room.type !== 'group') {
      return [
        identityLine,
        workspaceToolsLine,
        replyFirstHabit,
        secretVaultHabit,
        '',
        replyContextLine,
        attachmentsBlock,
        effectivePrompt,
      ]
        .filter((line, idx, arr) => !(line === '' && idx > 0 && arr[idx - 1] === ''))
        .join('\n');
    }

    const peerHandles = Array.from(opts.botLookup.values())
      .filter((b) => b.isActive && b.id !== opts.targetBot.id)
      .map((b) => b.handle)
      .join(', ');

    const lines = opts.recentMessages
      .filter((m) => m.status === 'done' && m.contentMd.trim().length > 0)
      .slice(-8)
      .map((m) => {
        const sender =
          m.senderType === 'user'
            ? 'User'
            : opts.botLookup.get(m.botId ?? '')?.handle ?? 'Bot';
        const snippet = m.contentMd.replace(/\s+/g, ' ').slice(0, 420);
        return `- ${sender}: ${snippet}`;
      });

    const parts: string[] = [
      `[Takt Group Room: #${opts.room.title} | You are ${opts.targetBot.handle}]`,
      identityLine,
      workspaceToolsLine,
      replyFirstHabit,
      secretVaultHabit,
    ];

    if (opts.room.autoRelay && peerHandles) {
      parts.push(
        `Peer bots available for handoff: ${peerHandles}. Mention a peer handle (outside code blocks) only if you want them to reply next (hop ${opts.relayHop}/${opts.room.maxRelayHops}).`
      );
    }

    if (lines.length > 0) {
      parts.push('Recent room history for context:');
      parts.push(...lines);
    }

    parts.push('');
    if (replyContextLine) {
      parts.push(replyContextLine);
    }
    if (attachmentsBlock) {
      parts.push(attachmentsBlock);
    }
    if (opts.triggeredByBot) {
      parts.push(`Handoff message from ${opts.triggeredByBot.handle}: ${effectivePrompt}`);
    } else {
      parts.push(`Current request: ${effectivePrompt}`);
    }

    return parts.join('\n');
  }

  private upsertSession(roomId: string, botId: string, conversationId: string | null): void {
    const now = new Date().toISOString();
    const existing = this.db
      .select()
      .from(roomBotSessions)
      .where(and(eq(roomBotSessions.roomId, roomId), eq(roomBotSessions.botId, botId)))
      .get();

    if (existing) {
      this.db
        .update(roomBotSessions)
        .set({
          agyConversationId: conversationId ?? existing.agyConversationId,
          lastActiveAt: now,
        })
        .where(and(eq(roomBotSessions.roomId, roomId), eq(roomBotSessions.botId, botId)))
        .run();
    } else {
      this.db
        .insert(roomBotSessions)
        .values({
          roomId,
          botId,
          agyConversationId: conversationId,
          lastActiveAt: now,
        })
        .run();
    }
  }

  private ensureRoomParticipant(roomId: string, botId: string): void {
    const roomRow = this.db.select().from(rooms).where(eq(rooms.id, roomId)).get();
    if (!roomRow) return;
    const room = mapRoomRow(roomRow);
    if (!botMayReplyInRoom(room, botId)) return;
    if (!room.participantBotIds.includes(botId)) {
      const next = [...room.participantBotIds, botId];
      this.db
        .update(rooms)
        .set({
          participantBotIdsJson: JSON.stringify(next),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(rooms.id, roomId))
        .run();
    }
  }

  private scheduleBotRun(opts: {
    room: Room;
    bot: Bot;
    promptText: string;
    recentMessages: Message[];
    botLookup: Map<string, Bot>;
    triggeredByBot?: Bot | null;
    replyToMessage?: Message | null;
    attachmentRows?: RoomAttachmentRow[];
    relayHop: number;
    delegation?: MessageDelegation | null;
    createdAtIso: string;
  }): { runId: string; botId: string; messageId: string; botMessage: Message } | null {
    if (!botMayReplyInRoom(opts.room, opts.bot.id)) {
      return null;
    }

    const runId = `run_${crypto.randomUUID()}`;
    const botMsgId = `msg_${crypto.randomUUID()}`;
    const delegation = opts.delegation ?? null;

    this.db
      .insert(messages)
      .values({
        id: botMsgId,
        roomId: opts.room.id,
        senderType: 'bot',
        botId: opts.bot.id,
        runId,
        triggeredByBotId: opts.triggeredByBot?.id ?? null,
        relayHop: opts.relayHop,
        ...delegationColumns(delegation),
        contentMd: '',
        thoughts: null,
        tracesJson: '[]',
        segmentsJson: '[]',
        usageJson: null,
        durationSeconds: null,
        status: 'queued',
        errorMessage: null,
        createdAt: opts.createdAtIso,
      })
      .run();

    this.ensureRoomParticipant(opts.room.id, opts.bot.id);

    const botMessage: Message = {
      id: botMsgId,
      roomId: opts.room.id,
      senderType: 'bot',
      botId: opts.bot.id,
      runId,
      triggeredByBotId: opts.triggeredByBot?.id ?? null,
      relayHop: opts.relayHop,
      delegation,
      contentMd: '',
      thoughts: null,
      traces: [],
      segments: [],
      usage: null,
      durationSeconds: null,
      status: 'queued',
      errorMessage: null,
      createdAt: opts.createdAtIso,
    };

    // Broadcast creation to room SSE listeners (critical for live bot-to-bot handoffs!)
    this.streamHub.publishRoom(opts.room.id, {
      type: 'message.created',
      roomId: opts.room.id,
      message: botMessage,
      timestamp: opts.createdAtIso,
    });

    this.streamHub.publish(runId, {
      type: 'run.queued',
      runId,
      roomId: opts.room.id,
      botId: opts.bot.id,
      messageId: botMsgId,
      timestamp: opts.createdAtIso,
    });

    const sessionKey = `${opts.room.id}:${opts.bot.id}`;
    const stagedAttachments = opts.attachmentRows?.length
      ? stageAttachmentsForBot(opts.bot.cwd, opts.attachmentRows)
      : [];
    const promptForBot = this.buildPromptWithHabits({
      room: opts.room,
      targetBot: opts.bot,
      promptText: opts.promptText,
      recentMessages: opts.recentMessages,
      botLookup: opts.botLookup,
      triggeredByBot: opts.triggeredByBot,
      replyToMessage: opts.replyToMessage,
      stagedAttachments,
      relayHop: opts.relayHop,
    });

    this.trackedRuns.set(runId, {
      roomId: opts.room.id,
      botId: opts.bot.id,
      messageId: botMsgId,
    });

    void this.queue.enqueue(sessionKey, async () => {
      try {
        if (this.canceledQueuedRuns.has(runId)) {
          this.db
            .update(messages)
            .set({ status: 'canceled' })
            .where(eq(messages.id, botMsgId))
            .run();
          return;
        }

        const sessionRow = this.db
          .select()
          .from(roomBotSessions)
          .where(and(eq(roomBotSessions.roomId, opts.room.id), eq(roomBotSessions.botId, opts.bot.id)))
          .get();

        this.db
          .update(messages)
          .set({ status: 'streaming' })
          .where(eq(messages.id, botMsgId))
          .run();

        // Auto-refresh expiring OAuth tokens & collect env-delivered plugin tokens (e.g. Gmail/Google Workspace)
        const pluginRuntimeEnv = await getPluginRuntimeEnv(this.db, this.runner).catch(
          () => ({} as Record<string, string>)
        );
        const secretEnv = this.sessionSecret
          ? resolveSecretsForBot(this.db, this.sessionSecret, opts.bot.id)
          : {};

        if (this.canceledQueuedRuns.has(runId)) {
          this.db
            .update(messages)
            .set({ status: 'canceled' })
            .where(eq(messages.id, botMsgId))
            .run();
          return;
        }

        let terminalEvent: TaktSseEvent | null = null;
        const result = await this.runner.run({
          runId,
          roomId: opts.room.id,
          messageId: botMsgId,
          bot: opts.bot,
          prompt: promptForBot,
          conversationId: sessionRow?.agyConversationId ?? null,
          printTimeout: this.printTimeout,
          extraEnv: {
            ...secretEnv,
            ...pluginRuntimeEnv,
            TAKT_BOT_ID: opts.bot.id,
            TAKT_ROOM_ID: opts.room.id,
          },
          onEvent: (event) => {
            if (event.type === 'run.init' && event.conversationId) {
              this.upsertSession(opts.room.id, opts.bot.id, event.conversationId);
            }
            if (event.type === 'run.done' || event.type === 'run.error') {
              terminalEvent = event;
              return;
            }
            this.streamHub.publish(runId, event);
          },
        });

        if (result.conversationId) {
          this.upsertSession(opts.room.id, opts.bot.id, result.conversationId);
        }

        const finishedAt = new Date().toISOString();
        this.db
          .update(messages)
          .set({
            contentMd: result.contentMd,
            thoughts: result.thoughts,
            tracesJson: JSON.stringify(result.traces),
            segmentsJson: JSON.stringify(result.segments),
            usageJson: result.usage ? JSON.stringify(result.usage) : null,
            durationSeconds:
              result.durationSeconds !== null ? String(result.durationSeconds) : null,
            status: result.status,
            errorMessage: result.errorMessage,
            completedAt: result.status === 'canceled' ? null : finishedAt,
          })
          .where(eq(messages.id, botMsgId))
          .run();

        this.db
          .update(rooms)
          .set({ updatedAt: finishedAt })
          .where(eq(rooms.id, opts.room.id))
          .run();

        if (terminalEvent) {
          this.streamHub.publish(runId, {
            ...(terminalEvent as TaktSseEvent),
            timestamp: finishedAt,
          });
        }

        // Bot-to-Bot Auto-Relay: check if this bot explicitly @mentioned another bot in a group room
        if (result.status === 'done' && result.contentMd.trim().length > 0) {
          this.maybeTriggerBotRelay({
            roomId: opts.room.id,
            sourceBot: opts.bot,
            sourceMessageId: botMsgId,
            triggeredByBotId: opts.triggeredByBot?.id ?? null,
            responseText: result.contentMd,
            currentHop: opts.relayHop,
          });
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unexpected execution error';
        const errorAt = new Date().toISOString();
        this.db
          .update(messages)
          .set({
            status: 'error',
            errorMessage: errorMsg,
            completedAt: errorAt,
          })
          .where(eq(messages.id, botMsgId))
          .run();

        this.db
          .update(rooms)
          .set({ updatedAt: errorAt })
          .where(eq(rooms.id, opts.room.id))
          .run();

        this.streamHub.publish(runId, {
          type: 'run.error',
          runId,
          roomId: opts.room.id,
          botId: opts.bot.id,
          messageId: botMsgId,
          error: errorMsg,
          timestamp: errorAt,
        });
      } finally {
        this.trackedRuns.delete(runId);
        this.canceledQueuedRuns.delete(runId);
      }
    });

    return {
      runId,
      botId: opts.bot.id,
      messageId: botMsgId,
      botMessage,
    };
  }

  private persistDelegation(messageId: string, delegation: MessageDelegation): void {
    this.db
      .update(messages)
      .set(delegationColumns(delegation))
      .where(eq(messages.id, messageId))
      .run();

    const row = this.db.select().from(messages).where(eq(messages.id, messageId)).get();
    if (!row) return;
    const message = mapMessageRow(row);
    this.streamHub.publishRoom(message.roomId, {
      type: 'message.updated',
      roomId: message.roomId,
      message,
      timestamp: new Date().toISOString(),
    });
  }

  private maybeTriggerBotRelay(opts: {
    roomId: string;
    sourceBot: Bot;
    sourceMessageId: string;
    triggeredByBotId: string | null;
    responseText: string;
    currentHop: number;
  }): void {
    const freshRoomRow = this.db.select().from(rooms).where(eq(rooms.id, opts.roomId)).get();
    if (!freshRoomRow) return;
    const room = mapRoomRow(freshRoomRow);

    const allBots = this.db
      .select()
      .from(bots)
      .where(eq(bots.isActive, true))
      .all()
      .map(mapBotRow);
    const relayTargets = selectAutoRelayTargets({
      room,
      sourceBotId: opts.sourceBot.id,
      triggeredByBotId: opts.triggeredByBotId,
      responseText: opts.responseText,
      currentHop: opts.currentHop,
      bots: allBots,
    });
    if (relayTargets.length === 0) return;

    this.persistDelegation(opts.sourceMessageId, {
      kind: 'to',
      sourceBotId: opts.sourceBot.id,
      targetBotId: relayTargets[0].id,
      targetBotIds: relayTargets.map((bot) => bot.id),
    });

    const botLookup = new Map(allBots.map((b) => [b.id, b]));
    const recentMessages = this.getRecentRoomMessages(opts.roomId);
    const now = Date.now();
    relayTargets.forEach((targetBot, idx) => {
      this.scheduleBotRun({
        room,
        bot: targetBot,
        promptText: opts.responseText,
        recentMessages,
        botLookup,
        triggeredByBot: opts.sourceBot,
        relayHop: opts.currentHop + 1,
        delegation: {
          kind: 'from',
          sourceBotId: targetBot.id,
          targetBotId: opts.sourceBot.id,
          targetBotIds: [opts.sourceBot.id],
        },
        createdAtIso: new Date(now + idx + 10).toISOString(),
      });
    });
  }

  private resolveDelegationSource(botId?: string | null): Bot | null {
    const id = botId?.trim();
    if (!id) return null;
    const row = this.db.select().from(bots).where(eq(bots.id, id)).get();
    if (!row || !row.isActive) {
      throw new Error('Delegation source bot was not found');
    }
    return mapBotRow(row);
  }

  /**
   * Hop depth of the work the delegating bot is doing right now. If the bot has an
   * active (queued/streaming) bubble, its relayHop tells us how deep in a bot-to-bot
   * chain we already are. A bot that is not mid-run (e.g. a routine) starts at 0.
   */
  private currentHopForBot(botId: string): number {
    const activeRunnerIds = new Set(this.runner.listActiveRuns().map((r) => r.runId));
    const active = this.db
      .select({ relayHop: messages.relayHop, runId: messages.runId })
      .from(messages)
      .where(
        and(
          eq(messages.botId, botId),
          eq(messages.senderType, 'bot'),
          inArray(messages.status, ['queued', 'streaming'])
        )
      )
      .all()
      // Ignore orphaned bubbles left behind by a crash or restart.
      .filter((row) => row.runId && (this.trackedRuns.has(row.runId) || activeRunnerIds.has(row.runId)));
    return active.reduce((max, row) => Math.max(max, Number(row.relayHop ?? 0)), 0);
  }

  dispatch(
    roomId: string,
    content: string,
    explicitTargetIds?: string[],
    replyToMessageId?: string | null,
    attachmentIds?: string[],
    delegationSourceBotId?: string | null,
    options: { botOrigin?: boolean } = {}
  ): SendMessageResponse {
    const roomRow = this.db.select().from(rooms).where(eq(rooms.id, roomId)).get();
    if (!roomRow) {
      throw new Error(`Room "${roomId}" not found`);
    }
    const room = mapRoomRow(roomRow);
    const trimmed = content.trim();
    const { attachments, rows: attachmentRows } = resolveRoomAttachments(
      this.db,
      roomId,
      attachmentIds ?? []
    );
    if (!trimmed && attachments.length === 0) {
      throw new Error('Message content or attachment is required');
    }

    const delegationSource = this.resolveDelegationSource(delegationSourceBotId);
    // botOrigin is derived server-side from the internal bot credential, so a bot
    // cannot slip into a personal chat just by omitting delegationSourceBotId.
    if (room.type === 'direct' && (delegationSource || options.botOrigin)) {
      throw new PersonalRoomIsolationError();
    }

    // Explicit delegations continue the delegating bot's hop count so two bots
    // cannot ping-pong work forever through takt_delegate.
    const delegationHop = delegationSource ? this.currentHopForBot(delegationSource.id) + 1 : 0;
    if (delegationSource && delegationHop > MAX_DELEGATION_HOPS) {
      throw new DelegationLimitError(MAX_DELEGATION_HOPS);
    }

    // Clear any orphaned streaming/queued bubbles in this room before dispatching a new turn
    this.reconcileStaleMessages(roomId);

    // Resolve optional replied-to message within the same room
    let replyToMessage: Message | null = null;
    if (replyToMessageId && replyToMessageId.trim()) {
      const replyRow = this.db
        .select()
        .from(messages)
        .where(and(eq(messages.id, replyToMessageId.trim()), eq(messages.roomId, roomId)))
        .get();
      if (replyRow) {
        replyToMessage = mapMessageRow(replyRow);
      }
    }

    // If user replies directly to a bot message in a group room without @mentioning another bot,
    // auto-route to that replied-to bot!
    const effectiveExplicitTargets =
      explicitTargetIds && explicitTargetIds.length > 0
        ? explicitTargetIds
        : replyToMessage?.senderType === 'bot' && replyToMessage.botId
          ? [replyToMessage.botId]
          : undefined;

    const targetBots = this.resolveTargetBots(room, trimmed, effectiveExplicitTargets);
    if (targetBots.length === 0) {
      throw new Error('No active bots available to handle this message');
    }

    const recentMessages = this.getRecentRoomMessages(roomId);
    const allBots = this.db.select().from(bots).all().map(mapBotRow);
    const botLookup = new Map(allBots.map((b) => [b.id, b]));

    const now = new Date();
    const userMsgId = `msg_${crypto.randomUUID()}`;
    const userCreatedAt = now.toISOString();
    const userDelegation: MessageDelegation | null =
      delegationSource && targetBots.length > 0
        ? {
            kind: 'to',
            sourceBotId: delegationSource.id,
            targetBotId: targetBots[0].id,
            targetBotIds: targetBots.map((bot) => bot.id),
          }
        : null;

    this.db
      .insert(messages)
      .values({
        id: userMsgId,
        roomId,
        senderType: 'user',
        botId: null,
        runId: null,
        triggeredByBotId: null,
        replyToMessageId: replyToMessage?.id ?? null,
        relayHop: delegationHop,
        ...delegationColumns(userDelegation),
        contentMd: trimmed,
        attachmentsJson: JSON.stringify(attachments),
        thoughts: null,
        tracesJson: '[]',
        usageJson: null,
        durationSeconds: null,
        status: 'done',
        errorMessage: null,
        createdAt: userCreatedAt,
      })
      .run();

    this.db
      .update(rooms)
      .set({
        updatedAt: userCreatedAt,
        ...(room.parentRoomId &&
        (room.title === 'New conversation' ||
          // Legacy default title from before the UI was English-only.
          room.title === 'Percakapan baru' ||
          room.title.startsWith('Percakapan baru'))
          ? {
              title: (() => {
                const clean = trimmed
                  .replace(/```[\s\S]*?```/g, '')
                  .replace(/\s+/g, ' ')
                  .trim();
                if (!clean) return 'Attachment';
                return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
              })(),
            }
          : {}),
      })
      .where(eq(rooms.id, roomId))
      .run();

    const userMessage: Message = {
      id: userMsgId,
      roomId,
      senderType: 'user',
      botId: null,
      runId: null,
      triggeredByBotId: null,
      replyToMessageId: replyToMessage?.id ?? null,
      relayHop: delegationHop,
      delegation: userDelegation,
      contentMd: trimmed,
      attachments,
      thoughts: null,
      traces: [],
      segments: [],
      usage: null,
      durationSeconds: null,
      status: 'done',
      errorMessage: null,
      createdAt: userCreatedAt,
    };

    // Publish user message first so Room SSE subscribers always see strict chronological order
    this.streamHub.publishRoom(roomId, {
      type: 'message.created',
      roomId,
      message: userMessage,
      timestamp: userCreatedAt,
    });

    const runs = targetBots
      .map((bot, idx) =>
        this.scheduleBotRun({
          room,
          bot,
          promptText: trimmed,
          recentMessages,
          botLookup,
          triggeredByBot: delegationSource,
          replyToMessage,
          attachmentRows,
          relayHop: delegationHop,
          delegation: delegationSource
            ? {
                kind: 'from',
                sourceBotId: bot.id,
                targetBotId: delegationSource.id,
                targetBotIds: [delegationSource.id],
              }
            : null,
          createdAtIso: new Date(now.getTime() + idx + 1).toISOString(),
        })
      )
      .filter((run): run is NonNullable<typeof run> => run !== null);

    return { userMessage, runs };
  }
}
