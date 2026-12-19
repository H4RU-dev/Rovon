<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

English | [日本語](./README.ja.md)

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
![LeRobot v3.0+](https://img.shields.io/badge/LeRobot-v3.0%2B-orange)
![Python 3.11–3.13](https://img.shields.io/badge/Python-3.11%E2%80%933.13-blue)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green)
![Status: Beta](https://img.shields.io/badge/Status-Beta-yellow)
[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/bNm4q7dyn)
[![X](https://img.shields.io/badge/X-@Rovon__ai-000000?logo=x&logoColor=white)](https://x.com/Rovon_ai)

> **Curate LeRobot datasets as a team** — split episodes across people, see who's working on what, and never silently overwrite each other. *(beta)*

Rovon (`Rovon-AI/rovon`) is currently in **beta** (including PyPI package `0.2.0b1` / GitHub pre-release tags such as `v0.1.0-beta.1`). It reads and writes **LeRobot v3.0+** Parquet, MP4, and JSON files directly without depending on `lerobot` or `torch`, keeping original dataset files untouched while storing edits non-destructively. When curation is done, export a frame-exact LeRobot v3.0+ ZIP archive ready for training.

<p align="center">
  <img src="./docs/images/rovon-demo.gif" alt="Rovon collaborative dataset curation demo showing live sync, presence, and conflict detection" width="960" />
</p>

---

## Why Rovon

- **Parallel curation** — Split episodes across teammates and see who's working on what via live presence.
- **Collision-safe** — Independent edits auto-merge; conflicts open a modal so changes are never silently overwritten.
- **Frame-exact export** — Export non-destructive Trim / Split / Merge / Soft Delete edits as frame-exact LeRobot v3.0+ ZIP archives.

---

## Quick Start

> **Prerequisite**: [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2 installed.

```bash
git clone https://github.com/Rovon-AI/rovon.git
cd rovon
docker compose up -d
```

Open **`http://localhost:8000`** in your browser to reach the login / registration screen (first build takes ~3–5 minutes; database tables and migrations are applied automatically on startup).

> **Sample data (optional)**: If you have `uv` installed on the host, run `uv run --project backend python scripts/generate_dummy_dataset.py` to generate two original 2D-animated demo datasets (`rovon_arm_demo/` and `rovon_mobile_demo/`) directly under `./data/datasets/` (mounted into the container). Then import them from the Web UI's **Import Dataset → Local path** dialog (`/app/data/datasets/rovon_arm_demo`). *(Note: `scripts/` is not baked into the runtime Docker image, so a Docker-only host without `uv` cannot run the generator inside the container.)*

> **⚠️ Security**: `compose.yaml` ships with a local-only default database password (`POSTGRES_PASSWORD=rovon_dev_password`) — **always change it in shared or production environments.**

<details>
<summary>Docker options: stopping, port conflicts, external drives, and non-root UID/GID (click to expand)</summary>

- **Stop / reset**: Run `docker compose down` to stop containers (database data persists in the `rovon_pgdata` named volume). Run `docker compose down -v` only when you want to wipe the database volume as well.
- **Change the default password**: Copy `.env.example` to `.env` and set a strong `POSTGRES_PASSWORD` before running `docker compose up -d`.
- **Port conflicts**: If you see `Bind for 0.0.0.0:8000 failed: port is already allocated`, override `ROVON_PORT` via environment variable or `.env`:
  ```bash
  ROVON_PORT=8080 docker compose up -d
  # Or add ROVON_PORT=8080 to .env and run docker compose up -d
  ```
  Then open `http://localhost:8080` in your browser.
- **Customizing dataset & cache directories (external drives / separate disks)**: By default, `./data/datasets` and `./data/.rovon_cache` are bind-mounted into the container. To keep large datasets on an external HDD/SSD and place the sprite/telemetry cache on a faster local SSD, set in `.env`:
  ```dotenv
  ROVON_DATASETS_HOST_DIR=/mnt/external-ssd/rovon/datasets
  ROVON_CACHE_HOST_DIR=./data/.rovon_cache
  ```
  - **Pre-create custom directories**: If a host path does not exist yet, Docker may create it owned by `root`. Run `mkdir -p` before running `docker compose up -d`.
  - **Symlink limitation**: Symlinks pointing outside the mounted host directory cannot be resolved inside the container; mount the target directory directly via `ROVON_DATASETS_HOST_DIR`.
- **Non-root execution (Linux UID / GID alignment)**: The `app` container runs as a non-root user (`UID=1000` / `GID=1000` by default). On Linux, if your host user differs, check `id -u` / `id -g` and set them in `.env`:
  ```dotenv
  ROVON_UID=1001
  ROVON_GID=1001
  ```
  Re-run `docker compose up -d` to apply (if existing directories already contain root-owned files, fix ownership with `sudo chown -R $(id -u):$(id -g) ./data/datasets ./data/.rovon_cache`).

</details>

---

## Multi-User Collaborative Editing (LAN / Non-`localhost` Access)

Rovon listens on `0.0.0.0:8000` by default and serves both the web UI and API from a single port, so teammates on the same network can collaborate directly without opening `localhost` on the host machine.

### 1. Start the Host Server

1. Configure `.env` from `.env.example` and set a strong `POSTGRES_PASSWORD`. Keep `ROVON_DEV_AUTH_MODE=false` (the default) in shared environments.
2. Start Rovon on the host machine (`docker compose up -d`).
3. Allow inbound TCP traffic on port **`8000`** (or your custom `ROVON_PORT`) in the host firewall / security group (e.g., on Ubuntu with `ufw`: `sudo ufw allow 8000/tcp`).

### 2. Find the Host IP Address

- **Linux**: `hostname -I`
- **macOS**: `ipconfig getifaddr en0` (Wi-Fi) or check System Settings → Network
- **Windows**: `ipconfig` (check the IPv4 address)

### 3. Connect from Other Machines

- **Same LAN**: Open **`http://<host-ip>:8000`** (or `http://<host-ip>:<ROVON_PORT>`) in each collaborator's browser. Do **not** use `localhost` on client machines.
- **Different Networks / Internet**: Use a VPN (e.g., Tailscale / WireGuard) or place an HTTPS reverse proxy (e.g., Nginx / Caddy) in front of Rovon instead of exposing plain HTTP directly. With `ROVON_COOKIE_SECURE=auto` (default), session cookies automatically enable the `Secure` flag over HTTPS (`X-Forwarded-Proto: https`).
- *Note*: Because the built UI and `/api/*` share a single origin, you do **not** need to configure `ROVON_CORS_ORIGINS` or `VITE_API_URL`.

### 4. Set Up Accounts and Team Permissions

1. Have each collaborator register and sign in with their own account.
2. Create a shared team on the **Teams** page (or assign an owner to the built-in `Default` team via `ROVON_INITIAL_OWNER_USERNAME`).
3. Add teammates by **username** and grant an edit-capable role (`editor` or `admin`; `viewer` is read-only).
4. Import (or move) the dataset into that team. Collaborators can then open the same dataset simultaneously with live presence avatars, SSE updates, safe 3-way auto-merge for independent `task`/`clips` edits, and conflict resolution modals.

---

## Features

### Multimodal Inspection Studio
- **60fps Synchronized Playback**: Play back multi-camera video (`0.5x`–`2x` speed, frame stepping) smoothly in the browser without UI stutter.
- **Flexible Camera Workspace**: Arrange cameras with horizontal/vertical splits, drag-and-drop reordering, resizable dividers, Focus (pin one camera large with others as draggable PiP), Solo view (`Esc`), and one-click `Reset layout`.
- **Telemetry & Fast Episode Browsing**: Inspect `observation.state` / `action` waveforms with click-and-drag seeking, and flip through 10,000–100,000 episodes quickly with arrow keys.

### Non-Destructive Timeline Curation & Export
- **Source Files Stay Untouched**: Curated edits are stored separately from the original dataset on disk, so re-scanning datasets preserves existing edits.
- **Timeline Editing**: Trim (`I` / `O`), Split (`S`), Merge multiple episodes, edit task instructions, soft-delete, and use up to 30 levels of per-tab Undo / Redo.
- **Frame-Exact LeRobot v3.0+ ZIP Export**: Export trimmed and merged episodes as a re-indexed, training-ready LeRobot v3.0+ ZIP archive without frame drift.

### Team Governance & Real-Time Collaboration
- **Team Workspaces & Granular Permissions**: Organize datasets under `Personal` and shared teams with role-based access control and per-member permission overrides.
- **Live Presence & Sync**: See which teammates are viewing or editing an episode, jump to their active episode in one click, and receive live updates while browsing.
- **Safe Concurrent Editing**: Independent edits (such as task text vs. clip trims) merge automatically; conflicting edits open a diff modal to adopt latest, overwrite, or skip.

---

## Keyboard Shortcuts

- `Space`: Play / Pause
- `←` / `→`: Step backward / forward 1 frame
- `↑` / `↓`: Switch to previous / next episode
- `I` / `O`: Trim start (In) / end (Out) at current frame
- `S`: Split episode at current frame
- `Delete` / `Backspace`: Soft-delete selected episode
- `Ctrl+Z` / `Cmd+Z`: Undo
- `Ctrl+Y` / `Cmd+Shift+Z`: Redo

---

## Developer Setup (Local Development & Testing)

When developing or debugging Rovon, a **hybrid setup (PostgreSQL in Docker + Backend/Frontend locally)** is recommended for fast iteration without rebuilding containers. See [CONTRIBUTING.md](./CONTRIBUTING.md) for architecture guidelines and contribution details.

### Prerequisites

- **PostgreSQL** (via Docker or a local installation)
- **uv** (Python package & environment manager, Python 3.11–3.13; Backend pins `3.12` via `.python-version`)
- **Node.js** 22+ (`22.12+` recommended) & **npm**

Unless noted otherwise, run commands from the `Rovon/` repository root.

### 1. Start PostgreSQL and Configure `DATABASE_URL`

- **Hybrid setup (recommended: PostgreSQL in Docker only)**:
  ```bash
  docker run -d --name rovon-postgres \
    -e POSTGRES_USER=rovon \
    -e POSTGRES_PASSWORD=your_password \
    -e POSTGRES_DB=rovon \
    -p 5432:5432 \
    -v rovon_pgdata:/var/lib/postgresql/data \
    postgres:16
  ```
- **Or install PostgreSQL locally**:
  - Ubuntu / Debian: `sudo apt update && sudo apt install -y postgresql postgresql-contrib && sudo systemctl enable --now postgresql`
  - macOS (Homebrew): `brew install postgresql@16 && brew services start postgresql@16`
  - Windows: [Official PostgreSQL installer](https://www.postgresql.org/download/windows/) or `winget install PostgreSQL.PostgreSQL.16`
  - Then create the user and DB in `psql` (Ubuntu: `sudo -u postgres psql`; macOS/Windows: `psql postgres`):
    ```sql
    CREATE USER rovon WITH PASSWORD 'your_password';
    CREATE DATABASE rovon OWNER rovon;
    \q
    ```

Copy [`.env.example`](./.env.example) to `.env` and set `DATABASE_URL` (always use `postgresql+psycopg://` and URL-encode reserved characters such as `%`, `@`, `:`, `/`, `?`, `#`, `&`, `+`):

```bash
cp .env.example .env
```

```dotenv
DATABASE_URL=postgresql+psycopg://rovon:your_password@localhost:5432/rovon
```

### 2. Install Dependencies, Run Server, and HMR Mode

```bash
# Install backend dependencies
uv sync --project backend

# Install frontend dependencies & build SPA (for single-port :8000 serving)
cd frontend && npm install && npm run build && cd ..

# Start backend (serves /api/* and built SPA on :8000)
uv run --project backend rovon
```

While editing the frontend UI, keep the Backend running on `:8000` and start the Vite dev server (HMR on `:3000`) in a separate terminal:

```bash
cd frontend
npm run dev
```

### 3. Access URLs

| Interface / API | Local Machine | LAN / Shared Server | Notes |
| :--- | :--- | :--- | :--- |
| **Rovon Web UI** | `http://localhost:8000` | `http://<server-ip>:8000` | Main 3-pane UI served directly by FastAPI (only port `8000` needed) |
| **Backend API Docs (Swagger UI)** | `http://localhost:8000/docs` | `http://<server-ip>:8000/docs` | Full REST API reference (set `ROVON_ENABLE_DOCS=false` to disable) |
| **Backend Health Check** | `http://localhost:8000/health` | `http://<server-ip>:8000/health` | Returns `{"status": "ok"}` |
| **Frontend Dev Server (HMR only)** | `http://localhost:3000` | `http://<server-ip>:3000` | Optional hot-reload dev server via `npm run dev` |

### 4. Generate Demo Datasets (Optional)

Generate original Rovon 2D-animated demo dataset directories (`rovon_arm_demo/` and `rovon_mobile_demo/`, 5 episodes each, strictly synchronized with `observation.state` / `action` waveforms) under `./data/datasets/`:

```bash
uv run --project backend python scripts/generate_dummy_dataset.py
# Example: generate a single dataset to a custom folder (creates /tmp/rovon_arm_demo/)
# uv run --project backend python scripts/generate_dummy_dataset.py --dataset rovon_arm_demo --output-dir /tmp
```

### 5. Tests & Verification

```bash
cd backend && uv run ruff check src tests && uv run python -m unittest discover -s tests
cd frontend && npm run lint && npx tsc --noEmit && npm run test && npm run build
cd frontend && npm run test:e2e
bash scripts/run_fullstack_e2e.sh
```

<details>
<summary>Environment Variables (click to expand)</summary>

| Variable | Required / Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Required** | PostgreSQL connection URL (`postgresql+psycopg://<user>:<password>@<host>:<port>/<dbname>`) |
| `ROVON_HOST` | `0.0.0.0` | Bind host used by `rovon` CLI |
| `ROVON_PORT` | `8000` | Bind port used by `rovon` CLI |
| `ROVON_FRONTEND_DIST_DIR` | `<repo>/frontend/dist` | Built frontend directory served by FastAPI (relative paths resolve from repository root) |
| `ROVON_ENABLE_DOCS` | `true` | Enable Swagger UI (`/docs`), ReDoc (`/redoc`), and `/openapi.json` (set `false` to disable) |
| `ROVON_DATASETS_DIR` | `<repo>/data/datasets` | Root directory for datasets (relative paths resolve from repository root) |
| `ROVON_CACHE_DIR` | `<repo>/data/.rovon_cache` | Cache directory for lazy-generated camera sprite sheets and binary telemetry blocks |
| `ROVON_DATASETS_HOST_DIR` | `./data/datasets` | **Docker Compose**: Host directory bind-mounted to `/app/data/datasets` |
| `ROVON_CACHE_HOST_DIR` | `./data/.rovon_cache` | **Docker Compose**: Host directory bind-mounted to `/app/data/.rovon_cache` |
| `ROVON_UID` / `ROVON_GID` | `1000` / `1000` | **Docker Compose**: Non-root user UID / GID used to run the `app` container |
| `ROVON_BACKEND_URL` | `http://127.0.0.1:8000` | Backend URL targeted by the Vite dev server `/api` proxy (UI development HMR only) |
| `ROVON_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed CORS origins (used for Vite dev HMR or split-origin clients) |
| `VITE_API_URL` | `""` (same-origin `/api/*`) | Set only when connecting a split-origin frontend build directly to a separate backend origin |
| `ROVON_DEV_AUTH_MODE` | `false` | Enables local development-only one-click login (`POST /api/auth/dev-login`; returns `404` when disabled) |
| `ROVON_ALLOW_REGISTRATION` | `true` | Enables or disables self-service account creation on the login screen |
| `ROVON_SESSION_TTL_HOURS` | `168` | Password session lifetime in hours (`1`–`720`) |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | Dev Mode session lifetime in hours (`1`–`168`) |
| `ROVON_COOKIE_SECURE` | `auto` | Sets cookie `Secure` flag (`auto` uses `true` on HTTPS / `X-Forwarded-Proto: https`, `false` on plain HTTP) |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | When `true`, automatically adds new users to the shared `Default` team with the read-only `viewer` role |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | Explicitly assigns the specified username (case-insensitive) as `owner` of the shared `Default` team when no owner is set |

</details>

<details>
<summary>Directory Structure (click to expand)</summary>

```text
Rovon/
├── README.md                 # English documentation
├── README.ja.md              # Japanese documentation
├── CONTRIBUTING.md           # Contribution & architecture guide
├── LICENSE                   # Apache License 2.0
├── .env.example              # Environment variable template
├── compose.yaml              # Docker Compose one-command startup (PostgreSQL + Rovon)
├── Dockerfile                # Multi-stage build (Frontend SPA + FastAPI Backend)
├── .dockerignore             # Docker build context exclusions
├── docs/                     # Architecture, schema, and API docs (EN & docs/ja/ JA)
├── backend/                  # FastAPI backend, PostgreSQL ORM, and LeRobot v3.0+ I/O
├── frontend/                 # Vite + React 19 + React Router SPA (builds to frontend/dist/)
├── scripts/                  # Full-stack verification & demo dataset generator scripts
└── data/datasets/            # Dataset storage directory (ignored by Git)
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
