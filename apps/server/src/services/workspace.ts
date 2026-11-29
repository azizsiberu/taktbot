import fs from 'node:fs';
import path from 'node:path';
import type {
  BotSkill,
  BotWorkspaceMeta,
  McpServerConfig,
  PermissionMode,
  UpsertSkillInput,
} from '@takt/shared';

export function sanitizeSlug(handleOrName: string): string {
  const cleaned = handleOrName
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'bot';
}

export function normalizeHandle(input: string): string {
  const slug = sanitizeSlug(input);
  return `@${slug}`;
}

export function resolveBotWorkspacePath(botsRoot: string, handle: string): string {
  const slug = sanitizeSlug(handle);
  const resolvedRoot = path.resolve(botsRoot);
  const target = path.resolve(resolvedRoot, slug);
  if (!target.startsWith(resolvedRoot + path.sep) && target !== resolvedRoot) {
    throw new Error(`Invalid bot workspace path for handle "${handle}"`);
  }
  return target;
}

/**
 * Antigravity CLI (`agy`) reads workspace-level customizations from `.agents/`:
 *   - `.agents/skills/<slug>/SKILL.md`
 *   - `.agents/mcp_config.json`
 *   - `.agents/rules/persona.md`
 */
export function scaffoldBotWorkspace(opts: {
  botsRoot: string;
  handle: string;
  name: string;
  tagline: string;
  permissionMode: PermissionMode;
  systemRules: string;
}): string {
  const botDir = resolveBotWorkspacePath(opts.botsRoot, opts.handle);
  const agentsDir = path.join(botDir, '.agents');
  const rulesDir = path.join(agentsDir, 'rules');
  const skillsDir = path.join(agentsDir, 'skills');
  const workspaceDir = path.join(botDir, 'workspace');

  fs.mkdirSync(rulesDir, { recursive: true });
  fs.mkdirSync(skillsDir, { recursive: true });
  fs.mkdirSync(workspaceDir, { recursive: true });

  // Migrate legacy `.gemini/skills` or `.gemini/mcp_config.json` if present from earlier builds
  migrateLegacyGeminiDir(botDir);

  const rulesPath = path.join(rulesDir, 'persona.md');
  const rulesContent = [
    `# ${opts.name} (${opts.handle})`,
    '',
    opts.tagline ? `> ${opts.tagline}` : '',
    '',
    opts.systemRules?.trim() ||
      `You are ${opts.name} (${opts.handle}), an autonomous specialist agent operating inside Takt. Be concise, precise, and direct.`,
    '',
    '## Communication Habit (Reply-First)',
    '1. **Answer directly for simple chat**: For greetings or questions about your role/capabilities, answer straight away without running unnecessary shell commands.',
    '2. **Reply before acting**: Whenever a request genuinely requires running tools, creating bots, installing packages/skills, editing files, or delegating work, ALWAYS write a brief, friendly opening reply FIRST (1–2 natural sentences in the user\'s language) acknowledging the request and stating the exact steps you are about to perform.',
    '3. **Execute immediately & prefer native tools**: Right after that opening reply, proceed straight into running the required tools (prefer built-in `list_dir`, `view_file`, `grep_search` over shell commands when inspecting files) — do NOT pause for permission unless an action is destructive/irreversible.',
    '4. **Clear wrap-up**: Close with a crisp summary of everything completed (files, paths, bots created, or verification results).',
    '',
    '## Multi-Bot Collaboration',
    'In Takt group rooms, you can collaborate directly with other bots by mentioning their `@handle` (e.g. `@chief`, `@coder`, `@ops`, `@research`, `@writer`) when handing off a task or requesting verification.',
    '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  fs.writeFileSync(rulesPath, rulesContent, 'utf8');

  const readmePath = path.join(workspaceDir, 'README.md');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      `# ${opts.handle} Workspace\n\nDedicated working directory managed by Takt.\nPermission policy: \`${opts.permissionMode}\`.\n`,
      'utf8'
    );
  }

  return botDir;
}

function migrateLegacyGeminiDir(botDir: string): void {
  const legacyDir = path.join(botDir, '.gemini');
  const agentsDir = path.join(botDir, '.agents');
  if (!fs.existsSync(legacyDir)) return;

  const legacyMcp = path.join(legacyDir, 'mcp_config.json');
  const targetMcp = path.join(agentsDir, 'mcp_config.json');
  if (fs.existsSync(legacyMcp) && !fs.existsSync(targetMcp)) {
    try {
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.copyFileSync(legacyMcp, targetMcp);
    } catch {
      // ignore migration errors
    }
  }

  const legacySkills = path.join(legacyDir, 'skills');
  const targetSkills = path.join(agentsDir, 'skills');
  if (fs.existsSync(legacySkills)) {
    try {
      fs.mkdirSync(targetSkills, { recursive: true });
      for (const entry of fs.readdirSync(legacySkills, { withFileTypes: true })) {
        const src = path.join(legacySkills, entry.name);
        const dest = path.join(targetSkills, entry.name);
        if (!fs.existsSync(dest)) {
          fs.cpSync(src, dest, { recursive: true });
        }
      }
    } catch {
      // ignore migration errors
    }
  }
}

export function parseSkillMarkdown(slug: string, raw: string): BotSkill {
  let name = slug;
  let description = '';
  let body = raw.trim();

  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (fmMatch) {
    const frontmatter = fmMatch[1];
    body = fmMatch[2].trim();
    const nameMatch = /^name:\s*(.+)$/m.exec(frontmatter);
    const descMatch = /^description:\s*(.+)$/m.exec(frontmatter);
    if (nameMatch) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
    if (descMatch) description = descMatch[1].trim().replace(/^["']|["']$/g, '');
  }

  return { slug, name, description, content: body };
}

function formatSkillMarkdown(skill: BotSkill): string {
  const safeName = skill.name.replace(/\r?\n/g, ' ').trim();
  const safeDesc = skill.description.replace(/\r?\n/g, ' ').trim();
  return [
    '---',
    `name: ${safeName}`,
    `description: ${safeDesc}`,
    '---',
    '',
    skill.content.trim(),
    '',
  ].join('\n');
}

export function listBotSkills(cwd: string): BotSkill[] {
  migrateLegacyGeminiDir(cwd);
  const skillsDir = path.join(cwd, '.agents', 'skills');
  if (!fs.existsSync(skillsDir)) return [];

  const skills: BotSkill[] = [];
  try {
    for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const skillMdPath = path.join(skillsDir, entry.name, 'SKILL.md');
        if (fs.existsSync(skillMdPath)) {
          const raw = fs.readFileSync(skillMdPath, 'utf8');
          skills.push(parseSkillMarkdown(entry.name, raw));
        }
      } else if (entry.name.endsWith('.md')) {
        const slug = entry.name.replace(/\.md$/, '');
        const raw = fs.readFileSync(path.join(skillsDir, entry.name), 'utf8');
        skills.push(parseSkillMarkdown(slug, raw));
      }
    }
  } catch {
    // ignore fs read errors
  }

  return skills.sort((a, b) => a.slug.localeCompare(b.slug));
}

export function upsertBotSkill(cwd: string, input: UpsertSkillInput): BotSkill {
  const slug = sanitizeSlug(input.slug || input.name);
  const skillsDir = path.resolve(cwd, '.agents', 'skills');
  const targetDir = path.resolve(skillsDir, slug);
  if (!targetDir.startsWith(skillsDir + path.sep)) {
    throw new Error('Invalid skill slug');
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const skill: BotSkill = {
    slug,
    name: input.name.trim() || slug,
    description: input.description.trim(),
    content: input.content.trim(),
  };

  fs.writeFileSync(path.join(targetDir, 'SKILL.md'), formatSkillMarkdown(skill), 'utf8');
  return skill;
}

export function normalizeSkillSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http(s) URLs are supported for skill import');
  }
  // Convert github.com/<owner>/<repo>/blob/<branch>/<path> to raw.githubusercontent.com
  if (parsed.hostname === 'github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && parts[2] === 'blob') {
      const [owner, repo, , branch, ...rest] = parts;
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
    }
  }
  return trimmed;
}

export async function importSkillFromUrl(
  cwd: string,
  rawUrl: string,
  overrideName?: string
): Promise<BotSkill> {
  const fetchUrl = normalizeSkillSourceUrl(rawUrl);
  const res = await fetch(fetchUrl, {
    headers: { Accept: 'text/plain, text/markdown, */*' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch skill URL (${res.status} ${res.statusText})`);
  }
  const markdown = await res.text();
  if (!markdown.trim()) {
    throw new Error('Fetched skill file is empty');
  }

  const urlParts = new URL(fetchUrl).pathname.split('/').filter(Boolean);
  const fallbackSlug =
    overrideName?.trim() ||
    (urlParts[urlParts.length - 1]?.toLowerCase() === 'skill.md'
      ? urlParts[urlParts.length - 2]
      : urlParts[urlParts.length - 1]?.replace(/\.md$/i, '')) ||
    'imported-skill';

  const parsed = parseSkillMarkdown(sanitizeSlug(fallbackSlug), markdown);
  return upsertBotSkill(cwd, {
    slug: sanitizeSlug(overrideName?.trim() || parsed.name || fallbackSlug),
    name: overrideName?.trim() || parsed.name || fallbackSlug,
    description: parsed.description || `Imported from ${new URL(fetchUrl).hostname}`,
    content: parsed.content,
  });
}

export function deleteBotSkill(cwd: string, rawSlug: string): boolean {
  const slug = sanitizeSlug(rawSlug);
  const skillsDir = path.resolve(cwd, '.agents', 'skills');
  const targetDir = path.resolve(skillsDir, slug);
  const flatFile = path.resolve(skillsDir, `${slug}.md`);

  if (targetDir.startsWith(skillsDir + path.sep) && fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    return true;
  }
  if (flatFile.startsWith(skillsDir + path.sep) && fs.existsSync(flatFile)) {
    fs.unlinkSync(flatFile);
    return true;
  }
  return false;
}

interface RawMcpConfigFile {
  mcpServers?: Record<
    string,
    {
      command?: string;
      args?: string[];
      url?: string;
      serverUrl?: string;
      env?: Record<string, string>;
      disabled?: boolean;
    }
  >;
}

function readMcpConfigFile(cwd: string): RawMcpConfigFile {
  migrateLegacyGeminiDir(cwd);
  const mcpPath = path.join(cwd, '.agents', 'mcp_config.json');
  if (!fs.existsSync(mcpPath)) {
    return { mcpServers: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(mcpPath, 'utf8')) as RawMcpConfigFile;
    return {
      mcpServers:
        parsed && typeof parsed.mcpServers === 'object' && parsed.mcpServers !== null
          ? parsed.mcpServers
          : {},
    };
  } catch {
    return { mcpServers: {} };
  }
}

function writeMcpConfigFile(cwd: string, data: RawMcpConfigFile): void {
  const agentsDir = path.join(cwd, '.agents');
  fs.mkdirSync(agentsDir, { recursive: true });
  const mcpPath = path.join(agentsDir, 'mcp_config.json');
  fs.writeFileSync(mcpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function listBotMcpServers(cwd: string): McpServerConfig[] {
  const file = readMcpConfigFile(cwd);
  const entries = Object.entries(file.mcpServers ?? {});
  return entries
    .map(([name, cfg]): McpServerConfig => {
      const httpUrl = cfg.url ?? cfg.serverUrl;
      const transport: 'stdio' | 'http' = httpUrl && !cfg.command ? 'http' : 'stdio';
      return {
        name,
        transport,
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args : undefined,
        url: httpUrl,
        env: cfg.env,
        disabled: Boolean(cfg.disabled),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function upsertBotMcpServer(cwd: string, server: McpServerConfig): McpServerConfig {
  const name = sanitizeSlug(server.name);
  const file = readMcpConfigFile(cwd);
  const map = { ...(file.mcpServers ?? {}) };

  if (server.transport === 'http') {
    if (!server.url?.trim()) {
      throw new Error('MCP server URL is required for HTTP transport');
    }
    map[name] = {
      serverUrl: server.url.trim(),
      ...(server.env && Object.keys(server.env).length > 0 ? { env: server.env } : {}),
      ...(server.disabled ? { disabled: true } : {}),
    };
  } else {
    if (!server.command?.trim()) {
      throw new Error('MCP command is required for stdio transport');
    }
    map[name] = {
      command: server.command.trim(),
      args: (server.args ?? []).map((a) => a.trim()).filter(Boolean),
      ...(server.env && Object.keys(server.env).length > 0 ? { env: server.env } : {}),
      ...(server.disabled ? { disabled: true } : {}),
    };
  }

  writeMcpConfigFile(cwd, { mcpServers: map });
  return {
    ...server,
    name,
  };
}

export function deleteBotMcpServer(cwd: string, rawName: string): boolean {
  const file = readMcpConfigFile(cwd);
  const map = { ...(file.mcpServers ?? {}) };
  if (!(rawName in map)) {
    const slug = sanitizeSlug(rawName);
    if (!(slug in map)) return false;
    delete map[slug];
  } else {
    delete map[rawName];
  }
  writeMcpConfigFile(cwd, { mcpServers: map });
  return true;
}

export function inspectBotWorkspace(botId: string, cwd: string): BotWorkspaceMeta {
  const exists = fs.existsSync(cwd);
  const skills = exists ? listBotSkills(cwd) : [];
  const mcpServers = exists ? listBotMcpServers(cwd) : [];
  const workspaceFiles: string[] = [];
  let rulesFile: string | null = null;

  if (exists) {
    const personaRulesPath = path.join(cwd, '.agents', 'rules', 'persona.md');
    if (fs.existsSync(personaRulesPath)) {
      rulesFile = personaRulesPath;
    }

    const workDir = path.join(cwd, 'workspace');
    if (fs.existsSync(workDir)) {
      try {
        for (const entry of fs.readdirSync(workDir, { withFileTypes: true })) {
          workspaceFiles.push(entry.isDirectory() ? `${entry.name}/` : entry.name);
        }
      } catch {
        // ignore
      }
    }
  }

  return {
    botId,
    cwd,
    exists,
    skills,
    mcpServers,
    workspaceFiles,
    rulesFile,
  };
}
