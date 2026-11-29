<p align="center">
  <img src="apps/web/public/takt-wordmark.svg" alt="Takt" width="180" />
</p>

<h3 align="center">Multi-Bot Agent Workspace powered by Google Antigravity CLI (<code>agy</code>)</h3>

<p align="center">
  Self-hosted, mobile-friendly multi-bot workspace where every AI specialist has its own isolated directory, persona rules, skills, MCP servers, model selection, and persistent <code>agy</code> conversation memory — led by a built-in <strong>Chief of Staff</strong> bot.
</p>

---

## Highlights

- **Built-in Chief of Staff (`@chief`)**: Pinned lead orchestrator in `#hq`, pre-wired with the local **`takt-control` MCP server** so you can tell `@chief` in plain chat to recruit new bots, install skills or plugins/MCP, create rooms, and delegate work to other bots.
- **Reply-First Multi-Bubble Streaming**: Every bot inherits a global *Reply-First* habit — sending a brief, friendly acknowledgment and plan *before* executing heavy tools, streaming collapsible tool traces live, then closing with a clean summary bubble.
- **Bot-to-Bot Auto-Relay (`@mention`)**: In group rooms with Auto-Relay enabled, bots can mention peer handles to hand off work automatically (with `maxRelayHops` limits, code-block mention filtering, and immediate-sender bounce protection), streamed live over Room SSE.
- **Independent Model per Bot (Live `agy models`)**: Dynamically loads all models available on your Antigravity account (Gemini 4 Neon/Carbon/Argon/Hydrogen, Orchestrator, Gemini Flash, Claude Opus/Sonnet, GPT-OSS) so each bot can run on a different model.
- **Unified Extensions Studio (`Plugins & MCP` + `Skills`)**:
  - One-click installation and toggling of global `agy` plugins (**Google Workspace**: Gmail, Drive, Docs, Sheets, Slides, Calendar; plus Notion, Figma, Cloudflare, Chrome DevTools, ClickUp, or custom targets).
  - Per-bot MCP servers (`stdio` & Streamable HTTP) written directly to `.agents/mcp_config.json`.
  - Per-bot Skills written to `.agents/skills/<slug>/SKILL.md` via 1-click Skill Library, URL/GitHub `SKILL.md` import, custom Markdown editor, or by asking `@chief`.
- **Live Usage & Quota Dashboard**: Combines real Antigravity account limits (`agy -p /usage` Weekly & 5-Hour Remaining % with reset countdowns + `/credits`) with per-bot SQLite token telemetry (`input`, `output`, `thinking`, `cache_read`, `runs`).
- **Approachable Chat-First & Mobile-Friendly UI**: Google Material 3 Expressive bot avatars (with automatic monograms for custom bots), floating pill header & composer, on-demand Inspector drawer (`Cmd/Ctrl + I`), `Cmd/Ctrl + K` Command Palette, and PWA support (`100dvh` drawers, `manifest.webmanifest`, SVG + PNG icons).

---

## Architecture

```mermaid
flowchart LR
    UI["Web App (Vite + React 19 + Motion + Shiki)"] <-->|"REST + Room/Run SSE"| API["Takt Server (Hono + Node/TS)"]
    API <--> DB["SQLite WAL (Drizzle ORM)"]
    API --> Q["Per-Session Lock Queue"]
    Q --> R1["AgyRunner: @chief (cwd: bots/chief)"]
    Q --> R2["AgyRunner: @coder (cwd: bots/coder)"]
    Q --> R3["AgyRunner: @ops (cwd: bots/ops)"]
    R1 --> CLI1["agy -p ... --output-format stream-json"]
    R2 --> CLI2["agy -p ... --output-format stream-json"]
    R3 --> CLI3["agy -p ... --output-format stream-json"]
    CLI1 <-->|"stdio MCP"| CTL["takt-control-mcp.mjs"]
    CTL -->|"Local API (Internal Bearer)"| API
```

### Monorepo Structure

```text
taktbot/
├── packages/
│   └── shared/                     # Shared TypeScript models, SSE events, catalogs & templates
├── apps/
│   ├── server/                     # Hono API, SQLite/Drizzle, AgyRunner, Dispatcher, MCP server
│   │   └── src/
│   │       ├── db/                 # Schema, WAL bootstrap, migrations, default seeds (@chief, #hq, ...)
│   │       ├── mcp/                # takt-control-mcp.mjs (zero-dependency stdio MCP for @chief)
│   │       ├── runner/             # agy-runner.ts, agy-parser.ts, queue.ts, stream-hub.ts, mock-agy.mjs
│   │       ├── routes/             # health, bots, rooms, runs, plugins, models, usage
│   │       └── services/           # dispatcher.ts (Auto-Relay), workspace.ts (.agents/), auth.ts
│   └── web/                        # Vite + React 19 + Tailwind CSS v4 + Motion + Shiki frontend
│       ├── public/                 # favicon.svg, takt-wordmark.svg, PNG icons, manifest.webmanifest
│       └── src/components/         # LeftRail, CanvasHeader, MessageStream, MessageBlock, ComposerDock,
│                                   # RightInspector, ExtensionsModal, UsageModal, BotModal, RoomModal,
│                                   # CommandPalette, BotAvatar, AuthGate
├── scripts/
│   ├── dev.mjs                     # Concurrent server + web dev runner
│   └── generate-icons.mjs          # Generates pixel-crisp PNG favicon & PWA icons
├── Dockerfile                      # Multi-stage non-root production image
├── docker-compose.yml              # Hardened VPS deployment manifest
└── .env.example                    # Configuration template
```

### Bot Workspace Layout (`.agents/`)

Each bot automatically receives an isolated workspace aligned with Antigravity CLI's official `.agents/` convention:

```text
bots/
├── chief/
│   ├── .agents/
│   │   ├── rules/persona.md        # Chief of Staff persona + Reply-First habit
│   │   ├── skills/chief-of-staff/SKILL.md
│   │   └── mcp_config.json         # Auto-wired takt-control MCP server
│   └── workspace/
├── coder/
│   ├── .agents/
│   │   ├── rules/persona.md
│   │   ├── skills/repo-audit/SKILL.md
│   │   └── mcp_config.json
│   └── workspace/
└── <custom-bot>/                   # Auto-scaffolded when created via UI or @chief
```

---

## Quick Start

### Prerequisites

- **Node.js `>= 20`** (tested on Node 22 / 24)
- **Antigravity CLI (`agy`)** installed and authenticated once interactively (`agy`)
  - Takt automatically discovers `agy` on `PATH` as well as standard install paths (`%LOCALAPPDATA%\agy\bin\agy.exe` on Windows, `~/.local/bin/agy` and `/usr/local/bin/agy` on macOS/Linux).
  - If `agy` is not installed yet, development mode (`TAKT_AGY_MODE=auto`) falls back cleanly to a local NDJSON protocol simulator (`mock-agy.mjs`) so you can still test the full UI and streaming pipeline.

### Local Development

```bash
# 1. Install workspace dependencies
npm install

# 2. (Optional) Copy environment config
cp .env.example .env

# 3. Run API server (:3001) and Vite dev server (:5173)
npm run dev
```

- **Dev UI**: `http://localhost:5173`
- **API Server**: `http://localhost:3001`

### Production Build & Run (Single Port)

```bash
npm run build
npm run start
```

Serves both the REST/SSE API and the compiled static web app on **`http://127.0.0.1:3001`**.

> **Windows PowerShell tip**: If script execution policy blocks `npm.ps1`, run `npm.cmd install`, `npm.cmd run build`, `npm.cmd run test`, or start directly with `node scripts/dev.mjs` / `node apps/server/dist/index.js`.

---

## Default Bots & Permission Policies

Takt seeds five starter bots out of the box (and preserves your existing bots across restarts):

| Bot | Role | Default Policy | Starter Extensions |
| :--- | :--- | :--- | :--- |
| **`@chief`** | Chief of Staff — lead orchestrator in `#hq` | `full` | `chief-of-staff` skill, `takt-control` MCP |
| **`@coder`** | Architecture, refactors, debugging, code reviews | `workspace` | `repo-audit`, `pr-review`, `filesystem` MCP |
| **`@research`** | Read-only synthesis, source auditing, briefs | `read-only` | `source-synthesis`, `fetch` MCP |
| **`@ops`** | Deployments, Docker, logs, incident triage | `sandbox` | `docker-triage`, `memory` MCP |
| **`@writer`** | Docs, changelogs, specs, communication | `read-only` | `changelog-style` |

### Permission Policy Mapping to `agy` CLI

| Takt Policy | `agy` CLI Flags Passed (`shell: false`) | Behavior |
| :--- | :--- | :--- |
| `read-only` | `--mode plan` | Safe inspection & planning; no file edits or shell execution |
| `workspace` | `--mode accept-edits --settings '{"toolPermission":"always-proceed","allowNonWorkspaceAccess":false}'` | Autonomous file edits & commands scoped strictly inside the bot's workspace |
| `sandbox` | `--sandbox` | Executes commands inside OS terminal sandbox containment |
| `full` | `--dangerously-skip-permissions` | Auto-approves all tools & MCP servers (used by `@chief` for `takt-control`) |

---

## Chief of Staff (`takt-control`) MCP Tools

`@chief` has native access to Takt through `apps/server/src/mcp/takt-control-mcp.mjs`:

| Tool | Purpose |
| :--- | :--- |
| `takt_list_bots` | Inspect all configured bots, models, and permission policies |
| `takt_create_bot` | Recruit a new specialist bot (auto-scaffolds `bots/<handle>/.agents/` + DM room) |
| `takt_update_bot` | Update a bot's name, tagline, model, permission policy, or persona rules |
| `takt_install_skill` | Install a skill onto any bot from Markdown content or a raw/GitHub `SKILL.md` URL |
| `takt_list_plugins` | View installed global `agy` plugins and catalog items |
| `takt_install_plugin` | Install an `agy` plugin/MCP (e.g. `gmail@antigravity-plugins-official`) |
| `takt_configure_mcp` | Add or update a per-bot MCP server in `.agents/mcp_config.json` |
| `takt_list_rooms` | List all group and direct rooms |
| `takt_create_room` | Create a new multi-bot group room or 1-on-1 room |
| `takt_delegate` | Dispatch a directive to one or more bots inside a room |

---

## API & SSE Reference

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Server uptime, `agy` mode (`cli` \| `mock`), version, active runs, auth status |
| `/api/auth/status` | `GET` | Check `needsSetup`, `authRequired`, `authenticated`, and current Owner profile |
| `/api/auth/setup` | `POST` | Register the first Owner account (auto-locks permanently with `403` once created) |
| `/api/auth/login` | `POST` | Authenticate with Owner `username` & `password` (sets signed `HttpOnly` cookie) |
| `/api/auth/logout` | `POST` | Clear session cookie |
| `/api/bots` | `GET`, `POST` | List bots / create bot (auto-scaffolds `.agents/` & DM room) |
| `/api/bots/:id` | `PATCH`, `DELETE` | Update persona, model, permission policy, rules / delete bot |
| `/api/bots/:id/workspace` | `GET` | Inspect local `.agents/skills/`, `.agents/mcp_config.json`, and workspace files |
| `/api/bots/:id/skills` | `POST` | Create or update a local `SKILL.md` |
| `/api/bots/:id/skills/import-url` | `POST` | Fetch & install a `SKILL.md` from a raw URL or GitHub file link |
| `/api/bots/:id/skills/:slug` | `DELETE` | Delete a bot skill |
| `/api/bots/:id/mcp` | `POST` | Add or update a per-bot MCP server (`stdio` or Streamable `http`) |
| `/api/bots/:id/mcp/:name` | `DELETE` | Remove a per-bot MCP server |
| `/api/rooms` | `GET`, `POST` | List rooms (with previews & `agy` session IDs) / create group or DM room |
| `/api/rooms/:id` | `PATCH`, `DELETE` | Update room title, participants, `autoRelay`, `maxRelayHops` / delete room |
| `/api/rooms/:id/messages` | `GET`, `POST` | Fetch message history / dispatch prompt (parses `@mention`, returns `{ userMessage, runs }`) |
| `/api/rooms/:id/events` | `GET` (SSE) | Live room event stream (real-time deltas, tool traces, and bot-to-bot handoffs) |
| `/api/rooms/:id/reset` | `POST` | Clear persisted `agy_conversation_id` for a bot or room |
| `/api/rooms/:id/export` | `GET` | Download the full room thread as Markdown |
| `/api/runs` | `GET` | List currently running `agy` processes and PIDs |
| `/api/runs/:runId/stream` | `GET` (SSE) | Per-run SSE stream with replay buffer |
| `/api/runs/:runId/cancel` | `POST` | Cancel active `agy` run (`SIGTERM` with 3s `SIGKILL` fallback) |
| `/api/plugins` | `GET` | List installed global `agy` plugins (`agy plugin list --json`) + curated catalog |
| `/api/plugins/install` | `POST` | Install a plugin (`agy plugin install <target>`) |
| `/api/plugins/:name/enable` | `POST` | Enable an installed `agy` plugin |
| `/api/plugins/:name/disable` | `POST` | Disable an installed `agy` plugin |
| `/api/plugins/:name` | `DELETE` | Uninstall an `agy` plugin |
| `/api/models` | `GET` | Dynamic list of available models from `agy models` (cached 5m; `?refresh=1` to bust) |
| `/api/usage` | `GET` | Live `agy /usage` + `/credits` quotas combined with SQLite per-bot token telemetry |

---

## Configuration (`.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | HTTP listen port |
| `HOST` | `0.0.0.0` | HTTP bind host |
| `NODE_ENV` | `development` | `development` or `production` |
| `TAKT_DATA_DIR` | `./data` | Directory for SQLite database (`takt.db`) |
| `TAKT_BOTS_DIR` | `./bots` | Root directory for per-bot isolated workspaces |
| `TAKT_AGY_MODE` | `auto` (dev) / `cli` (prod) | `cli` (strict real `agy`), `auto` (real `agy` if found, else mock), or `mock` |
| `TAKT_AGY_BIN` | `agy` | Explicit path to the `agy` executable if not on `PATH` |
| `TAKT_PRINT_TIMEOUT` | `300s` | Per-run timeout passed to `agy --print-timeout` |
| `TAKT_AUTH_PASSWORD` | *(empty)* | Enable login gate with password (also accepted as Bearer token) |
| `TAKT_AUTH_TOKEN` | *(empty)* | Enable Bearer token authentication |
| `TAKT_SESSION_SECRET` | *(dev fallback)* | HMAC signing secret for `takt_session` cookies (change in production!) |

---

## Security & Server Deployment

> **Single-Owner First-Run Auth**: On a fresh instance, the first person to open Takt creates the single **Owner** account (`Nama`, `Username`, `Password`, hashed with `crypto.scrypt`). Immediately afterwards, `POST /api/auth/setup` is **permanently locked (`403`)** and only **Sign In** remains available.
>
> Because `agy` can read/write files and execute terminal commands, always place Takt behind **HTTPS** (Nginx/Caddy/Cloudflare Access) or a private VPN (**Tailscale**).

1. **Verify headless `agy` auth on the target host** (run as the same OS user that runs Takt):
   ```bash
   agy                                       # Interactive / Remote SSH OAuth login
   agy -p "ping" --output-format stream-json # Confirm headless execution succeeds
   ```
2. **Start Takt** (`npm run build && npm run start` or via Docker Compose):
   - Open the web UI and complete the one-time **Create Owner Account** screen — registration locks automatically once created.
   - *(Optional)* Set `TAKT_DISABLE_AUTH=true` only for isolated local development.
3. **Deploy with Docker Compose**:
   - Uncomment the `~/.gemini` and `agy` binary volume mounts in `docker-compose.yml` if running host-installed `agy` credentials inside the non-root container (`uid=1001`).
   ```bash
   docker compose up -d --build
   ```

---

## Keyboard Shortcuts & Scripts

| Shortcut | Action |
| :--- | :--- |
| `Cmd / Ctrl + K` | Open Command Palette (jump to bot/room, Extensions, Usage, kill active run) |
| `Cmd / Ctrl + I` | Toggle Bot Inspector drawer (model, permissions, session reset, export MD, PID) |
| `@` in composer | Open `@mention` bot autocomplete |
| `Enter` / `Shift + Enter` | Send message / insert newline |

```bash
npm run dev        # Run API server (:3001) + Vite dev server (:5173)
npm run build      # Build @takt/shared, @takt/server, and @takt/web
npm run typecheck  # Typecheck all workspaces
npm run test       # Run parser, AgyRunner, queue, Auto-Relay, Skills/MCP, and takt-control MCP tests
npm run start      # Run compiled production server (:3001)
```
