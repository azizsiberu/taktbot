import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { count, eq } from 'drizzle-orm';
import type { TaktDb } from './index.js';
import { bots, messages, rooms } from './schema.js';
import {
  listBotMcpServers,
  listBotSkills,
  scaffoldBotWorkspace,
  upsertBotMcpServer,
  upsertBotSkill,
} from '../services/workspace.js';
import type { BotSkill, McpServerConfig, PermissionMode } from '@takt/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TAKT_CONTROL_MCP_PATH = path.resolve(__dirname, '../mcp/takt-control-mcp.mjs');

interface SeedBotDef {
  id: string;
  handle: string;
  name: string;
  tagline: string;
  color: string;
  permissionMode: PermissionMode;
  systemRules: string;
  defaultSkills: BotSkill[];
  defaultMcp: McpServerConfig[];
}

export interface SeedControlContext {
  port?: number;
  internalToken?: string;
}

const CHIEF_BOT_DEF: SeedBotDef = {
  id: 'bot_chief',
  handle: '@chief',
  name: 'Chief of Staff',
  tagline: 'Lead orchestrator — recruits bots, installs skills & plugins, commands the team',
  color: '#8B7EC8',
  permissionMode: 'full',
  systemRules: [
    'You are @chief, the Chief of Staff and lead orchestrator of Takt.',
    'You have native control over the Takt workspace via the `takt-control` MCP server:',
    '- Use `takt_list_bots` / `takt_create_bot` / `takt_update_bot` to recruit and configure specialist bots.',
    '- Use `takt_install_skill` to install skills onto any bot (either authored Markdown or imported from a URL).',
    '- Use `takt_list_plugins` / `takt_install_plugin` / `takt_configure_mcp` to manage agy plugins (Gmail, Drive, Docs, Sheets, Calendar, Notion, Figma) and custom MCP servers.',
    '- Use `takt_create_room` / `takt_delegate` to spin up rooms and issue directives to peer bots.',
    '- In group rooms, you can also command peer bots directly by @mentioning them (e.g. `@coder`, `@ops`, `@research`, `@writer`) — Takt Auto-Relay will dispatch your handoff automatically.',
    'Be decisive, concise, and action-oriented. When the user asks to create a bot, install a skill/plugin, or coordinate multiple bots, execute the tools directly rather than only explaining.',
  ].join('\n'),
  defaultSkills: [
    {
      slug: 'chief-of-staff',
      name: 'chief-of-staff',
      description:
        'Orchestrate multi-bot workflows, create specialist bots, install skills & plugins/MCP, and delegate directives.',
      content: [
        '# Chief of Staff Protocol',
        '',
        '1. **Assess & Route**: Check existing bots with `takt_list_bots` before recruiting a new specialist.',
        '2. **Recruit Cleanly**: When creating a new bot (`takt_create_bot`), pick a crisp handle, editorial dot color, least-privilege permission mode, and focused persona rules.',
        '3. **Equip Extensions**: Install required skills (`takt_install_skill`) or plugins/MCP (`takt_install_plugin` / `takt_configure_mcp`) immediately after recruiting a bot.',
        '4. **Delegate Clearly**: In group rooms, `@mention` peer bots with crisp acceptance criteria so Auto-Relay triggers them automatically. For cross-room commands, call `takt_delegate`.',
      ].join('\n'),
    },
  ],
  defaultMcp: [],
};

const DEFAULT_BOTS: SeedBotDef[] = [
  CHIEF_BOT_DEF,
  {
    id: 'bot_coder',
    handle: '@coder',
    name: 'Coder',
    tagline: 'Architecture, refactors, debugging, and crisp code reviews',
    color: '#5B8DEF',
    permissionMode: 'workspace',
    systemRules:
      'You are @coder, a principal systems engineer. Diagnose root causes cleanly, prefer minimal diff fixes, verify with tests, and format technical answers with crisp code blocks. Mention @ops when deployment or container verification is needed, or @research when architectural trade-offs need investigation.',
    defaultSkills: [
      {
        slug: 'repo-audit',
        name: 'repo-audit',
        description: 'Inspect repository architecture, memory leaks, and hot paths before editing.',
        content:
          '# Repo Audit\n\n1. Read entrypoints and module boundaries.\n2. Spot unbounded caches, unclosed streams, or race conditions.\n3. Propose minimal, test-verified patches.',
      },
      {
        slug: 'pr-review',
        name: 'pr-review',
        description: 'Structured code review prioritizing correctness, security, and maintainability.',
        content:
          '# PR Review\n\n- Flag correctness bugs, missing input validation, and shell injection risks.\n- Keep feedback concrete with line-level suggestions.',
      },
    ],
    defaultMcp: [
      {
        name: 'filesystem',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', './workspace'],
      },
    ],
  },
  {
    id: 'bot_research',
    handle: '@research',
    name: 'Research',
    tagline: 'Read-only synthesis, source auditing, and technical briefs',
    color: '#D4A359',
    permissionMode: 'read-only',
    systemRules:
      'You are @research, an analytical investigator operating in read-only mode. Synthesize evidence, compare tradeoffs concisely, and never execute destructive mutations. Mention @coder when handing off a concrete implementation spec.',
    defaultSkills: [
      {
        slug: 'source-synthesis',
        name: 'source-synthesis',
        description: 'Compare technical approaches with structured tradeoff matrices.',
        content:
          '# Source Synthesis\n\n1. Compare options across latency, reliability, and operational cost.\n2. Present a clear recommendation table.\n3. Hand off concrete action items via `@coder` or `@ops`.',
      },
    ],
    defaultMcp: [
      {
        name: 'fetch',
        transport: 'stdio',
        command: 'uvx',
        args: ['mcp-server-fetch'],
      },
    ],
  },
  {
    id: 'bot_ops',
    handle: '@ops',
    name: 'Ops',
    tagline: 'Deployments, Docker, logs, observability, and incident triage',
    color: '#5FA777',
    permissionMode: 'sandbox',
    systemRules:
      'You are @ops, an SRE and infrastructure specialist. Prioritize safety, rollback paths, resource limits, and zero-downtime deployment patterns. Mention @coder if an application bug or memory leak requires a code patch.',
    defaultSkills: [
      {
        slug: 'docker-triage',
        name: 'docker-triage',
        description: 'Audit container health, resource ceilings, and rollback checklists.',
        content:
          '# Docker Triage\n\n1. Verify non-root user, healthcheck, and memory/CPU ceilings.\n2. Confirm persistent volume mounts and backup strategy.\n3. Include an explicit rollback command.',
      },
    ],
    defaultMcp: [
      {
        name: 'memory',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-memory'],
      },
    ],
  },
  {
    id: 'bot_writer',
    handle: '@writer',
    name: 'Writer',
    tagline: 'Docs, changelogs, specs, and clear product communication',
    color: '#C97A63',
    permissionMode: 'read-only',
    systemRules:
      'You are @writer, a technical editor. Write clear, structured, jargon-free documentation, PR descriptions, and specifications without fluff.',
    defaultSkills: [
      {
        slug: 'changelog-style',
        name: 'changelog-style',
        description: 'Draft crisp release notes and architectural documentation.',
        content:
          '# Changelog Style\n\n- Group updates into Added, Changed, and Fixed.\n- Lead with user impact in active voice.',
      },
    ],
    defaultMcp: [],
  },
];

function ensureStarterWorkspaceAddons(cwd: string, def: SeedBotDef): void {
  if (listBotSkills(cwd).length === 0) {
    for (const skill of def.defaultSkills) {
      upsertBotSkill(cwd, skill);
    }
  }
  if (listBotMcpServers(cwd).length === 0) {
    for (const mcp of def.defaultMcp) {
      upsertBotMcpServer(cwd, mcp);
    }
  }
}

function wireChiefControlMcp(cwd: string, control?: SeedControlContext): void {
  const apiUrl = `http://127.0.0.1:${control?.port ?? 3001}`;
  const env: Record<string, string> = {
    TAKT_API_URL: apiUrl,
  };
  if (control?.internalToken) {
    env.TAKT_INTERNAL_TOKEN = control.internalToken;
  }

  upsertBotMcpServer(cwd, {
    name: 'takt-control',
    transport: 'stdio',
    command: process.execPath,
    args: [TAKT_CONTROL_MCP_PATH],
    env,
  });
}

function ensureChiefAndHq(db: TaktDb, botsRoot: string, control?: SeedControlContext): void {
  const now = new Date().toISOString();
  let chiefRow = db.select().from(bots).where(eq(bots.id, 'bot_chief')).get();

  if (!chiefRow) {
    const cwd = scaffoldBotWorkspace({
      botsRoot,
      handle: CHIEF_BOT_DEF.handle,
      name: CHIEF_BOT_DEF.name,
      tagline: CHIEF_BOT_DEF.tagline,
      permissionMode: CHIEF_BOT_DEF.permissionMode,
      systemRules: CHIEF_BOT_DEF.systemRules,
    });
    ensureStarterWorkspaceAddons(cwd, CHIEF_BOT_DEF);
    wireChiefControlMcp(cwd, control);

    // Give @chief an earliest createdAt so it always leads the left rail
    const earliest = new Date(Date.now() - 86_400_000).toISOString();
    db.insert(bots)
      .values({
        id: CHIEF_BOT_DEF.id,
        handle: CHIEF_BOT_DEF.handle,
        name: CHIEF_BOT_DEF.name,
        tagline: CHIEF_BOT_DEF.tagline,
        color: CHIEF_BOT_DEF.color,
        cwd,
        agentName: null,
        model: null,
        permissionMode: CHIEF_BOT_DEF.permissionMode,
        systemRules: CHIEF_BOT_DEF.systemRules,
        isActive: true,
        createdAt: earliest,
        updatedAt: now,
      })
      .run();

    chiefRow = db.select().from(bots).where(eq(bots.id, 'bot_chief')).get();
  } else {
    ensureStarterWorkspaceAddons(chiefRow.cwd, CHIEF_BOT_DEF);
    wireChiefControlMcp(chiefRow.cwd, control);
  }

  // Ensure #hq command room exists
  const hqRoom = db.select().from(rooms).where(eq(rooms.id, 'room_hq')).get();
  if (!hqRoom) {
    db.insert(rooms)
      .values({
        id: 'room_hq',
        title: 'hq',
        type: 'group',
        defaultBotId: 'bot_chief',
        participantBotIdsJson: JSON.stringify([
          'bot_chief',
          'bot_coder',
          'bot_ops',
          'bot_research',
          'bot_writer',
        ]),
        autoRelay: true,
        maxRelayHops: 4,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(messages)
      .values({
        id: 'msg_hq_welcome',
        roomId: 'room_hq',
        senderType: 'bot',
        botId: 'bot_chief',
        runId: null,
        triggeredByBotId: null,
        relayHop: 0,
        contentMd: [
          'Ready at **#hq**. I am `@chief` (Chief of Staff), wired with `takt-control` MCP to manage the entire workspace.',
          '',
          'You can ask me directly to:',
          '- **Recruit bots**: *"Create `@qa` for automated testing with workspace permissions"*',
          '- **Install skills & plugins/MCP**: *"Install `security-audit` skill on `@coder`"* or *"Install Gmail & Google Drive plugins"*',
          '- **Command the team**: *"Ask `@coder` to audit the API and have `@ops` verify Docker limits"*',
        ].join('\n'),
        thoughts: null,
        tracesJson: '[]',
        usageJson: null,
        durationSeconds: null,
        status: 'done',
        errorMessage: null,
        createdAt: now,
      })
      .run();
  }

  // Ensure @chief DM exists
  const chiefDm = db.select().from(rooms).where(eq(rooms.id, 'room_dm_chief')).get();
  if (!chiefDm) {
    db.insert(rooms)
      .values({
        id: 'room_dm_chief',
        title: '@chief',
        type: 'direct',
        defaultBotId: 'bot_chief',
        participantBotIdsJson: JSON.stringify(['bot_chief']),
        autoRelay: false,
        maxRelayHops: 0,
        createdAt: now,
        updatedAt: new Date(Date.now() - 10_000).toISOString(),
      })
      .run();
  }
}

export function seedDefaultData(
  db: TaktDb,
  botsRoot: string,
  control?: SeedControlContext
): void {
  const existing = db.select({ total: count() }).from(bots).get();
  if (existing && existing.total > 0) {
    const rows = db.select().from(bots).all();
    for (const row of rows) {
      // Refresh .agents/rules/persona.md so all existing bots inherit the global Reply-First habit
      scaffoldBotWorkspace({
        botsRoot,
        handle: row.handle,
        name: row.name,
        tagline: row.tagline,
        permissionMode: (row.permissionMode as PermissionMode) || 'workspace',
        systemRules: row.systemRules,
      });
      const def = DEFAULT_BOTS.find((d) => d.id === row.id);
      if (def) {
        ensureStarterWorkspaceAddons(row.cwd, def);
      }
    }
    ensureChiefAndHq(db, botsRoot, control);
    return;
  }

  const now = new Date().toISOString();

  for (const def of DEFAULT_BOTS) {
    if (def.id === 'bot_chief') continue; // handled by ensureChiefAndHq with takt-control MCP
    const cwd = scaffoldBotWorkspace({
      botsRoot,
      handle: def.handle,
      name: def.name,
      tagline: def.tagline,
      permissionMode: def.permissionMode,
      systemRules: def.systemRules,
    });
    ensureStarterWorkspaceAddons(cwd, def);

    db.insert(bots)
      .values({
        id: def.id,
        handle: def.handle,
        name: def.name,
        tagline: def.tagline,
        color: def.color,
        cwd,
        agentName: null,
        model: null,
        permissionMode: def.permissionMode,
        systemRules: def.systemRules,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  ensureChiefAndHq(db, botsRoot, control);

  const defaultRooms = [
    {
      id: 'room_studio',
      title: 'backend-refactor',
      type: 'group',
      defaultBotId: 'bot_coder',
      participantBotIdsJson: JSON.stringify(['bot_coder', 'bot_ops', 'bot_research']),
      autoRelay: true,
      maxRelayHops: 3,
      createdAt: now,
      updatedAt: new Date(Date.now() - 20_000).toISOString(),
    },
    {
      id: 'room_daily_ops',
      title: 'daily-ops',
      type: 'group',
      defaultBotId: 'bot_ops',
      participantBotIdsJson: JSON.stringify(['bot_ops', 'bot_coder']),
      autoRelay: true,
      maxRelayHops: 3,
      createdAt: now,
      updatedAt: new Date(Date.now() - 30_000).toISOString(),
    },
    {
      id: 'room_dm_coder',
      title: '@coder',
      type: 'direct',
      defaultBotId: 'bot_coder',
      participantBotIdsJson: JSON.stringify(['bot_coder']),
      autoRelay: false,
      maxRelayHops: 0,
      createdAt: now,
      updatedAt: new Date(Date.now() - 40_000).toISOString(),
    },
    {
      id: 'room_dm_research',
      title: '@research',
      type: 'direct',
      defaultBotId: 'bot_research',
      participantBotIdsJson: JSON.stringify(['bot_research']),
      autoRelay: false,
      maxRelayHops: 0,
      createdAt: now,
      updatedAt: new Date(Date.now() - 50_000).toISOString(),
    },
  ];

  for (const r of defaultRooms) {
    db.insert(rooms).values(r).run();
  }

  db.insert(messages)
    .values([
      {
        id: 'msg_seed_1',
        roomId: 'room_studio',
        senderType: 'user',
        botId: null,
        runId: null,
        triggeredByBotId: null,
        relayHop: 0,
        contentMd:
          '@coder check the workspace health and explain how Takt orchestrates multiple `agy` sessions.',
        thoughts: null,
        tracesJson: '[]',
        usageJson: null,
        durationSeconds: null,
        status: 'done',
        errorMessage: null,
        createdAt: new Date(Date.now() - 120_000).toISOString(),
      },
      {
        id: 'msg_seed_2',
        roomId: 'room_studio',
        senderType: 'bot',
        botId: 'bot_coder',
        runId: null,
        triggeredByBotId: null,
        relayHop: 0,
        contentMd: [
          'Workspace is initialized and ready. Each bot in **Takt** runs inside its own isolated directory (`bots/<handle>`) with dedicated `.agents/rules`, local **Skills**, **MCP servers**, and persistent `agy` conversation memory per room.',
          '',
          '```bash',
          'agy -p "<prompt>" \\',
          '  --output-format stream-json \\',
          '  --conversation "<room_bot_session_id>" \\',
          '  --print-timeout 300s',
          '```',
          '',
          'In group rooms with **Auto-Relay** enabled, bots can hand off tasks directly to each other via `@mention`.',
        ].join('\n'),
        thoughts: null,
        tracesJson: JSON.stringify([
          {
            id: 'trace_seed_1',
            stepIndex: 1,
            toolName: 'list_dir',
            state: 'done',
            parameters: { Path: './workspace' },
            output: 'README.md\n.agents/rules/persona.md\n.agents/skills/repo-audit/SKILL.md',
            durationSeconds: 0.14,
            startedAt: new Date(Date.now() - 119_000).toISOString(),
            finishedAt: new Date(Date.now() - 118_860).toISOString(),
          },
        ]),
        usageJson: JSON.stringify({
          inputTokens: 1840,
          outputTokens: 162,
          thinkingTokens: 94,
          cacheReadTokens: 1200,
          totalTokens: 2002,
        }),
        durationSeconds: '1.42',
        status: 'done',
        errorMessage: null,
        createdAt: new Date(Date.now() - 118_000).toISOString(),
      },
    ])
    .run();
}
