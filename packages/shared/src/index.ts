export type PermissionMode = 'read-only' | 'workspace' | 'sandbox' | 'full';

export type RoomType = 'direct' | 'group';

export type MessageSenderType = 'user' | 'bot';

export type MessageStatus = 'queued' | 'streaming' | 'done' | 'error' | 'canceled';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface ToolTraceItem {
  id: string;
  stepIndex: number;
  toolName: string;
  state: 'running' | 'done' | 'error';
  parameters?: Record<string, unknown>;
  output?: string;
  error?: {
    type?: string;
    message: string;
  };
  durationSeconds?: number;
  startedAt: string;
  finishedAt?: string;
}

export type MessageSegment =
  | {
      id: string;
      kind: 'text';
      stepIndex: number;
      contentMd: string;
    }
  | {
      id: string;
      kind: 'tool';
      traceId: string;
    };

export interface BotSkill {
  slug: string;
  name: string;
  description: string;
  content: string;
}

export interface McpServerConfig {
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
  env?: Record<string, string>;
  disabled?: boolean;
}

export type PluginConnectionStatus = 'connected' | 'needs_auth' | 'cli_auth' | 'ready';

export type PluginAuthMethod = 'oauth' | 'bearer' | 'stdio_token' | 'variables';

export interface PluginVariableDef {
  name: string;
  title?: string;
  description?: string;
  link?: string;
}

export interface PluginConnectionInfo {
  status: PluginConnectionStatus;
  authMethod: PluginAuthMethod | null;
  supportedMethods: PluginAuthMethod[];
  serverUrl?: string;
  mcpKey?: string;
  connectedAt?: string;
  expiresAt?: string | null;
  hasRefreshToken?: boolean;
  accountLabel?: string | null;
  tokenHint?: string | null;
  toolCount?: number | null;
  lastError?: string | null;
  variables?: PluginVariableDef[];
  tokenLabel?: string;
  tokenPlaceholder?: string;
  tokenHelpUrl?: string;
  tokenHelpHint?: string;
  cliHint?: string;
}

export interface AgyPlugin {
  name: string;
  enabled: boolean;
  version?: string;
  source?: string;
  path?: string;
  skills: string[];
  mcpServers: string[];
  connection?: PluginConnectionInfo;
}

export interface PluginCatalogItem {
  name: string;
  target: string;
  displayName: string;
  category: 'Google Workspace' | 'Developer & Cloud' | 'Design & Productivity';
  description: string;
  marketplace: string;
}

export interface PluginsResponse {
  agyAvailable: boolean;
  plugins: AgyPlugin[];
  catalog: PluginCatalogItem[];
}

export interface AgyModelOption {
  id: string;
  label: string;
  group: string;
}

export interface ModelsResponse {
  agyAvailable: boolean;
  models: AgyModelOption[];
}

export interface QuotaBucket {
  family: string;
  window: string;
  remainingPercent: number;
  resetsAt: string | null;
}

export interface BotUsageSummary {
  botId: string;
  handle: string;
  name: string;
  color: string;
  model: string | null;
  runs: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface UsageResponse {
  agyAvailable: boolean;
  quotas: QuotaBucket[];
  remainingCredits: number | null;
  totals: {
    runs: number;
    todayRuns: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    totalTokens: number;
    todayTokens: number;
  };
  byBot: BotUsageSummary[];
  fetchedAt: string;
}

export interface Bot {
  id: string;
  handle: string; // e.g. "@coder"
  name: string; // e.g. "Coder"
  tagline: string;
  color: string; // editorial desaturated dot hex
  cwd: string;
  agentName: string | null;
  model: string | null;
  permissionMode: PermissionMode;
  systemRules: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BotWorkspaceMeta {
  botId: string;
  cwd: string;
  exists: boolean;
  skills: BotSkill[];
  mcpServers: McpServerConfig[];
  workspaceFiles: string[];
  rulesFile: string | null;
}

export type WorkspaceFileKind = 'markdown' | 'code' | 'text' | 'image' | 'pdf' | 'binary';

export interface WorkspaceFilePreview {
  botId: string;
  name: string;
  relativePath: string;
  sizeBytes: number;
  updatedAt: string;
  kind: WorkspaceFileKind;
  language: string | null;
  content: string | null;
  truncated: boolean;
  rawUrl: string;
  downloadUrl: string;
}

export interface RoomBotSession {
  roomId: string;
  botId: string;
  agyConversationId: string | null;
  lastActiveAt: string | null;
}

export interface Room {
  id: string;
  title: string;
  type: RoomType;
  parentRoomId?: string | null;
  defaultBotId: string | null;
  participantBotIds: string[];
  autoRelay: boolean;
  maxRelayHops: number;
  createdAt: string;
  updatedAt: string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
  sessions?: RoomBotSession[];
}

export type SecretScope = 'all' | 'bots';

export interface BotSecret {
  id: string;
  name: string;
  hint: string;
  scope: SecretScope;
  botIds: string[];
  filePath?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertSecretInput {
  name: string;
  value?: string;
  scope: SecretScope;
  botIds?: string[];
}

export type SecretRequestStatus = 'pending' | 'saved' | 'skipped' | 'expired';

export interface SecretRequest {
  id: string;
  roomId: string;
  botId: string | null;
  name: string;
  title: string;
  description?: string | null;
  placeholder?: string | null;
  scope: SecretScope;
  status: SecretRequestStatus;
  hint?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface CreateSecretRequestInput {
  roomId?: string;
  botId?: string | null;
  name: string;
  title?: string;
  description?: string;
  placeholder?: string;
  scope?: SecretScope;
  force?: boolean;
  wait?: boolean;
}

export type AttachmentKind = 'image' | 'video' | 'audio' | 'pdf' | 'file';

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: AttachmentKind;
  url: string;
}

/** Inter-bot handoff marker. Absent/null on ordinary user and bot messages. */
export type DelegationKind = 'to' | 'from' | 'task' | 'report' | 'sent';

export interface MessageDelegation {
  kind: DelegationKind;
  sourceBotId: string;
  targetBotId: string;
  /** Every bot this handoff addresses. Always includes targetBotId. */
  targetBotIds: string[];
  taskId?: string;
  taskRoomId?: string;
  taskStatus?: 'queued' | 'in_progress' | 'completed' | 'failed' | 'canceled';
}

export function delegationBadgeParts(
  delegation: MessageDelegation,
  botLabel: (botId: string) => string
): { primary: string; secondary: string } {
  const source = botLabel(delegation.sourceBotId).trim() || 'bot';
  const ids =
    delegation.targetBotIds.length > 0
      ? delegation.targetBotIds
      : delegation.targetBotId
        ? [delegation.targetBotId]
        : [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const id of ids) {
    const name = botLabel(id).trim() || 'bot';
    if (seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  const target = names.join(', ') || 'bot';
  if (delegation.kind === 'sent') return { primary: `Task sent to ${target}`, secondary: `from ${source}` };
  if (delegation.kind === 'task') return { primary: `Task from ${source}`, secondary: `to ${target}` };
  if (delegation.kind === 'report') return { primary: `Report from ${source}`, secondary: `to ${target}` };
  if (delegation.kind === 'to') {
    return { primary: `Message to ${target}`, secondary: `from ${source}` };
  }
  return { primary: `Message from ${source}`, secondary: `to ${target}` };
}

export function formatDelegationLabel(
  delegation: MessageDelegation,
  botLabel: (botId: string) => string
): string {
  const parts = delegationBadgeParts(delegation, botLabel);
  return `${parts.primary} · ${parts.secondary}`;
}

export interface Message {
  id: string;
  roomId: string;
  senderType: MessageSenderType;
  botId: string | null;
  runId: string | null;
  triggeredByBotId: string | null;
  replyToMessageId?: string | null;
  relayHop: number;
  /** Set when one bot hands work to another, or when that result comes back. */
  delegation?: MessageDelegation | null;
  contentMd: string;
  attachments?: MessageAttachment[];
  thoughts: string | null;
  traces: ToolTraceItem[];
  segments: MessageSegment[];
  usage: TokenUsage | null;
  durationSeconds: number | null;
  status: MessageStatus;
  errorMessage: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface ActiveRunInfo {
  runId: string;
  roomId: string;
  botId: string;
  messageId: string;
  pid: number | null;
  status: 'queued' | 'running';
  startedAt: string;
}

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  role: 'owner';
  createdAt: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  authRequired: boolean;
  authenticated: boolean;
  user: AuthUser | null;
}

export type AgyTransportMode = 'local' | 'ssh';
export type AgyRequestedMode = 'cli' | 'auto' | 'mock';

export interface AgySshConfig {
  host: string;
  port: number;
  username: string;
  identityFile: string;
  remoteAgyBin: string;
  remoteBotsDir: string;
}

export interface AgyConnectionSettings {
  transport: AgyTransportMode;
  requestedMode: AgyRequestedMode;
  localAgyBin: string;
  ssh: AgySshConfig;
}

export interface AgyConnectionStatus {
  transport: AgyTransportMode;
  effectiveMode: 'cli' | 'mock';
  requestedMode: AgyRequestedMode;
  available: boolean;
  version: string | null;
  targetLabel: string;
  error: string | null;
}

export interface AgyConnectionResponse {
  settings: AgyConnectionSettings;
  status: AgyConnectionStatus;
}

export interface UpdateAgyConnectionInput {
  transport?: AgyTransportMode;
  requestedMode?: AgyRequestedMode;
  localAgyBin?: string;
  ssh?: Partial<AgySshConfig>;
}

export interface HealthResponse {
  status: 'ok';
  uptimeSeconds: number;
  agyMode: 'cli' | 'mock';
  agyRequestedMode: AgyRequestedMode;
  agyTransport: AgyTransportMode;
  agyTargetLabel: string;
  agyAvailable: boolean;
  agyVersion: string | null;
  activeRuns: ActiveRunInfo[];
  authRequired: boolean;
}

export interface CreateBotInput {
  handle: string;
  name: string;
  tagline?: string;
  color?: string;
  agentName?: string | null;
  model?: string | null;
  permissionMode?: PermissionMode;
  systemRules?: string;
}

export interface UpdateBotInput {
  name?: string;
  tagline?: string;
  color?: string;
  agentName?: string | null;
  model?: string | null;
  permissionMode?: PermissionMode;
  systemRules?: string;
  isActive?: boolean;
}

export interface UpsertSkillInput {
  slug?: string;
  name: string;
  description: string;
  content: string;
}

export interface CreateRoomInput {
  title: string;
  type: RoomType;
  parentRoomId?: string | null;
  defaultBotId?: string | null;
  participantBotIds?: string[];
  autoRelay?: boolean;
  maxRelayHops?: number;
}

export interface UpdateRoomInput {
  title?: string;
  autoRelay?: boolean;
  maxRelayHops?: number;
  participantBotIds?: string[];
}

export interface SendMessageInput {
  content: string;
  targetBotIds?: string[];
  replyToMessageId?: string | null;
  attachmentIds?: string[];
  /**
   * Set when a bot (not the user) hands this prompt to the room.
   * Personal/DM rooms reject it so other bots cannot enter that thread.
   */
  delegationSourceBotId?: string | null;
}

export interface SendMessageResponse {
  userMessage: Message;
  runs: Array<{
    runId: string;
    botId: string;
    messageId: string;
    botMessage: Message;
  }>;
}

export type RoutineTriggerType = 'schedule' | 'webhook';
export type RoutineTimingMode = 'flexible' | 'exact';
export type RoutineReportTarget = 'room' | 'new_thread' | 'muted';

export interface Routine {
  id: string;
  name: string;
  botId: string;
  roomId: string | null;
  triggerType: RoutineTriggerType;
  schedule: string | null; // e.g. "0 8 * * *" or "@every 2h"
  timingMode: RoutineTimingMode;
  reportTarget: RoutineReportTarget;
  prompt: string;
  enabled: boolean;
  webhookToken: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: 'ok' | 'error' | 'silent' | null;
  lastError: string | null;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRoutineInput {
  name: string;
  botId: string;
  roomId?: string | null;
  triggerType?: RoutineTriggerType;
  schedule?: string | null;
  timingMode?: RoutineTimingMode;
  reportTarget?: RoutineReportTarget;
  prompt: string;
  enabled?: boolean;
}

export interface UpdateRoutineInput {
  name?: string;
  botId?: string;
  roomId?: string | null;
  triggerType?: RoutineTriggerType;
  schedule?: string | null;
  timingMode?: RoutineTimingMode;
  reportTarget?: RoutineReportTarget;
  prompt?: string;
  enabled?: boolean;
}

export type BackgroundJobStatus = 'running' | 'completed' | 'failed' | 'canceled';

export interface BackgroundJob {
  id: string;
  roomId: string;
  botId: string;
  label: string;
  command: string;
  cwd: string;
  pid: number | null;
  status: BackgroundJobStatus;
  logPath: string;
  exitCode: number | null;
  followUpNotes: string[];
  startedAt: string;
  finishedAt: string | null;
  reportMessageId: string | null;
}

export interface CreateBackgroundJobInput {
  roomId: string;
  botId: string;
  label: string;
  command: string;
  cwd?: string;
}

export interface BackgroundJobLogsResponse {
  job: BackgroundJob;
  logs: string;
}

export interface ComposioToolkitItem {
  slug: string;
  name: string;
  description: string;
  logo?: string | null;
  category?: string | null;
  connected: boolean;
  connectedAccountId?: string | null;
}

export interface ComposioStatusResponse {
  configured: boolean;
  apiKeyHint: string | null;
  sessionId: string | null;
  mcpUrl: string | null;
  mcpKey: string;
  connectedCount: number;
  connectedAt: string | null;
  lastError?: string | null;
}

export interface ComposioCatalogResponse {
  status: ComposioStatusResponse;
  toolkits: ComposioToolkitItem[];
}

/** Normalized Takt SSE events streamed from /api/runs/:runId/stream and /api/rooms/:id/events */
export type TaktSseEvent =
  | {
      type: 'message.created';
      roomId: string;
      message: Message;
      timestamp: string;
    }
  | {
      type: 'message.updated';
      roomId: string;
      message: Message;
      timestamp: string;
    }
  | {
      type: 'run.queued';
      runId: string;
      roomId: string;
      botId: string;
      messageId: string;
      timestamp: string;
    }
  | {
      type: 'run.init';
      runId: string;
      roomId: string;
      botId: string;
      messageId: string;
      conversationId: string | null;
      pid: number | null;
      model?: string;
      permissionMode?: string;
      cwd?: string;
      tools?: string[];
      timestamp: string;
    }
  | {
      type: 'message.delta';
      runId: string;
      roomId: string;
      messageId: string;
      stepIndex: number;
      delta: string;
      timestamp: string;
    }
  | {
      type: 'thought.delta';
      runId: string;
      roomId: string;
      messageId: string;
      delta: string;
      timestamp: string;
    }
  | {
      type: 'tool.start';
      runId: string;
      roomId: string;
      messageId: string;
      trace: ToolTraceItem;
      timestamp: string;
    }
  | {
      type: 'tool.end';
      runId: string;
      roomId: string;
      messageId: string;
      trace: ToolTraceItem;
      timestamp: string;
    }
  | {
      type: 'run.done';
      runId: string;
      roomId: string;
      botId: string;
      messageId: string;
      conversationId: string | null;
      contentMd: string;
      usage: TokenUsage | null;
      durationSeconds: number | null;
      status: 'done' | 'canceled';
      timestamp: string;
    }
  | {
      type: 'run.error';
      runId: string;
      roomId: string;
      botId: string;
      messageId: string;
      error: string;
      stderr?: string;
      timestamp: string;
    }
  | {
      type: 'secret.request.created';
      roomId: string;
      request: SecretRequest;
      timestamp: string;
    }
  | {
      type: 'secret.request.resolved';
      roomId: string;
      request: SecretRequest;
      timestamp: string;
    }
  | {
      type: 'job.updated';
      roomId: string;
      job: BackgroundJob;
      timestamp: string;
    };

export const EDITORIAL_BOT_COLORS = [
  { name: 'Cobalt', hex: '#5B8DEF' },
  { name: 'Ochre', hex: '#D4A359' },
  { name: 'Sage', hex: '#5FA777' },
  { name: 'Terracotta', hex: '#C97A63' },
  { name: 'Slate Violet', hex: '#8B7EC8' },
  { name: 'Steel Teal', hex: '#6CA0A8' },
] as const;

export const SUGGESTED_MODELS = [
  { id: '', label: 'Default (CLI setting)' },
  { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)' },
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
] as const;

export const MCP_TEMPLATES: McpServerConfig[] = [
  {
    name: 'supabase',
    transport: 'http',
    url: 'https://mcp.supabase.com/mcp',
  },
  {
    name: 'linear',
    transport: 'http',
    url: 'https://mcp.linear.app/mcp',
  },
  {
    name: 'notion',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@notionhq/notion-mcp-server'],
    env: { NOTION_TOKEN: '' },
  },
  {
    name: 'filesystem',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', './workspace'],
  },
  {
    name: 'github',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    env: { GITHUB_PERSONAL_ACCESS_TOKEN: '' },
  },
  {
    name: 'fetch',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-server-fetch'],
  },
  {
    name: 'postgres',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://localhost:5432/app'],
  },
  {
    name: 'memory',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
  },
];

export const SKILL_TEMPLATES: BotSkill[] = [
  {
    slug: 'repo-audit',
    name: 'repo-audit',
    description: 'Audit repository architecture, hot paths, and dependency risks before refactoring.',
    content: [
      '# Repo Audit',
      '',
      '1. Inspect `package.json`, entrypoints, and module boundaries.',
      '2. Identify tight coupling, unbounded memory growth, or missing error boundaries.',
      '3. Propose minimal, verifiable diffs with exact file paths.',
    ].join('\n'),
  },
  {
    slug: 'pr-review',
    name: 'pr-review',
    description: 'Structured code review prioritizing correctness, security, and maintainability.',
    content: [
      '# PR Review',
      '',
      '1. Flag correctness bugs, missing input validation, and shell/SQL injection risks.',
      '2. Check edge cases, race conditions, and error handling.',
      '3. Provide concise, actionable diff suggestions.',
    ].join('\n'),
  },
  {
    slug: 'docker-triage',
    name: 'docker-triage',
    description: 'Inspect container health, memory/CPU ceilings, restart loops, and rollback paths.',
    content: [
      '# Docker Triage',
      '',
      '1. Check container health status, OOM events, and open ports.',
      '2. Verify non-root execution, volume mounts, and resource limits.',
      '3. Always provide a one-command rollback path.',
    ].join('\n'),
  },
  {
    slug: 'source-synthesis',
    name: 'source-synthesis',
    description: 'Synthesize technical tradeoffs into structured comparison tables with citations.',
    content: [
      '# Source Synthesis',
      '',
      '1. Compare options across latency, operational complexity, and failure modes.',
      '2. Summarize findings in a crisp Markdown table.',
      '3. Hand off concrete implementation tasks to `@coder` when ready.',
    ].join('\n'),
  },
  {
    slug: 'security-audit',
    name: 'security-audit',
    description: 'Check auth boundaries, secret handling, command execution, and least-privilege policies.',
    content: [
      '# Security Audit',
      '',
      '1. Audit authentication middleware, session cookies, and CORS settings.',
      '2. Verify all child_process spawns avoid `shell: true` and validate paths against traversal.',
      '3. Rank findings by severity with concrete fixes.',
    ].join('\n'),
  },
  {
    slug: 'api-design',
    name: 'api-design',
    description: 'Design clean REST & SSE endpoints with clear contracts, status codes, and pagination.',
    content: [
      '# API Design',
      '',
      '1. Keep resources RESTful with predictable JSON envelopes and error shapes.',
      '2. Validate all request payloads at the boundary.',
      '3. Document streaming/SSE event schemas explicitly.',
    ].join('\n'),
  },
  {
    slug: 'meeting-notes',
    name: 'meeting-notes',
    description: 'Turn raw notes or threads into structured decisions, owners, and next actions.',
    content: [
      '# Meeting Notes',
      '',
      '1. Summarize key decisions in 3–5 bullet points.',
      '2. List action items with explicit owner (`@handle`) and target milestone.',
      '3. Highlight open questions or blockers separately.',
    ].join('\n'),
  },
  {
    slug: 'incident-postmortem',
    name: 'incident-postmortem',
    description: 'Write blameless incident timelines, root cause analyses, and prevention actions.',
    content: [
      '# Incident Postmortem',
      '',
      '1. Document impact, duration, and exact detection/mitigation timeline.',
      '2. Trace root cause using 5 Whys.',
      '3. Propose concrete guardrails, alerts, and automated tests.',
    ].join('\n'),
  },
];

export const PLUGIN_CATALOG: PluginCatalogItem[] = [
  {
    name: 'gmail',
    target: 'gmail@antigravity-plugins-official',
    displayName: 'Gmail',
    category: 'Google Workspace',
    description: 'Search, read, draft, and send emails in Gmail.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gdrive',
    target: 'gdrive@antigravity-plugins-official',
    displayName: 'Google Drive',
    category: 'Google Workspace',
    description: 'Search, upload, download, and share Drive files.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gdocs',
    target: 'gdocs@antigravity-plugins-official',
    displayName: 'Google Docs',
    category: 'Google Workspace',
    description: 'Read, draft, and edit Google Docs documents.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gsheets',
    target: 'gsheets@antigravity-plugins-official',
    displayName: 'Google Sheets',
    category: 'Google Workspace',
    description: 'Read, write, and format spreadsheets.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gslides',
    target: 'gslides@antigravity-plugins-official',
    displayName: 'Google Slides',
    category: 'Google Workspace',
    description: 'Read, edit, and export presentations.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gcalendar',
    target: 'gcalendar@antigravity-plugins-official',
    displayName: 'Google Calendar',
    category: 'Google Workspace',
    description: 'Check availability, schedule events, and RSVP.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'chrome-devtools-plugin',
    target: 'chrome-devtools-plugin@antigravity-plugins-official',
    displayName: 'Chrome DevTools',
    category: 'Developer & Cloud',
    description: 'Browser automation, debugging, and performance analysis via DevTools.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'gemini-api',
    target: 'gemini-api@antigravity-plugins-official',
    displayName: 'Gemini API',
    category: 'Developer & Cloud',
    description: 'Build apps and CLI workflows with Gemini APIs.',
    marketplace: 'antigravity-plugins-official',
  },
  {
    name: 'cloudflare',
    target: 'cloudflare@antigravity-plugins-partners',
    displayName: 'Cloudflare',
    category: 'Developer & Cloud',
    description: 'Deploy Workers, storage, and AI through Cloudflare MCP.',
    marketplace: 'antigravity-plugins-partners',
  },
  {
    name: 'notion',
    target: 'notion@antigravity-plugins-partners',
    displayName: 'Notion',
    category: 'Design & Productivity',
    description: 'Search, create, and manage Notion pages, databases, and wikis.',
    marketplace: 'antigravity-plugins-partners',
  },
  {
    name: 'figma',
    target: 'figma@antigravity-plugins-partners',
    displayName: 'Figma',
    category: 'Design & Productivity',
    description: 'Inspect Figma designs, Code Connect, and edit Figma files.',
    marketplace: 'antigravity-plugins-partners',
  },
  {
    name: 'clickup',
    target: 'clickup@antigravity-plugins-partners',
    displayName: 'ClickUp',
    category: 'Design & Productivity',
    description: 'Manage tasks, time tracking, and workspace collaboration.',
    marketplace: 'antigravity-plugins-partners',
  },
];
