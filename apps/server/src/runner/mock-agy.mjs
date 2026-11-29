#!/usr/bin/env node
/**
 * Simulated `agy` headless NDJSON process for local development & automated tests
 * when the real `agy` CLI binary is not installed in the host environment.
 *
 * Emits the exact wire format documented for `agy -p ... --output-format stream-json`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);

function getFlag(names) {
  for (let i = 0; i < args.length; i++) {
    if (names.includes(args[i]) && i + 1 < args.length) {
      return args[i + 1];
    }
  }
  return null;
}

const prompt = getFlag(['-p', '--print', '--prompt']) ?? '';
const existingConv = getFlag(['--conversation']);
const model = getFlag(['--model']) ?? 'gemini-2.5-pro';
const agent = getFlag(['--agent']) ?? undefined;
const mode = getFlag(['--mode']) ?? 'workspace';
const cwd = process.cwd();
const botSlug = path.basename(cwd);
const conversationId = existingConv || crypto.randomUUID();

let canceled = false;
process.on('SIGTERM', () => {
  canceled = true;
  emit({
    event: 'result',
    result: {
      conversation_id: conversationId,
      status: 'CANCELED',
      response: '',
      duration_seconds: 0.2,
      num_turns: 1,
      usage: {
        input_tokens: 420,
        output_tokens: 0,
        thinking_tokens: 0,
        cache_read_tokens: 0,
        total_tokens: 420,
      },
    },
  });
  process.exit(143);
});

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractUserIntent(rawPrompt) {
  const handoffMarker = 'Handoff message from ';
  const hIdx = rawPrompt.lastIndexOf(handoffMarker);
  if (hIdx !== -1) {
    return rawPrompt.slice(hIdx).trim();
  }
  const marker = 'Current request:';
  const idx = rawPrompt.lastIndexOf(marker);
  if (idx !== -1) {
    return rawPrompt.slice(idx + marker.length).trim();
  }
  return rawPrompt.trim();
}

function readLocalWorkspaceSummary() {
  const skillsDir = path.join(cwd, '.gemini', 'skills');
  const mcpPath = path.join(cwd, '.gemini', 'mcp_config.json');
  let skills = [];
  let mcps = [];
  try {
    if (fs.existsSync(skillsDir)) {
      skills = fs.readdirSync(skillsDir).filter((n) => !n.startsWith('.'));
    }
  } catch {}
  try {
    if (fs.existsSync(mcpPath)) {
      const parsed = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
      mcps = Object.keys(parsed.mcpServers || {});
    }
  } catch {}
  return { skills, mcps };
}

function buildSimulatedResponse(slug, intent, fullPrompt) {
  const cleanIntent = intent || 'status check';
  const lower = cleanIntent.toLowerCase();
  const isGroupRoom = fullPrompt.includes('[Takt Group Room:');
  const isHandoffTurn = fullPrompt.includes('Handoff message from @');
  const wantsRelay =
    isGroupRoom &&
    !isHandoffTurn &&
    /(handoff|relay|kolaborasi|diskusi|oper|koordinasi|minta|collaborate|cek bareng|review bareng)/i.test(
      lower
    );

  const { skills, mcps } = readLocalWorkspaceSummary();

  if (lower.includes('slow-test')) {
    return {
      tools: [
        {
          name: 'run_command',
          parameters: { CommandLine: 'sleep 10' },
          output: 'completed after delay',
          delayMs: 4000,
        },
      ],
      thought: 'Running slow-test simulation to verify live cancellation and SIGTERM propagation.',
      markdown: 'Completed slow test run cleanly.',
    };
  }

  if (slug === 'ops') {
    const replyIntro = isHandoffTurn
      ? 'Received handoff from `@coder`. Verified the deployment & container guardrails:'
      : `Checked infrastructure state for **${cleanIntent}**.`;

    return {
      tools: [
        {
          name: 'run_command',
          parameters: { CommandLine: 'docker compose ps --format json' },
          output: '[{"Name":"takt-server","State":"running","Health":"healthy","MemUsage":"148MiB / 2GiB"}]',
          delayMs: 320,
        },
      ],
      thought: `Checking runtime health and deployment manifest inside ${cwd}.`,
      markdown: [
        replyIntro,
        '',
        '- Container `takt-server` is running non-root (`uid=1001`) with `mem_limit: 2g` and SQLite WAL healthy.',
        '- Process supervisor tracks active PIDs and enforces `--print-timeout 300s`.',
        skills.length || mcps.length
          ? `- Loaded workspace add-ons — Skills: ${skills.map((s) => `\`${s}\``).join(', ') || 'none'} · MCP: ${mcps.map((m) => `\`${m}\``).join(', ') || 'none'}.`
          : '',
        '',
        '```yaml',
        'services:',
        '  takt:',
        '    restart: unless-stopped',
        '    mem_limit: 2g',
        '    security_opt:',
        '      - no-new-privileges:true',
        '```',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  if (slug === 'research') {
    return {
      tools: [
        {
          name: 'grep_search',
          parameters: { Query: cleanIntent.slice(0, 48), SearchPath: './workspace' },
          output: `Loaded skills=[${skills.join(', ')}] mcp=[${mcps.join(', ')}]`,
          delayMs: 280,
        },
      ],
      thought: `Auditing workspace sources in read-only mode to synthesize findings on "${cleanIntent}".`,
      markdown: [
        `### Synthesis — ${cleanIntent}`,
        '',
        '| Dimension | Assessment | Notes |',
        '| :--- | :--- | :--- |',
        '| Isolation | Per-bot workspace | Dedicated `.gemini/skills` & `mcp_config.json` |',
        '| Bot Relay | Bounded auto-handoff | Mentions trigger peer bots up to `maxRelayHops` |',
        '| Streaming | Room SSE + NDJSON | Real-time deltas across parallel & relayed runs |',
        '',
        wantsRelay
          ? '@coder please draft the minimal implementation patch based on this synthesis.'
          : 'Let me know if you want to hand this off to `@coder` or `@ops`.',
      ].join('\n'),
    };
  }

  if (slug === 'writer') {
    return {
      tools: [
        {
          name: 'read_file',
          parameters: { Path: './workspace/README.md' },
          output: '# @writer Workspace\nDedicated working directory managed by Takt.',
          delayMs: 260,
        },
      ],
      thought: `Drafting concise, structured copy for "${cleanIntent}".`,
      markdown: [
        `Drafted notes for **${cleanIntent}**:`,
        '',
        '1. **Context** — Each bot keeps its own `.gemini/skills`, `mcp_config.json`, and persona rules.',
        '2. **Bot-to-Bot Relay** — Mentioning a peer handle in a group room automatically triggers a bounded handoff.',
        '3. **Export** — Download the full thread as Markdown anytime from the Inspector.',
      ].join('\n'),
    };
  }

  // Default @coder or custom bots
  const handoffLine = wantsRelay
    ? '\n\n@ops please verify container memory limits, rollback safety, and healthcheck readiness for this patch.'
    : '';

  return {
    tools: [
      {
        name: 'read_file',
        parameters: { Path: '.gemini/rules/persona.md' },
        output: `Loaded @${slug} rules · skills=[${skills.join(', ')}] · mcp=[${mcps.join(', ')}]`,
        delayMs: 240,
      },
      {
        name: 'grep_search',
        parameters: { Query: cleanIntent.slice(0, 40), SearchPath: './workspace' },
        output: 'workspace/README.md:1: # Workspace ready',
        delayMs: 280,
      },
    ],
    thought: `Inspecting @${slug} workspace (${skills.length} skills, ${mcps.length} MCP servers) for "${cleanIntent}".`,
    markdown: [
      `Processed **${cleanIntent}** inside \`${cwd}\`.`,
      '',
      '```ts',
      'const child = spawn("agy", [',
      '  "-p", prompt,',
      '  "--output-format", "stream-json",',
      '  "--conversation", sessionId,',
      '], { cwd, shell: false });',
      '```',
      '',
      skills.length || mcps.length
        ? `Active workspace extensions: Skills (${skills.map((s) => `\`${s}\``).join(', ') || 'none'}) · MCP (${mcps.map((m) => `\`${m}\``).join(', ') || 'none'}).`
        : 'Workspace ready. Once `agy` is available on your server `PATH`, Takt runs live CLI sessions automatically.',
    ].join('\n') + handoffLine,
  };
}

async function main() {
  const startedAt = Date.now();
  const intent = extractUserIntent(prompt);
  const plan = buildSimulatedResponse(botSlug, intent, prompt);

  emit({
    event: 'init',
    conversation_id: conversationId,
    init: {
      cwd,
      tools: ['read_file', 'grep_search', 'list_dir', 'run_command'],
      permission_mode: mode === 'full' ? 'always-proceed' : 'request-review',
      model,
      agent,
    },
  });

  emit({
    event: 'step_update',
    step_update: {
      conversation_id: conversationId,
      step_index: 0,
      state: 'DONE',
      step_type: 'user_input',
    },
  });

  await sleep(100);
  if (canceled) return;

  if (plan.thought) {
    emit({
      event: 'step_update',
      step_update: {
        conversation_id: conversationId,
        step_index: 1,
        state: 'ACTIVE',
        step_type: 'thought',
        thought_delta: plan.thought,
      },
    });
  }

  let stepIdx = 2;

  // Reply-First opening bubble BEFORE executing tools
  const safeIntent = (intent || 'permintaan kamu').replace(/@([a-zA-Z0-9_-]+)/g, '`@$1`').slice(0, 120);
  const openingReply = `Oke bre, gue lagi kerjain **${safeIntent}** sekarang — pertama gue cek workspace & jalanin ${plan.tools.length} langkah dulu, nanti langsung gue kabarin hasilnya.`;
  emit({
    event: 'step_update',
    step_update: {
      conversation_id: conversationId,
      step_index: stepIdx,
      state: 'DONE',
      step_type: 'agent_response',
      text_delta: openingReply,
    },
  });
  stepIdx += 1;
  await sleep(120);

  for (const tool of plan.tools) {
    if (canceled) return;
    emit({
      event: 'step_update',
      step_update: {
        conversation_id: conversationId,
        step_index: stepIdx,
        state: 'ACTIVE',
        step_type: 'tool',
        tool_name: tool.name,
        tool_info: {
          name: tool.name,
          parameters: tool.parameters,
        },
      },
    });

    await sleep(tool.delayMs);
    if (canceled) return;

    emit({
      event: 'step_update',
      step_update: {
        conversation_id: conversationId,
        step_index: stepIdx,
        state: 'DONE',
        step_type: 'tool',
        tool_name: tool.name,
        duration_seconds: Number((tool.delayMs / 1000).toFixed(2)),
        tool_info: {
          name: tool.name,
          parameters: tool.parameters,
          output: tool.output,
        },
      },
    });
    stepIdx += 1;
  }

  const tokens = plan.markdown.match(/\S+\s*/g) ?? [plan.markdown];
  const chunkSize = 3;
  for (let i = 0; i < tokens.length; i += chunkSize) {
    if (canceled) return;
    const chunk = tokens.slice(i, i + chunkSize).join('');
    const isLast = i + chunkSize >= tokens.length;
    emit({
      event: 'step_update',
      step_update: {
        conversation_id: conversationId,
        step_index: stepIdx,
        state: isLast ? 'DONE' : 'ACTIVE',
        step_type: 'agent_response',
        text_delta: chunk,
      },
    });
    await sleep(28);
  }

  if (canceled) return;
  const durationSeconds = Number(((Date.now() - startedAt) / 1000).toFixed(2));
  const inputTokens = Math.max(480, Math.round(prompt.length * 1.6));
  const outputTokens = Math.max(48, Math.round(plan.markdown.length / 3.8));
  const thinkingTokens = Math.round((plan.thought?.length ?? 0) / 3.5);

  emit({
    event: 'result',
    result: {
      conversation_id: conversationId,
      status: 'SUCCESS',
      response: plan.markdown,
      duration_seconds: durationSeconds,
      num_turns: existingConv ? 2 : 1,
      usage: {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        thinking_tokens: thinkingTokens,
        cache_read_tokens: existingConv ? Math.round(inputTokens * 0.65) : 0,
        total_tokens: inputTokens + outputTokens + thinkingTokens,
      },
    },
  });
}

main().catch((err) => {
  process.stderr.write(String(err) + '\n');
  process.exit(1);
});
