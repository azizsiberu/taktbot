# Takt — Multi-Bot Agent Workspace

Self-hosted multi-bot agent workspace built on top of **Antigravity CLI (`agy`)**. Each bot owns an isolated workspace directory (`bots/<handle>`), `.gemini/rules/persona.md`, permission policy, model override, and persistent `agy` conversation memory per room.

## Architecture

- **`packages/shared`** — Shared TypeScript domain models, SSE event protocol, and editorial presets.
- **`apps/server`** — Hono + Node.js + SQLite (`better-sqlite3` + Drizzle ORM) server:
  - `AgyRunner`: spawns `agy -p ... --output-format stream-json` (`shell: false`), parses NDJSON events (`init`, `step_update`, `result`), tracks active PIDs, and supports graceful `SIGTERM` → `SIGKILL` cancellation.
  - `SessionQueue`: per-`(roomId, botId)` lock queue — parallel across bots in group rooms, serialized per session.
  - `MessageDispatcher`: `@mention` multi-bot routing with automatic recent group-room context handoff.
  - Optional HMAC cookie / Bearer token auth middleware (`TAKT_AUTH_PASSWORD` / `TAKT_AUTH_TOKEN`).
- **`apps/web`** — Vite + React 19 + Tailwind CSS v4 + `motion` + `shiki`:
  - True Neutral Obsidian design system (`#0A0A0A` / `#111111` / `#181818`, hairline `1px` borders, `Bricolage Grotesque`, `Instrument Sans`, `IBM Plex Mono`).
  - 3-pane studio layout: Left Rail, Document-Stream Timeline canvas, toggleable Right Inspector (`Cmd/Ctrl+I`), and Command Palette (`Cmd/Ctrl+K`).

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

- Web UI: `http://localhost:5173`
- API Server: `http://localhost:3001`

By default in development (`TAKT_AGY_MODE=auto`), Takt executes the real `agy` binary whenever it is present on `PATH`. If `agy` is not installed locally, it automatically falls back to a child-process NDJSON simulator speaking the identical `agy --output-format stream-json` protocol (indicated by the `sim` badge in the bottom-left rail).

## Production Deployment

1. Copy `.env.example` to `.env` and set strong `TAKT_AUTH_PASSWORD` and `TAKT_SESSION_SECRET` values.
2. Verify headless `agy` authentication on the host:
   ```bash
   agy -p "ping" --output-format stream-json
   ```
3. Bind Takt behind Cloudflare Access, Tailscale, or a TLS reverse proxy — never expose an unauthenticated `agy` runner directly to the public internet.
4. Build and run with Docker Compose:
   ```bash
   docker compose up -d --build
   ```

## Scripts

```bash
npm run dev        # Run server (3001) + web (5173) concurrently
npm run build      # Build shared, server, and web bundles
npm run typecheck  # Typecheck all workspaces
npm run test       # Run AgyRunner, NDJSON parser, queue, and Hono API tests
```
