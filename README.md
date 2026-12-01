<p align="center">
  <img src="apps/web/public/takt-wordmark.svg" alt="Takt" width="180" />
</p>

<h3 align="center">Multi-Bot Agent Workspace powered by Google Antigravity CLI (<code>agy</code>)</h3>

<p align="center">
  Self-hosted, mobile-friendly multi-bot workspace where every AI specialist has its own isolated directory, persona rules, skills, MCP servers, model selection, and persistent <code>agy</code> conversation memory — led by a built-in <strong>Chief of Staff</strong> bot.
</p>

<p align="center">
  <img src="docs/screenshots/workspace-hq.png" alt="Takt Multi-Bot Workspace (#hq)" width="100%" />
</p>

---

## Screenshots

| Built-in Document Viewer (`.md`, Code, Image & PDF) | Unified Extensions Studio (Plugins, MCP & Skills) |
| :---: | :---: |
| ![Takt Document Viewer](docs/screenshots/document-viewer.png) | ![Takt Extensions Studio](docs/screenshots/extensions-studio.png) |

| 4-Step Single-Owner Onboarding Wizard |
| :---: |
| ![Takt Onboarding Wizard](docs/screenshots/onboarding.png) |

---

## Highlights

- **Built-in Chief of Staff (`@chief`)**: Pinned lead orchestrator in `#hq`, pre-wired with the local **`takt-control` MCP server** so you can tell `@chief` in plain chat to recruit new bots, install skills or plugins/MCP, create rooms, and delegate work to other bots.
- **Reply-First Multi-Bubble Streaming**: Every bot inherits a global *Reply-First* habit — sending a brief, friendly acknowledgment and plan *before* executing heavy tools, streaming collapsible tool traces live, then closing with a clean summary bubble.
- **Bot-to-Bot Auto-Relay (`@mention`)**: In group rooms with Auto-Relay enabled, bots can mention peer handles to hand off work automatically (with `maxRelayHops` limits, code-block mention filtering, and immediate-sender bounce protection), streamed live over Room SSE.
- **Personal Task Handoffs**: Ask Chief to delegate to a specialist, or ask a bot to continue group work in personal chat. `takt_delegate_task` creates a separate thread for the destination bot using only the supplied brief. Task and report badges show status and link to the thread; completed, failed and canceled results return to the source chat automatically. Ordinary bot posts and group-style delegation into DMs remain blocked. Every bot receives the task-only `takt-tasks` MCP server; Chief also retains its workspace management tools.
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
│   │       ├── routes/             # health, connection, bots, rooms, runs, plugins, models, usage
│   │       └── services/           # dispatcher.ts (Auto-Relay), workspace.ts (.agents/), auth.ts, connection.ts
│   └── web/                        # Vite + React 19 + Tailwind CSS v4 + Motion + Shiki frontend
│       ├── public/                 # favicon.svg, takt-wordmark.svg, PNG icons, manifest.webmanifest
│       └── src/components/         # LeftRail, CanvasHeader, MessageStream, MessageBlock, ComposerDock,
│                                   # RightInspector, ExtensionsModal, UsageModal, ConnectionModal, BotModal,
│                                   # RoomModal, CommandPalette, BotAvatar, AuthGate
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

> **Recommended Setup (Same Machine — Zero SSH):** Install and run Takt on the **same machine** where `agy` CLI is installed and signed in with your Google Account (either your **Windows/macOS PC** or your **Linux VPS**). Takt automatically discovers `agy` and uses its saved Google login directly.

### 1. Install & Sign In to Antigravity CLI (`agy`)

**Prerequisites:** Node.js `>= 20` (tested on Node 22 / 24) and Antigravity CLI (`agy`).

#### Windows (PowerShell)

```powershell
# Install agy CLI (installed to %LOCALAPPDATA%\agy\bin\agy.exe)
irm https://antigravity.google/cli/install.ps1 | iex
```

*(Or via CMD: `curl -fsSL https://antigravity.google/cli/install.cmd -o install.cmd && install.cmd && del install.cmd`)*

Open a **new terminal**, verify, and authenticate once:

```powershell
agy --version
agy                                        # Uses unified auth / opens browser Google OAuth; type /exit when done
agy -p "ping" --output-format stream-json  # Confirm headless streaming works
```

#### Linux VPS / macOS

```bash
# Install agy CLI (installed to ~/.local/bin/agy)
curl -fsSL https://antigravity.google/cli/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"

agy --version
agy                                        # On headless VPS: opens an OAuth URL + one-time code to open in your local browser
agy -p "ping" --output-format stream-json  # Confirm headless streaming works
```

- Takt automatically detects `agy` on `PATH` as well as `%LOCALAPPDATA%\agy\bin\agy.exe` (Windows), `~/.local/bin/agy`, and `/usr/local/bin/agy` (macOS/Linux).
- If `agy` is not installed yet, development mode (`TAKT_AGY_MODE=auto`) falls back cleanly to the local NDJSON simulator (`mock-agy.mjs`) so you can still test the full UI and streaming pipeline.

### 2. Local Development

```bash
# 1. Install workspace dependencies
npm install

# 2. Build shared types package (required once on a fresh clone)
npm --workspace @takt/shared run build

# 3. (Optional) Copy environment config
cp .env.example .env

# 4. Run API server (:3001) and Vite dev server (:5173)
npm run dev
```

- **Dev UI**: `http://localhost:5173`
- **API Server**: `http://localhost:3001`

### 3. Production Build & Run (Single Port)

```bash
npm install
npm run build
npm run start
```

Serves both the REST/SSE API and the compiled static web app on **`http://127.0.0.1:3001`** (accessible via `http://<host>:3001`).

> **Windows PowerShell tip**: If PowerShell execution policy blocks `npm.ps1`, use `npm.cmd install`, `npm.cmd run build`, `npm.cmd run test`, or run directly with `node scripts/dev.mjs` / `node apps/server/dist/index.js`.

### 4. Connection Settings (Local & Optional Remote SSH)

- During **First-Run Setup** or anytime from the **plug icon** in the bottom-left sidebar (or `Cmd/Ctrl + K` → *Koneksi agy CLI*), you can switch execution mode (`Strict CLI`, `Auto`, `Simulator`), customize the local `agy` binary path, or optionally connect to a remote `agy` binary over SSH (`BatchMode` / SSH key), with live **Test Connection** and SQLite persistence.

---

## Chief-First Onboarding & Permission Policies

On a fresh workspace, Takt intentionally starts **clean with ONLY `@chief` (Chief of Staff)** in `#hq` — no pre-made default bots cluttering your sidebar:

| Bot | Role | Default Policy | Built-in Extensions |
| :--- | :--- | :--- | :--- |
| **`@chief`** | Chief of Staff — greets you in `#hq`, asks what bots you need, recruits specialists, installs skills & plugins, and commands the team | `full` | `chief-of-staff` skill, `takt-control` MCP |

Tell `@chief` in plain chat what kind of specialists you need (or click **`+` → Bot Baru** in the sidebar). Every newly recruited bot automatically gets its own isolated `bots/<handle>/.agents/` directory, a direct message room, and membership in `#hq`.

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
| `/api/health` | `GET` | Server uptime, `agy` mode (`cli` \| `mock`), transport (`local` \| `ssh`), target label, version, active runs, auth status |
| `/api/connection` | `GET`, `PATCH` | Read or update persisted `agy` CLI connection settings (`local` / `ssh`, mode, binary path, SSH details) |
| `/api/connection/test` | `POST` | Test candidate or current `agy` CLI connection without overwriting saved settings |
| `/api/auth/status` | `GET` | Check `needsSetup`, `authRequired`, `authenticated`, and current Owner profile |
| `/api/auth/setup` | `POST` | Register the first Owner account + optional initial `connection` config (auto-locks permanently with `403` once created) |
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
| `TAKT_AGY_BIN` | `agy` | Explicit path to the local `agy` executable if not on `PATH` |
| `TAKT_PRINT_TIMEOUT` | `300s` | Per-run timeout passed to `agy --print-timeout` |
| `TAKT_AGY_TRANSPORT` | `local` | Default CLI transport (`local` or `ssh`; overridable via Web UI & persisted in SQLite) |
| `TAKT_SSH_HOST` | *(empty)* | Optional SSH host / IP / `~/.ssh/config` alias for remote `agy` execution |
| `TAKT_SSH_PORT` | `22` | Optional SSH port |
| `TAKT_SSH_USER` | *(empty)* | Optional SSH username |
| `TAKT_SSH_KEY` | *(empty)* | Optional SSH private key path (`IdentityFile`) |
| `TAKT_SSH_AGY_BIN` | `agy` | Remote `agy` binary path on the SSH host |
| `TAKT_SSH_BOTS_DIR` | `~/takt-bots` | Remote workspace base directory per bot handle |
| `TAKT_DISABLE_AUTH` | `false` | Set `true` only to bypass the login screen in isolated local development |
| `TAKT_AUTH_PASSWORD` | *(empty)* | Optional fallback login password (also accepted as Bearer token) |
| `TAKT_AUTH_TOKEN` | *(empty)* | Optional API Bearer token |
| `TAKT_SESSION_SECRET` | *(auto-generated)* | HMAC signing secret for `takt_session` cookies (auto-generated & persisted in SQLite if omitted) |

---

## Security & Server Deployment

> **Single-Owner First-Run Auth**: On a fresh instance, the first person to open Takt creates the single **Owner** account (`Nama`, `Username`, `Password`, hashed with `crypto.scrypt`). Immediately afterwards, `POST /api/auth/setup` is **permanently locked (`403`)** and only **Sign In** remains available.
>
> Because `agy` can read/write files and execute terminal commands, always place Takt behind **HTTPS** (Caddy / Nginx / Cloudflare Tunnel) or a private VPN (**Tailscale**).

### Option A — Linux VPS (Node.js + PM2 or `systemd`, Recommended)

Running Takt directly under the **same Linux user** that authenticated `agy` is the cleanest VPS setup (no container credential mounting needed):

```bash
# 1. Install & sign in to agy CLI on the VPS (shows URL + one-time code to complete in your browser)
curl -fsSL https://antigravity.google/cli/install.sh | bash
export PATH="$HOME/.local/bin:$PATH"
agy
agy -p "ping" --output-format stream-json

# 2. Clone, configure, and build Takt
git clone <your-repo-url> taktbot
cd taktbot
cp .env.example .env
# Edit .env: set NODE_ENV=production and TAKT_AGY_MODE=cli
npm install
npm run build

# 3. Run persistently with PM2 (or systemd)
npm install -g pm2
pm2 start apps/server/dist/index.js --name takt
pm2 save
pm2 startup
```

<details>
<summary>Alternative: <code>systemd</code> user service unit (<code>~/.config/systemd/user/takt.service</code>)</summary>

```ini
[Unit]
Description=Takt Multi-Bot Workspace
After=network-online.target

[Service]
Type=simple
WorkingDirectory=/home/ubuntu/taktbot
Environment=NODE_ENV=production
Environment=TAKT_AGY_MODE=cli
Environment=PATH=/home/ubuntu/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/node /home/ubuntu/taktbot/apps/server/dist/index.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now takt
```

</details>

Then expose port `3001` safely via **Tailscale** (`http://<tailscale-ip>:3001`) or a reverse proxy with HTTPS (make sure SSE buffering is disabled, e.g. `proxy_buffering off;` in Nginx, or standard `reverse_proxy localhost:3001` in Caddy), open the Web UI, and complete the one-time **Create Owner Account** screen.

### Option B — Docker Compose (All-in-One with `agy` CLI Pre-Installed)

The `Dockerfile` installs the official Antigravity CLI (`agy`) directly inside the non-root container (`uid=1001`) and persists your SQLite DB (`takt_data`), bot workspaces (`takt_bots`), and `agy` credentials (`takt_gemini`) across restarts and rebuilds:

```bash
# 1. Build and start the container (includes Node 22 + Takt + agy CLI)
docker compose up -d --build

# 2. Sign in to agy CLI inside the container once (prints an OAuth URL + one-time code to open in your browser)
docker compose exec -it takt agy

# 3. Verify headless execution inside the container
docker compose exec takt agy -p "ping" --output-format stream-json
```

> By default `docker-compose.yml` binds to `127.0.0.1:3001` for safety (ready for Caddy / Nginx / Cloudflare Tunnel). To bind on all interfaces (e.g. over Tailscale), set `TAKT_BIND_ADDR=0.0.0.0` in `.env`.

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

---

## Disclaimer & Terms Compliance

Takt is an **independent, unofficial, single-owner self-hosted UI** built around the official Google Antigravity CLI (`agy -p ... --output-format stream-json`). It is **not affiliated with or endorsed by Google**.

- Takt does **not** extract, proxy, or redistribute Antigravity OAuth tokens — it invokes the official `agy` binary directly on your machine.
- Use Takt strictly for **single-owner personal automation** or backed by an explicit **Gemini API key (`GEMINI_API_KEY`) / Vertex AI / Gemini Enterprise** setup. Do **not** expose a personal Google Account subscription as a shared multi-user/public service, and always comply with the [Google Antigravity Terms of Service](https://antigravity.google/terms).
