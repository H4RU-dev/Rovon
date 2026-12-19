<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

English | [日本語](./README.ja.md)

**Rovon** is a unified dataset inspection and curation platform for heterogeneous robotics and physical AI, developed by **Rovon-AI** (`Rovon-AI/rovon`).
It provides fast indexing for local **LeRobot v3.0+** datasets, 60fps synchronized multi-camera video playback, interactive time-series telemetry visualization, and non-destructive dataset curation and export.

---

## Key Features

- **Reference-Separated LeRobot v3.0+ Loader**: Reads metadata, time-series data, and concatenated camera MP4 shards directly using standard Parquet, MP4, and JSON specifications—without depending on `lerobot` or `torch`.
- **Two-Layer Non-Destructive Curation on PostgreSQL**: Separates immutable source episode metadata from curated edit states (Trim / Split / Merge / Soft Delete). Re-scanning datasets preserves all existing edits and history.
- **Zero-Latency Switching & 60fps Synchronized Playback**:
  - Loads workspace datasets and paginated episode slices (`200` per page) in a single bootstrap request with SQL-aggregated dataset counts, virtualized sidebar rendering, and neighbor prefetching—keeping DOM size constant and arrow-key navigation responsive even at 10,000–100,000 episodes.
  - Combines lazy-generated, disk-cached `10×10` WebP sprite sheets and `TLB1` binary telemetry blocks (`100` source episodes per block) with fast-keyframe fallback, zero-rerender `<canvas>` / `uPlot` updates (`SpritePreviewStore`, `TelemetryBlockStore`), and instant task metadata syncing (`InspectorPane`), plus `preload="metadata"` video reuse and multi-clip synchronization barriers for seamless scrubbing and playback.
- **Authentication Gate & Dev Mode**: PostgreSQL-backed session authentication (`HttpOnly` cookies, `scrypt` password hashing, strict 5–20 half-width alphanumeric passwords, permanent physical account deletion with two-step confirmation and password re-authentication under **Settings → Account**, and an opt-in local-only Dev Mode via `ROVON_DEV_AUTH_MODE=true`).
- **Team Workspaces & Granular RBAC**: Unified `Team → Dataset` workspace model with automatic `Personal` workspaces per user, a shared `Default` team for existing datasets, team switching, direct member management by username, 4 base roles (`owner` / `admin` / `editor` / `viewer`) plus `custom` and per-member permission overrides (`can_edit`, `can_import`, `can_export`, `can_delete_dataset`, `can_move_dataset`, `can_manage_members`), dataset moving across teams, symlink-safe dataset deletion, and full backend authorization across REST, media, sprite, `TLB1`, SSE, and export endpoints.
- **Real-Time Soft Presence & Optimistic Concurrency**: Live collaborator avatars on episode rows, datasets catalog, and Studio header popover (with jump-to-episode and lease TTL `45s`, `15s` heartbeat), automatic live syncing during clean playback, derived dirty-draft preservation with partial `Apply latest` merging, safe 3-way server auto-merge for independent `task` and `clips` edits, typed 409 diff-comparison modal (adopt latest / overwrite / skip history conflict, with safe overwrite blocking for `deleted` and `structure_changed` conflicts), and `Updated by` episode attribution.
- **Multi-Page Workspace & Responsive 3-Pane Robotics Inspection Studio** (Desktop 3-pane layout & mobile/tablet slide-over drawers):
  - **Workspace & Settings Pages**: Multi-page navigation across `Home` (recent datasets & interactive onboarding), `Datasets` (searchable/sortable catalog), `Teams` (member management, granular RBAC permissions, dataset transfer), and `Settings` (public profile & avatar, username & password changes, Light/Dark/System theme, Japanese/English language selector, playback defaults, team-scoped Storage & Cache management, account deletion).
  - **Header (Curation Studio)**: Back-to-datasets / team breadcrumbs, read-only role badge, Undo / Redo (up to 30 steps), dataset rescan, keyboard shortcut reference, quick playback/theme settings (autoplay on select, show deleted episodes), and account/logout menu.
  - **Left Pane (Episode List & Import)**: LeRobot v3.0+ ZIP archive upload import (with archive security validation and automatic indexing), clean ZIP export, instant search filter, and multi-episode selection for merging.
  - **Center Pane (Camera Grid & Timeline)**: Dynamic multi-camera grid layout, collapsible multi-axis time-series waveform graph overlaying `observation.state` and `action` with live per-dimension playhead readouts (`All` / `Graph` scope toggle, checkbox axis selector, and click/drag seeking), one-click timeline edit icons (Trim In, Trim Out, Split, Reset), playback speed control (`0.5x / 1x / 1.5x / 2x`), and frame stepping.
  - **Right Pane (Inspector, closed by default — toggleable from the header)**: `Overview` (task text, soft delete/restore, camera and feature dimensions, collapsible Parquet schema) and `Edit` (exact-frame Trim, task editing, Split, and merged clip reordering/unmerging).
- **Frame-Exact LeRobot v3.0+ ZIP Export**:
  - Reconstructs Parquet rows and MP4 video frames with zero frame drift across active curated clips, re-indexing `episode_index`, `frame_index`, `timestamp`, and `meta/tasks.parquet` into a clean LeRobot v3.0+ ZIP archive.
  - Uses keyframe seeking with presentation-timestamp frame selection and per-camera parallel re-encoding so export time scales linearly with output frame count.

---

## Directory Structure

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
├── docs/                     # Architecture, schema, API, and design docs (EN & JA under docs/ja/) + images
├── backend/                  # FastAPI backend (API + static SPA serving), PostgreSQL ORM, and LeRobot I/O
├── frontend/                 # Vite + React 19 + React Router SPA frontend UI (builds to frontend/dist/)
├── scripts/                  # Script
└── data/datasets/            # Local datasets directory (ignored by Git)
```

---

## Quick Start (Docker)

Launch PostgreSQL 16, the FastAPI backend, and the built React frontend with a single command—no manual PostgreSQL setup required (**estimated time: ~3–5 minutes on first build**, a few seconds on subsequent starts).

> **Prerequisite**: [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2 installed.

```bash
git clone https://github.com/Rovon-AI/rovon.git
cd rovon
docker compose up -d
```

1. Open **`http://localhost:8000`** in your browser to reach the login / registration screen (DB tables and migrations are applied automatically and idempotently on startup).
2. Stop containers with `docker compose down` (database data is persisted in the `rovon_pgdata` named volume).
3. To wipe the database volume as well and start fresh, run `docker compose down -v`.

> **⚠️ Production / Shared Environments**:
> The default password in `compose.yaml` (`POSTGRES_PASSWORD=rovon_dev_password`) is for local evaluation only. **Always change it in production** (copy `.env.example` to `.env` and set a strong `POSTGRES_PASSWORD` before running `docker compose up -d`).

> **Port Conflicts**:
> If you see an error such as `Bind for 0.0.0.0:8000 failed: port is already allocated`, override `ROVON_PORT` via environment variable or `.env`:
> ```bash
> ROVON_PORT=8080 docker compose up -d
> # Or add ROVON_PORT=8080 to .env and run docker compose up -d
> ```
> Then open `http://localhost:8080` in your browser.

### Customizing Dataset & Cache Directories (External Drives / Separate Disks)

By default, `./data/datasets` and `./data/.rovon_cache` are bind-mounted into the container. To keep large datasets on an external HDD/SSD and place the sprite/telemetry cache on a faster local SSD, configure these variables in `.env`:

```dotenv
ROVON_DATASETS_HOST_DIR=/mnt/external-ssd/rovon/datasets
ROVON_CACHE_HOST_DIR=./data/.rovon_cache
```

- **Pre-create custom directories**: If a host path does not exist yet, Docker may create it owned by `root`. Run `mkdir -p` for those directories before running `docker compose up -d`.
- **Symlink limitation**: Symlinks pointing outside the mounted host directory cannot be resolved inside the container; mount the target directory directly via `ROVON_DATASETS_HOST_DIR`.

### Non-Root Execution (Linux UID / GID Alignment)

For security and host file permission hygiene, the `app` container runs as a non-root user (`UID=1000` / `GID=1000` by default). On Linux, if your host user has a different UID or GID, set them in `.env` so files created under mounted directories remain owned by your user:

```bash
id -u  # check UID
id -g  # check GID
```

```dotenv
ROVON_UID=1001
ROVON_GID=1001
```

Re-run `docker compose up -d` to apply (if existing directories already contain root-owned files, fix ownership with `sudo chown -R $(id -u):$(id -g) ./data/datasets ./data/.rovon_cache`).

---

## Multi-User Collaborative Editing (LAN / Non-`localhost` Access)

Rovon listens on `0.0.0.0:8000` by default and serves both the web UI and API from a single port, so teammates on the same network can collaborate directly without opening `localhost` on the host machine.

### 1. Start the Host Server

1. Configure `.env` from `.env.example` and set a strong `POSTGRES_PASSWORD`. Keep `ROVON_DEV_AUTH_MODE=false` (the default) in shared environments.
2. Start Rovon on the host machine:
   ```bash
   docker compose up -d
   ```
   *(Manual setups also bind to `0.0.0.0:8000` by default.)*
3. Allow inbound TCP traffic on port **`8000`** (or your custom `ROVON_PORT`) in the host firewall / security group (e.g., on Ubuntu with `ufw`: `sudo ufw allow 8000/tcp`).

### 2. Find the Host IP Address

Run on the host machine:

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

## Environment Variables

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
| `ROVON_DEV_AUTH_MODE` | `false` | Enables local development-only one-click login (`POST /api/auth/dev-login`; returns `404` when disabled). Keep `false` in shared/production environments |
| `ROVON_ALLOW_REGISTRATION` | `true` | Enables or disables self-service account creation on the login screen |
| `ROVON_SESSION_TTL_HOURS` | `168` | Password session lifetime in hours (`1`–`720`) |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | Dev Mode session lifetime in hours (`1`–`168`) |
| `ROVON_COOKIE_SECURE` | `auto` | Sets cookie `Secure` flag (`auto` uses `true` on HTTPS / `X-Forwarded-Proto: https`, `false` on plain HTTP) |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | When `true`, automatically adds new users to the shared `Default` team with the read-only `viewer` role |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | Explicitly assigns the specified username (case-insensitive) as `owner` of the shared `Default` team when no owner is set |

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

- **Live Dataset Updates**: Changes under `./data/datasets/<team_id>/<dataset_id>` do not require a server restart—click **Rescan** in the top-right header (or call `POST /api/scan?team_id=...`).
- **Auto-Migration & Default Team**: Tables and migrations apply automatically on startup. Assign the `Default` team owner via `ROVON_INITIAL_OWNER_USERNAME` or `uv run --project backend python -m rovon_server.team_cli set-default-owner <username>`.
- **Fetching Hugging Face Datasets (Git LFS)**: If you `git clone` a dataset from Hugging Face Hub, run `git lfs pull` (or use `hf download`).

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
