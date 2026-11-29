import type { TokenUsage, ToolTraceItem } from '@takt/shared';

export interface AgyUsageRaw {
  input_tokens?: number;
  output_tokens?: number;
  thinking_tokens?: number;
  cache_read_tokens?: number;
  total_tokens?: number;
}

export interface AgyInitPayload {
  cwd?: string;
  tools?: string[];
  permission_mode?: string;
  model?: string;
  agent?: string;
}

export interface AgyToolInfoRaw {
  name?: string;
  parameters?: Record<string, unknown>;
  output?: string;
  error?: {
    type?: string;
    message?: string;
  };
}

export interface AgyStepUpdatePayload {
  conversation_id?: string;
  step_index?: number;
  state?: 'ACTIVE' | 'DONE' | string;
  step_type?: string;
  tool_name?: string;
  text_delta?: string;
  thought_delta?: string;
  thinking_delta?: string;
  duration_seconds?: number;
  usage?: AgyUsageRaw;
  tool_info?: AgyToolInfoRaw;
}

export interface AgyResultPayload {
  conversation_id?: string;
  status?: string;
  response?: string;
  error?: string;
  duration_seconds?: number;
  num_turns?: number;
  usage?: AgyUsageRaw;
}

export interface AgyRawEvent {
  event?: string;
  conversation_id?: string;
  init?: AgyInitPayload;
  step_update?: AgyStepUpdatePayload;
  result?: AgyResultPayload;
}

export type ParsedAgyAction =
  | {
      kind: 'init';
      conversationId: string | null;
      cwd?: string;
      tools?: string[];
      permissionMode?: string;
      model?: string;
      agent?: string;
    }
  | {
      kind: 'text_delta';
      stepIndex: number;
      delta: string;
      conversationId?: string;
    }
  | {
      kind: 'thought_delta';
      delta: string;
    }
  | {
      kind: 'tool_update';
      stepIndex: number;
      toolName: string;
      state: 'running' | 'done' | 'error';
      parameters?: Record<string, unknown>;
      output?: string;
      error?: { type?: string; message: string };
      durationSeconds?: number;
    }
  | {
      kind: 'result';
      conversationId: string | null;
      status: string;
      response: string;
      error?: string;
      durationSeconds: number | null;
      usage: TokenUsage | null;
    }
  | {
      kind: 'ignore';
    };

export function normalizeUsage(raw?: AgyUsageRaw | null): TokenUsage | null {
  if (!raw) return null;
  return {
    inputTokens: Number(raw.input_tokens ?? 0),
    outputTokens: Number(raw.output_tokens ?? 0),
    thinkingTokens: Number(raw.thinking_tokens ?? 0),
    cacheReadTokens: Number(raw.cache_read_tokens ?? 0),
    totalTokens: Number(raw.total_tokens ?? 0),
  };
}

export function parseAgyStreamLine(line: string): ParsedAgyAction {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'ignore' };

  let parsed: AgyRawEvent;
  try {
    parsed = JSON.parse(trimmed) as AgyRawEvent;
  } catch {
    return { kind: 'ignore' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { kind: 'ignore' };
  }

  if (parsed.event === 'init') {
    const init = parsed.init ?? {};
    return {
      kind: 'init',
      conversationId: parsed.conversation_id ?? null,
      cwd: init.cwd,
      tools: Array.isArray(init.tools) ? init.tools : undefined,
      permissionMode: init.permission_mode,
      model: init.model,
      agent: init.agent,
    };
  }

  if (parsed.event === 'step_update' && parsed.step_update) {
    const step = parsed.step_update;
    const stepType = step.step_type ?? '';

    if (step.thought_delta || step.thinking_delta || stepType === 'thought' || stepType === 'thinking') {
      const delta = step.thought_delta ?? step.thinking_delta ?? step.text_delta ?? '';
      if (delta) {
        return { kind: 'thought_delta', delta };
      }
    }

    if (stepType === 'agent_response' && typeof step.text_delta === 'string' && step.text_delta.length > 0) {
      return {
        kind: 'text_delta',
        stepIndex: typeof step.step_index === 'number' ? step.step_index : 0,
        delta: step.text_delta,
        conversationId: step.conversation_id,
      };
    }

    if (stepType === 'tool' || step.tool_name || step.tool_info) {
      const toolInfo = step.tool_info ?? {};
      const toolName = step.tool_name ?? toolInfo.name ?? 'tool';
      const hasError = Boolean(toolInfo.error?.message);
      const state: 'running' | 'done' | 'error' = hasError
        ? 'error'
        : step.state === 'DONE'
          ? 'done'
          : 'running';

      return {
        kind: 'tool_update',
        stepIndex: typeof step.step_index === 'number' ? step.step_index : 0,
        toolName,
        state,
        parameters: toolInfo.parameters,
        output: toolInfo.output,
        error: toolInfo.error?.message
          ? { type: toolInfo.error.type, message: toolInfo.error.message }
          : undefined,
        durationSeconds: typeof step.duration_seconds === 'number' ? step.duration_seconds : undefined,
      };
    }

    return { kind: 'ignore' };
  }

  if (parsed.event === 'result' && parsed.result) {
    const res = parsed.result;
    return {
      kind: 'result',
      conversationId: res.conversation_id ?? parsed.conversation_id ?? null,
      status: res.status ?? 'SUCCESS',
      response: res.response ?? '',
      error: res.error,
      durationSeconds: typeof res.duration_seconds === 'number' ? res.duration_seconds : null,
      usage: normalizeUsage(res.usage),
    };
  }

  return { kind: 'ignore' };
}

export function upsertToolTrace(
  traces: ToolTraceItem[],
  update: Extract<ParsedAgyAction, { kind: 'tool_update' }>,
  nowIso: string
): { trace: ToolTraceItem; isNew: boolean } {
  const traceId = `step_${update.stepIndex}_${update.toolName}`;
  const existingIdx = traces.findIndex((t) => t.id === traceId);

  if (existingIdx === -1) {
    const created: ToolTraceItem = {
      id: traceId,
      stepIndex: update.stepIndex,
      toolName: update.toolName,
      state: update.state,
      parameters: update.parameters,
      output: update.output,
      error: update.error,
      durationSeconds: update.durationSeconds,
      startedAt: nowIso,
      finishedAt: update.state === 'running' ? undefined : nowIso,
    };
    traces.push(created);
    return { trace: created, isNew: true };
  }

  const prev = traces[existingIdx];
  const merged: ToolTraceItem = {
    ...prev,
    state: update.state,
    parameters: update.parameters ?? prev.parameters,
    output: update.output ?? prev.output,
    error: update.error ?? prev.error,
    durationSeconds: update.durationSeconds ?? prev.durationSeconds,
    finishedAt: update.state === 'running' ? prev.finishedAt : nowIso,
  };
  traces[existingIdx] = merged;
  return { trace: merged, isNew: false };
}
