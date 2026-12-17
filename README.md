<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

English | [日本語](./README.ja.md)

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
![LeRobot v3.0+](https://img.shields.io/badge/LeRobot-v3.0%2B-orange)
![Python 3.11–3.13](https://img.shields.io/badge/Python-3.11%E2%80%933.13-blue)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green)
[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/bNm4q7dyn)
[![X](https://img.shields.io/badge/X-@Rovon__ai-000000?logo=x&logoColor=white)](https://x.com/Rovon_ai)

**Rovon** (`Rovon-AI/rovon`) is a web platform for inspecting, curating, and collaborating on **LeRobot v3.0+** robotics datasets. It reads and writes standard Parquet, MP4, and JSON files directly—without depending on `lerobot` or `torch`—and serves both the API and UI from a single-origin FastAPI process.

<!--
  Demo Media Placeholder:
  GitHub READMEs may not expand relative-path MP4 files into an inline video player.
  When publishing, upload the MP4 to a GitHub Issue/PR comment and replace `src` with the generated URL.
  <p align="center">
    <video src="./docs/images/rovon-demo.mp4" controls width="840"></video>
  </p>
-->

---

## What You Can Do

### 1. Multimodal Inspection Studio (robotics visualizer workflow)
- **60fps Synchronized Playback**: Play back multi-camera video (`0.5x`–`2x` speed, frame stepping) smoothly in the browser without UI stutter.
- **Flexible Camera Workspace**: Arrange cameras with horizontal/vertical splits, drag-and-drop reordering, resizable dividers, Focus (pin one camera large with others as draggable PiP), Solo view (`Esc`), and one-click `Reset layout`.
- **Telemetry & Fast Episode Browsing**: Inspect `observation.state` / `action` waveforms with click-and-drag seeking, and flip through 10,000–100,000 episodes quickly with arrow keys.

### 2. Non-Destructive Timeline Curation & Frame-Exact Export (DAW / video-editor workflow)
- **Source Files Stay Untouched**: Curated edits are stored separately from the original dataset on disk, so re-scanning datasets preserves existing edits.
- **Timeline Editing**: Trim (`I` / `O`), Split (`S`), Merge multiple episodes, edit task instructions, soft-delete, and use up to 30 levels of per-tab Undo / Redo.
- **Frame-Exact LeRobot v3.0+ ZIP Export**: Export trimmed and merged episodes as a re-indexed, training-ready LeRobot v3.0+ ZIP archive without frame drift.

### 3. Team Governance & Real-Time Collaboration (Git / collaborative web-app workflow)
- **Team Workspaces & Granular Permissions**: Organize datasets under `Personal` and shared teams with role-based access control and per-member permission overrides.
- **Live Presence & Sync**: See which teammates are viewing or editing an episode, jump to their active episode in one click, and receive live updates while browsing.
- **Safe Concurrent Editing**: Independent edits (such as task text vs. clip trims) merge automatically; conflicting edits open a diff modal to adopt latest, overwrite, or skip.

<!--
  Studio Screenshot Placeholder (uncomment and update the path once added)
  <p align="center">
    <img src="./docs/images/studio-overview.png" alt="Rovon Curation Studio" width="840" />
  </p>
-->

---

## Quick Start

### Prerequisites
- **PostgreSQL** (16+ recommended)
- **uv** (Python 3.11–3.13; backend pins `3.12` via `.python-version`)
- **Node.js** 22+ (`22.12+` recommended) & **npm**

Run all commands below from the `Rovon/` repository root.

### 1. Start PostgreSQL & Configure `.env`

The fastest way to spin up a local database is Docker:

```bash
docker run -d --name rovon-postgres \
  -e POSTGRES_USER=rovon \
  -e POSTGRES_PASSWORD=your_password \
  -e POSTGRES_DB=rovon \
  -p 5432:5432 \
  -v rovon_pgdata:/var/lib/postgresql/data \
  postgres:16
```

Copy [`.env.example`](./.env.example) to `.env` and set `DATABASE_URL` (use the `postgresql+psycopg://` scheme for SQLAlchemy + `psycopg` v3):

```bash
cp .env.example .env
```

```dotenv
DATABASE_URL=postgresql+psycopg://rovon:your_password@localhost:5432/rovon
```

If your password contains URL-reserved characters (`%`, `@`, `:`, `/`, `?`, `#`, `&`, `+`), URL-encode it first (`python3 -c "from urllib.parse import quote_plus; print(quote_plus('p@ss#word'))"`).

<details>
<summary>Using a local PostgreSQL installation (Ubuntu/Debian, macOS, Windows) instead of Docker</summary>

1. Install and start PostgreSQL:

   - **Ubuntu / Debian**:

     ```bash
     sudo apt update && sudo apt install -y postgresql postgresql-contrib
     sudo systemctl enable --now postgresql
     ```

   - **macOS (Homebrew)**:

     ```bash
     brew install postgresql@16
     brew services start postgresql@16
     ```

     *(If `psql` is not found, add `$(brew --prefix postgresql@16)/bin` to your `PATH`.)*

   - **Windows**: Install via the [official PostgreSQL installer](https://www.postgresql.org/download/windows/) or `winget install PostgreSQL.PostgreSQL.16`.

2. Create the `rovon` user and database (tables are created automatically on server startup):

   ```bash
   # Ubuntu / Debian: sudo -u postgres psql
   # macOS / Windows: psql postgres
   CREATE USER rovon WITH PASSWORD 'your_password';
   CREATE DATABASE rovon OWNER rovon;
   \q
   ```

</details>

### 2. Install & Build

```bash
# Backend dependencies
uv sync --project backend

# Frontend static SPA bundle (outputs to frontend/dist/)
cd frontend && npm install && npm run build && cd ..
```

### 3. Run Rovon

```bash
uv run --project backend rovon
```

Open **`http://localhost:8000`** in your browser (or `http://<server-ip>:8000` on your LAN). FastAPI serves both the built UI and `/api/*` from a single origin and port—no reverse proxy or CORS setup required.

<details>
<summary>Access URLs, Frontend HMR mode, & operational notes (Rescan, Default team, Git LFS)</summary>

| Interface / API | Local Machine | LAN / Shared Server | Notes |
| :--- | :--- | :--- | :--- |
| **Rovon Web UI** | `http://localhost:8000` | `http://<server-ip>:8000` | Main 3-pane Studio served by FastAPI |
| **API Docs (Swagger UI)** | `http://localhost:8000/docs` | `http://<server-ip>:8000/docs` | Disable with `ROVON_ENABLE_DOCS=false` |
| **Health Check** | `http://localhost:8000/health` | `http://<server-ip>:8000/health` | Returns `{"status": "ok"}` |
| **Frontend Dev (HMR)** | `http://localhost:3000` | `http://<server-ip>:3000` | Run `cd frontend && npm run dev` alongside `:8000` |

- **Live Dataset Updates**: Datasets are stored in isolated per-team paths (`./data/datasets/<team_id>/<dataset_id>`). Adding or updating datasets on disk does not require a server restart—click **Rescan** in the Studio header (or call `POST /api/scan?team_id=...`).
- **Teams & Default Owner**: On startup, existing databases auto-migrate to `Team → Dataset` workspaces (`Personal` per user + shared `Default`). Set the `Default` team owner via `ROVON_INITIAL_OWNER_USERNAME` or `uv run --project backend python -m rovon_server.team_cli set-default-owner <username>`.
- **Hugging Face Datasets (Git LFS)**: When cloning from Hugging Face Hub, run `git lfs pull` inside the dataset directory (or use `hf download`) so `.parquet` and `.mp4` files are not left as LFS pointers.

</details>

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Step backward / forward 1 frame |
| `↑` / `↓` | Switch to previous / next episode |
| `I` / `O` | Set Trim In / Out at current frame |
| `S` | Split episode at current frame |
| `Delete` / `Backspace` | Soft-delete selected episode |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Y` / `Cmd+Shift+Z` | Redo |
| `Esc` | Exit Solo camera view |

---

## Configuration & Development

<details>
<summary>Environment Variables (click to expand)</summary>

| Variable | Required / Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Required** | PostgreSQL URL (`postgresql+psycopg://<user>:<password>@<host>:<port>/<dbname>`) |
| `ROVON_HOST` | `0.0.0.0` | Bind host used by `rovon` CLI |
| `ROVON_PORT` | `8000` | Bind port used by `rovon` CLI |
| `ROVON_FRONTEND_DIST_DIR` | `<repo>/frontend/dist` | Built frontend directory served by FastAPI |
| `ROVON_ENABLE_DOCS` | `true` | Expose Swagger UI (`/docs`), ReDoc (`/redoc`), and `/openapi.json` |
| `ROVON_DATASETS_DIR` | `<repo>/data/datasets` | Root directory for datasets |
| `ROVON_CACHE_DIR` | `<repo>/data/.rovon_cache` | Cache directory for lazy-generated sprite sheets and `TLB1` telemetry blocks |
| `ROVON_BACKEND_URL` | `http://127.0.0.1:8000` | Backend target for Vite dev server `/api` proxy (HMR only) |
| `ROVON_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed CORS origins (HMR or split-origin clients) |
| `VITE_API_URL` | `""` (same-origin `/api/*`) | Only needed for split-origin frontend builds |
| `ROVON_DEV_AUTH_MODE` | `false` | Enables local dev-only one-click login (`POST /api/auth/dev-login`). Keep `false` in shared/production environments |
| `ROVON_ALLOW_REGISTRATION` | `true` | Allow self-service account registration on the login page |
| `ROVON_SESSION_TTL_HOURS` | `168` | Password session lifetime in hours (`1`–`720`) |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | Dev Mode session lifetime in hours (`1`–`168`) |
| `ROVON_COOKIE_SECURE` | `auto` | Session cookie `Secure` flag (`auto` checks HTTPS / `X-Forwarded-Proto`) |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | Auto-add new users to the shared `Default` team as `viewer` |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | Assigns `owner` of the `Default` team on startup when no owner is set |

</details>

<details>
<summary>Repository Layout & Verification Commands (click to expand)</summary>

```text
Rovon/
├── backend/                  # FastAPI backend, PostgreSQL ORM, LeRobot v3.0+ I/O
├── frontend/                 # Vite + React 19 + React Router SPA (builds to frontend/dist/)
├── docs/                     # Architecture, schema, API/RBAC, and design docs (EN & docs/ja/)
├── scripts/                  # Full-stack verification scripts
├── data/datasets/            # Local datasets directory (git-ignored)
├── .env.example              # Environment variable template
├── CONTRIBUTING.md           # Contribution & architecture guide
└── LICENSE                   # Apache License 2.0
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for contribution guidelines. Run the full verification suite with:

```bash
cd backend && uv run ruff check src tests && uv run python -m unittest discover -s tests
cd frontend && npm run lint && npx tsc --noEmit && npm run test && npm run build
cd frontend && npm run test:e2e
bash scripts/run_fullstack_e2e.sh
```

</details>

---

## Documentation

Deep-dive architecture, schema, and collaboration specs live in [`docs/`](./docs/README.md):

| Document | Scope |
| :--- | :--- |
| [architecture.md](./docs/architecture.md) | Single-origin topology, 2-layer model, 4 core data flows, and module index |
| [design/multi-user-collaboration.md](./docs/design/multi-user-collaboration.md) | Soft presence, SSE hub, Clean/Dirty state machine, 3-way auto-merge & `409` rules |
| [design/ui-design-system.md](./docs/design/ui-design-system.md) | 3-pane Studio layout, visual language, and conflict dialog rules |
| [database-schema.md](./docs/database-schema.md) | PostgreSQL tables, per-scope versioning, and idempotent migrations |
| [api-and-rbac.md](./docs/api-and-rbac.md) | Cookie/CSRF auth, `Team → Dataset` RBAC, and REST endpoint map |
| [setup-and-env.md](./docs/setup-and-env.md) | Detailed setup, CLI commands, and environment variable reference |
| [testing-and-verification.md](./docs/testing-and-verification.md) | 4-layer testing pyramid and CI checks |

---

## License

The **Rovon** source code is licensed under the **[Apache License, Version 2.0](./LICENSE)** (Copyright 2026 Rovon-AI).

### Third-Party Components

The core Rovon application is developed from scratch according to the public LeRobot v3.0+ dataset specification. Third-party general-purpose UI components included directly in this repository:

- **`frontend/src/components/ui/`** (`accordion.tsx`, `alert-dialog.tsx`, `badge.tsx`, `button.tsx`, `checkbox.tsx`, `dialog.tsx`, `input.tsx`, `popover.tsx`, `progress.tsx`, `switch.tsx`, `tabs.tsx`, `tooltip.tsx`) and base theme CSS variables in **`frontend/src/styles/globals.css`**:
  - Standard UI components generated via **[shadcn/ui](https://ui.shadcn.com/)** (MIT License).
  - Built on **[@base-ui/react](https://base-ui.com/)** (MIT License), **[Tailwind CSS](https://tailwindcss.com/)** (MIT License), **[class-variance-authority](https://cva.style/)** (Apache-2.0 License), and **[lucide-react](https://lucide.dev/)** (ISC License).
- **Bundled local fonts (`frontend/package.json`)**:
  - **[@fontsource/inter](https://fontsource.org/fonts/inter)** and **[@fontsource/jetbrains-mono](https://fontsource.org/fonts/jetbrains-mono)** (SIL Open Font License 1.1) for offline-capable UI and monospace telemetry typography.
