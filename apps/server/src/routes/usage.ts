import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { BotUsageSummary, QuotaBucket, TokenUsage, UsageResponse } from '@takt/shared';
import type { TaktDb } from '../db/index.js';
import { mapBotRow } from '../db/index.js';
import { bots, messages } from '../db/schema.js';
import type { AgyRunner } from '../runner/agy-runner.js';

function runAgyPrintCmd(runner: AgyRunner, prompt: string, timeoutMs = 12_000): Promise<string> {
  return new Promise((resolve) => {
    let stdout = '';
    const child = runner.spawnAgyCommand(['-p', prompt, '--print-timeout', '12s']);

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      resolve('');
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.on('error', () => {
      clearTimeout(timer);
      resolve('');
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? stdout : '');
    });
  });
}

export function parseAgyQuotaOutput(stdout: string): QuotaBucket[] {
  const buckets: QuotaBucket[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split('\t').map((p) => p.trim());
    if (parts.length >= 3) {
      const pctMatch = /(\d+(?:\.\d+)?)\s*%/.exec(parts[2]);
      if (!pctMatch) continue;
      const rawReset = parts[3] && !parts[3].startsWith('1970-01-01') ? parts[3] : null;
      buckets.push({
        family: parts[0],
        window: parts[1],
        remainingPercent: Number(pctMatch[1]),
        resetsAt: rawReset,
      });
    }
  }
  return buckets;
}

export function parseAgyCreditsOutput(stdout: string): number | null {
  for (const rawLine of stdout.split(/\r?\n/)) {
    const parts = rawLine.trim().split('\t').map((p) => p.trim());
    if (parts.length >= 2 && parts[0].toLowerCase().includes('remaining credits')) {
      const n = Number(parts[1].replace(/[^0-9.-]/g, ''));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export function createUsageRoutes(deps: { db: TaktDb; runner: AgyRunner }): Hono {
  const app = new Hono();
  let quotaCache: {
    quotas: QuotaBucket[];
    remainingCredits: number | null;
    fetchedAt: number;
    targetKey: string;
  } | null = null;
  const QUOTA_TTL_MS = 60_000;

  app.get('/', async (c) => {
    const force = c.req.query('refresh') === '1';
    const status = deps.runner.detectStatus();
    const targetKey = `${status.transport}:${status.targetLabel}`;

    // 1. Aggregate local SQLite token usage across all bots
    const allBots = deps.db.select().from(bots).orderBy(asc(bots.createdAt)).all().map(mapBotRow);
    const botMsgRows = deps.db
      .select()
      .from(messages)
      .where(eq(messages.senderType, 'bot'))
      .all();

    const byBotMap = new Map<string, BotUsageSummary>();
    for (const bot of allBots) {
      byBotMap.set(bot.id, {
        botId: bot.id,
        handle: bot.handle,
        name: bot.name,
        color: bot.color,
        model: bot.model,
        runs: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        totalTokens: 0,
      });
    }

    const todayPrefix = new Date().toISOString().slice(0, 10);
    const totals = {
      runs: 0,
      todayRuns: 0,
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      cacheReadTokens: 0,
      totalTokens: 0,
      todayTokens: 0,
    };

    for (const row of botMsgRows) {
      let usage: TokenUsage | null = null;
      if (row.usageJson) {
        try {
          usage = JSON.parse(row.usageJson) as TokenUsage;
        } catch {
          usage = null;
        }
      }
      const isToday = row.createdAt.startsWith(todayPrefix);
      totals.runs += 1;
      if (isToday) totals.todayRuns += 1;

      if (usage) {
        const inp = Number(usage.inputTokens ?? 0);
        const out = Number(usage.outputTokens ?? 0);
        const thk = Number(usage.thinkingTokens ?? 0);
        const cac = Number(usage.cacheReadTokens ?? 0);
        const tot = Number(usage.totalTokens ?? inp + out);

        totals.inputTokens += inp;
        totals.outputTokens += out;
        totals.thinkingTokens += thk;
        totals.cacheReadTokens += cac;
        totals.totalTokens += tot;
        if (isToday) totals.todayTokens += tot;

        if (row.botId && byBotMap.has(row.botId)) {
          const entry = byBotMap.get(row.botId)!;
          entry.runs += 1;
          entry.inputTokens += inp;
          entry.outputTokens += out;
          entry.thinkingTokens += thk;
          entry.cacheReadTokens += cac;
          entry.totalTokens += tot;
        }
      } else if (row.botId && byBotMap.has(row.botId)) {
        byBotMap.get(row.botId)!.runs += 1;
      }
    }

    // 2. Fetch live agy account quota & credits (cached 60s unless ?refresh=1)
    let quotas: QuotaBucket[] = [];
    let remainingCredits: number | null = null;

    if (status.available) {
      if (
        !force &&
        quotaCache &&
        quotaCache.targetKey === targetKey &&
        Date.now() - quotaCache.fetchedAt < QUOTA_TTL_MS
      ) {
        quotas = quotaCache.quotas;
        remainingCredits = quotaCache.remainingCredits;
      } else {
        const [usageOut, creditsOut] = await Promise.all([
          runAgyPrintCmd(deps.runner, '/usage'),
          runAgyPrintCmd(deps.runner, '/credits'),
        ]);
        quotas = parseAgyQuotaOutput(usageOut);
        remainingCredits = parseAgyCreditsOutput(creditsOut);
        quotaCache = { quotas, remainingCredits, fetchedAt: Date.now(), targetKey };
      }
    }

    const byBot = Array.from(byBotMap.values()).sort((a, b) => b.totalTokens - a.totalTokens);

    const payload: UsageResponse = {
      agyAvailable: status.available,
      quotas,
      remainingCredits,
      totals,
      byBot,
      fetchedAt: new Date().toISOString(),
    };
    return c.json(payload);
  });

  return app;
}
