import crypto from 'node:crypto';
import type { SecretRequest, SecretRequestStatus, SecretScope } from '@takt/shared';
import type { StreamHub } from '../runner/stream-hub.js';

export interface SecretResolution {
  status: SecretRequestStatus;
  name: string;
  filePath?: string;
  hint?: string | null;
}

interface PendingEntry {
  request: SecretRequest;
  filePath?: string;
  waiters: Array<(res: SecretResolution) => void>;
  expireTimer?: NodeJS.Timeout;
  gcTimer?: NodeJS.Timeout;
}

const DEFAULT_TIMEOUT_MS = 240_000; // 4 minutes
const RESOLVED_RETENTION_MS = 10 * 60_000; // keep resolved chips visible for 10 min

/**
 * Coordinates interactive inline secret-input cards between bot MCP tool calls
 * (`takt_request_secret`) and the Takt web UI. Plaintext secret values are never
 * stored here or emitted over SSE.
 */
export class SecretRequestHub {
  private entries = new Map<string, PendingEntry>();
  private readonly streamHub: StreamHub;

  constructor(streamHub: StreamHub) {
    this.streamHub = streamHub;
  }

  createRequest(input: {
    roomId: string;
    botId: string | null;
    name: string;
    title: string;
    description?: string | null;
    placeholder?: string | null;
    scope: SecretScope;
    timeoutMs?: number;
  }): SecretRequest {
    const now = new Date().toISOString();
    const id = `sreq_${crypto.randomUUID().slice(0, 10)}`;
    const request: SecretRequest = {
      id,
      roomId: input.roomId,
      botId: input.botId,
      name: input.name,
      title: input.title,
      description: input.description ?? null,
      placeholder: input.placeholder ?? null,
      scope: input.scope,
      status: 'pending',
      hint: null,
      createdAt: now,
      resolvedAt: null,
    };

    const entry: PendingEntry = {
      request,
      waiters: [],
    };

    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    entry.expireTimer = setTimeout(() => {
      this.resolveExpired(id);
    }, timeoutMs);
    entry.expireTimer.unref?.();

    this.entries.set(id, entry);

    this.streamHub.publishRoom(request.roomId, {
      type: 'secret.request.created',
      roomId: request.roomId,
      request,
      timestamp: now,
    });

    return request;
  }

  getRequest(id: string): SecretRequest | null {
    return this.entries.get(id)?.request ?? null;
  }

  listRequests(roomId?: string): SecretRequest[] {
    const out: SecretRequest[] = [];
    for (const entry of this.entries.values()) {
      if (roomId && entry.request.roomId !== roomId) continue;
      out.push(entry.request);
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  waitForResolution(id: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<SecretResolution> {
    const entry = this.entries.get(id);
    if (!entry) {
      return Promise.resolve({ status: 'expired', name: '' });
    }
    if (entry.request.status !== 'pending') {
      return Promise.resolve({
        status: entry.request.status,
        name: entry.request.name,
        filePath: entry.filePath,
        hint: entry.request.hint,
      });
    }

    return new Promise<SecretResolution>((resolve) => {
      const timer = setTimeout(() => {
        this.resolveExpired(id);
      }, timeoutMs);
      timer.unref?.();

      entry.waiters.push((resolution) => {
        clearTimeout(timer);
        resolve(resolution);
      });
    });
  }

  resolveSaved(
    id: string,
    meta: { hint: string; filePath: string; scope?: SecretScope }
  ): SecretRequest | null {
    const entry = this.entries.get(id);
    if (!entry || entry.request.status !== 'pending') return entry?.request ?? null;

    if (entry.expireTimer) clearTimeout(entry.expireTimer);
    const now = new Date().toISOString();
    entry.request = {
      ...entry.request,
      scope: meta.scope ?? entry.request.scope,
      status: 'saved',
      hint: meta.hint,
      resolvedAt: now,
    };
    entry.filePath = meta.filePath;

    this.finishEntry(entry, {
      status: 'saved',
      name: entry.request.name,
      filePath: meta.filePath,
      hint: meta.hint,
    });
    return entry.request;
  }

  resolveSkipped(id: string): SecretRequest | null {
    const entry = this.entries.get(id);
    if (!entry || entry.request.status !== 'pending') return entry?.request ?? null;

    if (entry.expireTimer) clearTimeout(entry.expireTimer);
    const now = new Date().toISOString();
    entry.request = {
      ...entry.request,
      status: 'skipped',
      resolvedAt: now,
    };

    this.finishEntry(entry, {
      status: 'skipped',
      name: entry.request.name,
    });
    return entry.request;
  }

  private resolveExpired(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.request.status !== 'pending') return;

    const now = new Date().toISOString();
    entry.request = {
      ...entry.request,
      status: 'expired',
      resolvedAt: now,
    };

    this.finishEntry(entry, {
      status: 'expired',
      name: entry.request.name,
    });
  }

  private finishEntry(entry: PendingEntry, resolution: SecretResolution): void {
    const waiters = entry.waiters.splice(0, entry.waiters.length);
    for (const waiter of waiters) {
      try {
        waiter(resolution);
      } catch {
        // ignore
      }
    }

    this.streamHub.publishRoom(entry.request.roomId, {
      type: 'secret.request.resolved',
      roomId: entry.request.roomId,
      request: entry.request,
      timestamp: entry.request.resolvedAt ?? new Date().toISOString(),
    });

    if (entry.gcTimer) clearTimeout(entry.gcTimer);
    entry.gcTimer = setTimeout(() => {
      this.entries.delete(entry.request.id);
    }, RESOLVED_RETENTION_MS);
    entry.gcTimer.unref?.();
  }
}
