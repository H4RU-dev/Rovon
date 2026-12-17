# System Architecture & Core Data Flows

English | [日本語](./ja/architecture.md)

**Status**: Implemented

Rovon is a web platform for robotics and physical AI teams to inspect **LeRobot v3.0+** datasets at 60fps, curate episodes non-destructively, collaborate in real time, and export frame-exact archives.

---

## 1. System Topology & Single-Origin Serving

In production and standard deployments, Rovon runs as **one FastAPI process** (`backend/src/rovon_server/main.py`) serving both `/api/*` and the built React SPA (`frontend/dist/`) on a single origin and port (`:8000`).

**Why single-origin serving?** Session authentication relies on an `HttpOnly` cookie (`rovon_session`) plus strict same-origin CSRF checks. Serving the API and SPA from the same origin avoids cross-origin cookie headaches, CORS preflight overhead on 60fps media requests, and split-deployment drift. During UI development only, Vite (`:3000`, `frontend/vite.config.ts`) proxies `/api/*` to `ROVON_BACKEND_URL` (default `http://127.0.0.1:8000`).

```mermaid
flowchart LR
  Browser["Browser SPA (React 19 + PlaybackStore)"]
  FastAPI["FastAPI Single Process (:8000 / main.py)"]
  Static["static_frontend.py (frontend/dist SPA fallback)"]
  Routers["REST / Range Video / SSE Routers (*_router.py)"]
  PG[("PostgreSQL (Metadata, Auth, Curations, Soft Presence)")]
  Disk[("data/datasets/<team_id>/<dataset_id>/ (LeRobot v3.0+ Parquet/MP4)")]
  Cache[("data/.rovon_cache/ (10x10 WebP Sprites & TLB1 Telemetry)")]

  Browser -->|"Same-origin HTTP, Range, SSE"| FastAPI
  FastAPI -->|"/* (non-API routes)"| Static
  FastAPI -->|"/api/*"| Routers
  Routers --> PG
  Routers --> Disk
  Routers --> Cache
```

### Reference-Separated & Non-Destructive Design

- **Zero `lerobot` or `torch` runtime dependencies**: `scanner.py`, `exporter.py`, and `video_export.py` read and write Parquet (`pyarrow` / `pandas`), MP4 (`av` / PyAV), and JSON directly from the published LeRobot v3.0+ specification. This keeps container images small and prevents ML framework version upgrades from breaking the curation server.
- **Two-layer non-destructive curation**: Immutable source metadata (`episodes`) is strictly separated from user edits (`curated_episodes` and `edit_operations`). Re-scanning on-disk datasets (`POST /api/scan`) updates Layer 1 without overwriting Layer 2 curations.

---

## 2. Four Core Data Flows

### 2.1 Flow 1: Dataset Import & Scanning (Ingestion → 2-Layer Initialization)

**Goal & Accident Prevention**: Users can upload untrusted ZIP archives or link local folders. Without strict boundary validation and two-layer separation, malicious archives could overwrite host files (Zip Slip / symlink escape), two teams could collide on the same dataset name, or a server restart scan could wipe out curation work.

```mermaid
flowchart TD
  Input["ZIP Upload (POST /api/datasets/import) or Local Import (import-local)"]
  Validate["Boundary Validation (upload_stream.py, import_validation.py, importer.py)"]
  Store["Team-Isolated Disk Storage: ROVON_DATASETS_DIR/<team_id>/<dataset_id>/"]
  Scan["LeRobot v3.0+ Parser (scanner.py, scanner_metadata.py)"]
  Layer1["Upsert Layer 1: datasets & episodes (Immutable Source Mirror)"]
  Layer2["Initialize Missing Layer 2: curated_episodes (sort_key, clips, version=1)"]

  Input --> Validate
  Validate -->|"Reject Zip Slip, unsafe symlinks, traversal, >size limit"| Store
  Store --> Scan
  Scan --> Layer1
  Layer1 -->|"Preserve existing curations on rescan"| Layer2
```

1. **Boundary Validation (`upload_stream.py`, `import_validation.py`, `importer.py`)**: ZIP uploads stream to temporary staging directories (always cleaned up in `try ... finally`) while rejecting path traversal (`..`), Zip Slip entries, and symlinks pointing outside allowed directories. Local link imports (`mode="link"`) verify both the target directory and parent `<team_id>` directory via lexical normalization (`resolve_dataset_root()` in `database.py`).
2. **Team-Scoped Path Isolation**: Datasets live under `ROVON_DATASETS_DIR/<team_id>/<dataset_id>/` (relative `root_path`), allowing different teams to import datasets with identical names without collisions or cross-team leaks.
3. **Scanning & Layer Initialization (`scanner.py`)**: Reads `meta/info.json`, `meta/episodes/*.parquet`, `meta/tasks.parquet`, and `videos/` metadata on startup (`lifespan`) and `POST /api/scan`. Existing `curated_episodes` rows are untouched during rescans; only newly discovered `episodes` receive initial Layer-2 rows.

---

### 2.2 Flow 2: 60fps Synchronized Playback & Lazy Preview Caching

**Goal & Accident Prevention**: A dataset can contain 10,000–100,000 episodes. Storing the current playhead frame in React `useState` would re-render the entire Studio tree 60 times per second, causing dropped frames and laggy scrubbing. Decoding full MP4 videos on every sidebar arrow-key press would also stall navigation.

```mermaid
flowchart LR
  UserScrub["Playhead / Scrubbing / Arrow-Key Switch"]
  Store["External Store: playbackStore.ts (Outside React)"]
  Sprites["SpritePreviewStore (100-ep 10x10 WebP blocks)"]
  Telemetry["TelemetryBlockStore (100-ep TLB1 binary blocks)"]
  Canvas["Direct DOM / <canvas> / uPlot Updates (Zero React Rerender)"]
  CacheAPI["GET /sprites/{cam}/{block} & /telemetry/blocks/{block}"]
  BuildLock["Single-Flight Lock (_inflight_block_locks) -> Disk Cache"]

  UserScrub --> Store
  Store -->|"Subscriber callbacks"| Canvas
  Store --> Sprites
  Store --> Telemetry
  Sprites -->|"Cache miss"| CacheAPI
  Telemetry -->|"Cache miss"| CacheAPI
  CacheAPI --> BuildLock
  BuildLock -->|"Lazy build once per 100-ep block"| CacheAPI
```

1. **External High-Frequency Stores (`playbackStore.ts`)**: Playhead frame, playback state, and playback rate (`0.5x / 1x / 1.5x / 2x`) live outside React in `playbackStore.ts`. React components (`CameraGrid.tsx`, `TelemetryGraph.tsx`, `TimelineControls.tsx`, `EditTab.tsx`) subscribe directly to frame callbacks via `useSyncExternalStore` or imperative refs, updating `<video>`, `<canvas>`, `uPlot` waveforms, and frame readouts at 60fps with zero React tree re-renders. Low-frequency UI state (selected episode, modals, settings) stays in React.
2. **Multi-Clip Sync Barrier (`playbackSync.ts`)**: Merged episodes combine multiple source MP4 segments. Before resuming playback across clip boundaries, the sync barrier waits for active `<video>` elements to seek cleanly so cameras do not drift out of sync.
3. **100-Episode Block Lazy Caches (`video_sprites.py`, `telemetry_blocks.py`)**:
   - **WebP Sprite Sheets (`GET /api/datasets/{id}/sprites/{camera_key}/{block_index}`)**: Packs 100 episodes (`10×10` grid, `240×135` tiles, `SPRITE_FORMAT_VERSION = "v2"`) into one cached WebP image under `ROVON_CACHE_DIR`. While scrubbing or rapidly switching episodes, `SpritePreviewStore` draws instant `<canvas>` thumbnails without waiting for `<video>` keyframe decoding.
   - **Binary Telemetry Blocks (`GET /api/datasets/{id}/telemetry/blocks/{block_index}`)**: Packs 100 source episodes (`64` samples per slot for `observation.state` / `action`) with a 32-byte `TLB1` header so waveforms render immediately on switch.
   - **Concurrent Build Serialization**: `_inflight_block_locks` ensures parallel browser requests for the same uncached block build the cache file only once instead of spawning duplicate FFmpeg/PyAV work.

---

### 2.3 Flow 3: Non-Destructive Curation & O(1) Actor-Scoped Undo / Redo

**Goal & Accident Prevention**: Re-numbering integer `episode_index` values in PostgreSQL on every Split or Merge would require `O(N)` row locks and updates across thousands of episodes, causing lock contention between users. Storing full dataset snapshots per edit for Undo/Redo would also bloat PostgreSQL JSONB storage.

```mermaid
sequenceDiagram
  actor User
  participant API as episode_router.py
  participant Engine as editor.py / editor_clips.py
  participant Order as order_key.py
  participant History as history_manager.py
  participant PG as PostgreSQL

  User->>API: Mutation (Trim / Task / Split / Merge / Delete) + expected_version
  API->>Engine: Validate RBAC & actor_id (<user_id>:<tab_id>)
  Engine->>PG: SELECT ... FOR UPDATE (targeted rows only)
  Engine->>Order: On Split/Unmerge, compute Base-62 key_between(prev, next)
  Engine->>PG: Update curated_episodes + bump version
  Engine->>History: Record differential before_rows / after_rows (cap 30)
  History->>PG: Emit pg_notify rovon_dataset_events
  API-->>User: EditMutationResult + updated_versions + history
```

1. **O(1) Ordering via Lexicographic Base-62 Keys (`order_key.py`)**: `curated_episodes.sort_key` uses `TEXT COLLATE "C"` variable-length Base-62 strings. Splitting an episode inserts the new row between `prev.sort_key` and `next.sort_key` via `key_between()`, touching **only the adjacent row**—zero re-indexing of unrelated episodes.
2. **Per-Actor Differential Undo/Redo (`history_manager.py`)**: Clients send `X-Rovon-Actor-Id` (scoped server-side to `<user_id>:<tab_id>`). Each `edit_operations` row stores **only the affected `before_rows` and `after_rows`**, capped at `MAX_HISTORY_GENERATIONS = 30` per actor. Undo and Redo execute in O(1) time without affecting other users' stacks. (Concurrent conflict handling is detailed in [multi-user-collaboration.md](./design/multi-user-collaboration.md).)

---

### 2.4 Flow 4: Frame-Exact LeRobot v3.0+ ZIP Export

**Goal & Accident Prevention**: Trimmed or reordered clips often start mid-GOP in H.264/MP4 streams. Naive byte-copying or imprecise seeking produces black frames, off-by-one timestamps, or A/V drift. Running heavy video transcoding directly on the FastAPI event loop would also freeze the UI for all connected users.

```mermaid
flowchart LR
  Req["POST /api/datasets/{id}/export/jobs (202 Accepted)"]
  Job["Background Worker (export_jobs.py)"]
  Snap["Read Active curated_episodes (is_deleted=FALSE, ORDER BY sort_key)"]
  Parquet["Reconstruct Parquet Rows & Meta (export_parquet.py)"]
  Video["Keyframe Seek + PTS-Exact Frame Selection (video_export.py)"]
  Zip["Write Clean LeRobot v3.0+ ZIP -> GET .../download"]

  Req --> Job --> Snap
  Snap --> Parquet
  Snap --> Video
  Parquet --> Zip
  Video --> Zip
```

1. **Active Clip Resolution (`exporter.py`)**: Reads active (`is_deleted = FALSE`) `curated_episodes` in `sort_key` order and resolves each `[start_frame, end_frame]` clip against Layer-1 source shards.
2. **Metadata & Timestamp Re-Indexing (`export_parquet.py`)**: Recomputes contiguous `episode_index`, `frame_index`, `timestamp`, `meta/tasks.parquet`, `meta/episodes/*`, and `meta/info.json`.
3. **Frame-Exact Video Re-Encoding (`video_export.py`)**: Performs keyframe seeking followed by presentation-timestamp (`PTS`) frame selection in parallel per camera, eliminating frame drift.
4. **Non-Blocking Execution (`export_jobs.py`)**: `POST /api/datasets/{id}/export/jobs` returns `202 Accepted` immediately and executes transcoding off the async event loop while exposing polling progress and `/download`.

---

## 3. Code Navigation Index

### Backend (`backend/src/rovon_server/`)

Dependencies flow strictly downward: **API Routers → Domain / Use-Case Services → Persistence & Schemas**.

| Layer | Modules | Responsibilities |
| :--- | :--- | :--- |
| **Entrypoint & Serving** | `main.py`, `cli.py`, `static_frontend.py` | FastAPI app factory, `lifespan` startup/shutdown, `rovon` CLI, SPA static serving |
| **API Routers** | `routers.py`, `auth_router.py`, `team_router.py`, `dataset_router.py`, `episode_router.py`, `media_router.py`, `presence_router.py`, `storage_router.py`, `router_common.py` | Request validation, RBAC dependency injection, mapping domain exceptions to HTTP (`401`/`403`/`404`/`409`) |
| **Auth, RBAC & Teams** | `auth.py`, `auth_security.py`, `session_service.py`, `rate_limit.py`, `authorization.py`, `profile.py`, `teams.py`, `team_common.py`, `team_members.py`, `team_datasets.py`, `team_cli.py` | `rovon_session` auth, `scrypt` hashing, CSRF & rate limiting, `Team → Dataset` RBAC, WebP avatar sanitization |
| **Ingestion & Query** | `importer.py`, `import_validation.py`, `upload_stream.py`, `scanner.py`, `scanner_metadata.py`, `services.py`, `dataset_queries.py`, `episode_queries.py`, `telemetry_queries.py` | Archive/local import guards, LeRobot v3.0+ scanning, keyset pagination, preview/telemetry queries |
| **Curation & Real-Time** | `editor_common.py`, `editor.py`, `editor_clips.py`, `history_manager.py`, `order_key.py`, `presence.py`, `presence_common.py`, `realtime.py` | 3-way optimistic concurrency, Base-62 keys, O(1) Undo/Redo, soft presence, `LISTEN/NOTIFY` SSE hub |
| **Media, Cache & Export** | `media_paths.py`, `video_frame.py`, `video_sprites.py`, `telemetry_blocks.py`, `cache_file_utils.py`, `storage.py`, `storage_stats.py`, `exporter.py`, `export_jobs.py`, `export_parquet.py`, `export_types.py`, `video_export.py` | Range video streaming, single-frame extraction, `10×10` WebP sprites, `TLB1` blocks, storage stats, ZIP export |
| **Persistence & Schemas** | `database.py`, `migrations.py`, `models.py` | PostgreSQL SQLAlchemy 2.0 ORM models, column-inspected idempotent migrations, Pydantic v2 schemas |

### Frontend (`frontend/src/`)

| Layer | Key Paths | Responsibilities |
| :--- | :--- | :--- |
| **Routing & Pages** | `App.tsx`, `main.tsx`, `pages/{RootRedirectPage,LoginPage,HomePage,DatasetsPage,DatasetStudioPage,TeamsIndexPage,TeamDetailPage,SettingsPage}.tsx` | React Router v7 lazy-loaded SPA routes |
| **Studio & UI Components** | `components/CurationStudio.tsx`, `HeaderBar.tsx`, `EpisodeSidebar.tsx`, `CameraGrid.tsx`, `TelemetryGraph.tsx`, `TimelineControls.tsx`, `InspectorPane.tsx`, `CollaboratorsPopover.tsx`, `ConflictResolutionDialog.tsx`, `components/studio/*`, `components/inspector/*`, `components/teams/*`, `components/settings/*`, `components/ui/*` | 3-pane Studio, notification banner, `@base-ui/react` shadcn primitives, `lucide-react` icons |
| **External High-Freq Stores** | `lib/playbackStore.ts`, `playbackSync.ts`, `playbackTypes.ts`, `spritePreviewStore.ts`, `spriteFallback.ts`, `telemetryBlockStore.ts`, `telemetryBlockParser.ts`, `lruCache.ts` | 60fps playhead loop, `<canvas>` sprite rendering, `TLB1` block caching outside React |
| **API, Collaboration & State** | `lib/api.ts`, `lib/api/*`, `lib/collaboration.ts`, `lib/useEpisodePresence.ts`, `lib/clipPlayback.ts`, `lib/virtualList.ts`, `lib/settings.ts`, `lib/workspacePreferences.ts`, `lib/theme.ts`, `lib/i18n.ts`, `lib/locales/{en,ja,types}.ts` | Typed API clients, SSE & presence hooks, derived dirty state, conflict diff helpers, EN/JA i18n |
| **Type Definitions** | `types/rovon.ts` | Strict TypeScript interfaces mirroring Backend Pydantic schemas |
