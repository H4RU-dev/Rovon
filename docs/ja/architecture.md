# システムアーキテクチャとコアデータフロー

[English](../architecture.md) | 日本語

**ステータス**: 実装済み

Rovon はロボティクス・フィジカル AI 開発チーム向けに、**LeRobot v3.0+** データセットの 60fps 同期再生、非破壊キュレーション、リアルタイム共同編集、フレーム厳密 ZIP エクスポートを提供する Web プラットフォームです。

---

## 1. システム全体構成と単一オリジン配信

本番環境および標準起動では、**1 つの FastAPI プロセス**（`backend/src/rovon_server/main.py`）が `/api/*` とビルド済み React SPA（`frontend/dist/`）を同一オリジン・単一ポート（`:8000`）で配信します。

**なぜ単一オリジン配信なのか？** 認証に `HttpOnly` Cookie（`rovon_session`）と厳格な同一オリジン CSRF 検証を使用しているため、API と SPA を同じオリジンから配信することでクロスオリジン Cookie 問題や 60fps 動画ストリーミング時の CORS プリフライト負荷を防ぎ、デプロイ構成も単純化できます。UI 開発時のみ Vite（`:3000`、`frontend/vite.config.ts`）が `/api/*` を `ROVON_BACKEND_URL`（既定 `http://127.0.0.1:8000`）へプロキシします。

```mermaid
flowchart LR
  Browser["ブラウザ SPA (React 19 + PlaybackStore)"]
  FastAPI["FastAPI 単一プロセス (:8000 / main.py)"]
  Static["static_frontend.py (frontend/dist SPA フォールバック)"]
  Routers["REST / Range 動画 / SSE ルータ (*_router.py)"]
  PG[("PostgreSQL (メタデータ, 認証, 編集状態, プレゼンス)")]
  Disk[("data/datasets/<team_id>/<dataset_id>/ (LeRobot v3.0+ Parquet/MP4)")]
  Cache[("data/.rovon_cache/ (10x10 WebP スプライト & TLB1 波形)")]

  Browser -->|"同一オリジン HTTP / Range / SSE"| FastAPI
  FastAPI -->|"/* (API 以外)"| Static
  FastAPI -->|"/api/*"| Routers
  Routers --> PG
  Routers --> Disk
  Routers --> Cache
```

### 参照分離と非破壊 2 層設計

- **`lerobot` / `torch` ランタイム非依存**: `scanner.py`・`exporter.py`・`video_export.py` は公開された LeRobot v3.0+ 仕様（Parquet `pyarrow`/`pandas`、MP4 `av`/PyAV、JSON）を直接読み書きします。これによりコンテナを軽量に保ち、ML フレームワークのバージョン差異によるサーバー破損を防ぎます。
- **非破壊 2 層モデル**: 原盤メタデータ（`episodes`）と編集状態（`curated_episodes`, `edit_operations`）を完全分離しているため、再スキャン（`POST /api/scan`）を実行してもユーザーの編集履歴が上書きされません。

---

## 2. 4 つのコアデータフロー

### 2.1 フロー 1：取り込み・スキャン（Import / Scan → 2 層初期化）

**目的と防ぎたい事故**: ユーザーは外部 ZIP のアップロードやローカルディレクトリのリンク取り込みを行えます。境界検証やチーム別分離がないと、悪意あるアーカイブによるホスト側ファイル上書き（Zip Slip・シンボリックリンク脱出）、別チーム間でのデータセット名衝突、再起動スキャンによる編集消失が起きてしまいます。

```mermaid
flowchart TD
  Input["ZIP アップロード (POST /api/datasets/import) またはローカル取込 (import-local)"]
  Validate["境界検証 (upload_stream.py, import_validation.py, importer.py)"]
  Store["チーム分離ストレージ: ROVON_DATASETS_DIR/<team_id>/<dataset_id>/"]
  Scan["LeRobot v3.0+ 解析 (scanner.py, scanner_metadata.py)"]
  Layer1["Layer 1 Upsert: datasets & episodes (不変の原盤ミラー)"]
  Layer2["未登録分のみ Layer 2 初期化: curated_episodes (sort_key, clips, version=1)"]

  Input --> Validate
  Validate -->|"Zip Slip・不正シンボリックリンク・トラバーサル・サイズ超過を拒否"| Store
  Store --> Scan
  Scan --> Layer1
  Layer1 -->|"再スキャン時も既存の編集は保持"| Layer2
```

1. **境界バリデーション（`upload_stream.py`, `import_validation.py`, `importer.py`）**: ZIP アップロードは一時ステージングディレクトリへストリーミング展開し（例外・キャンセル時も `try ... finally` で確実に削除）、`..` トラバーサル・Zip Slip・許可ルート外を指すシンボリックリンクを拒否します。ローカルリンク取り込み（`mode="link"`）も `resolve_dataset_root()`（`database.py`）で字句正規化し、対象と親 `<team_id>` ディレクトリの安全性を検証します。
2. **チーム単位のパス分離**: 実ファイルは `ROVON_DATASETS_DIR/<team_id>/<dataset_id>/`（相対 `root_path`）に配置され、異なるチーム同士が同じデータセット名を使っても衝突・情報漏洩しません。
3. **スキャンと 2 層初期化（`scanner.py`）**: 起動時（`lifespan`）および `POST /api/scan` で `meta/info.json`・`meta/episodes/*.parquet`・`meta/tasks.parquet`・`videos/` を解析し Layer 1 を更新します。Layer 2（`curated_episodes`）は新規エピソードのみ初期作成し、既存編集には一切触れません。

---

### 2.2 フロー 2：60fps 同期再生と遅延プレビューキャッシュ（Playback & Scrubbing）

**目的と防ぎたい事故**: データセットは 10,000〜100,000 エピソード規模になり得ます。現在フレーム番号を React の `useState` に持つと、60fps 再生中に React コンポーネントツリー全体が毎秒 60 回再レンダリングされて映像がカクつきます。またサイドバーで矢印キー長押しした際に毎回 MP4 をデコードすると切り替えが引っかかります。

```mermaid
flowchart LR
  UserScrub["再生ヘッド / スクラブ / 矢印キー切替"]
  Store["React 外ストア: playbackStore.ts"]
  Sprites["SpritePreviewStore (100 ep 単位 10x10 WebP)"]
  Telemetry["TelemetryBlockStore (100 ep 単位 TLB1 バイナリ)"]
  Canvas["DOM / <canvas> / uPlot 直接更新 (React 再描画ゼロ)"]
  CacheAPI["GET /sprites/{cam}/{block} & /telemetry/blocks/{block}"]
  BuildLock["排他ビルドロック (_inflight_block_locks) -> ディスクキャッシュ"]

  UserScrub --> Store
  Store -->|"購読コールバック"| Canvas
  Store --> Sprites
  Store --> Telemetry
  Sprites -->|"キャッシュ未生成時"| CacheAPI
  Telemetry -->|"キャッシュ未生成時"| CacheAPI
  CacheAPI --> BuildLock
  BuildLock -->|"100 ep ブロックごとに 1 度だけ生成"| CacheAPI
```

1. **React 外の高頻度状態ストア（`playbackStore.ts`）**: 再生フレーム・再生状態・再生速度（`0.5x / 1x / 1.5x / 2x`）を React 外に保持します。`CameraGrid.tsx`・`TelemetryGraph.tsx`・`TimelineControls.tsx`・`EditTab.tsx` はフレーム購読や `useSyncExternalStore` で直接 DOM / `<video>` / `<canvas>` / `uPlot` を書き換えるため、再生ループで React 全体の再レンダリングが一切起きません。
2. **マルチクリップ同期バリア（`playbackSync.ts`）**: 結合（Merge）済みエピソードは複数のソース MP4 を連続再生するため、クリップ境界をまたぐシーク時は各カメラの `<video>` が目標位置に到達するまで待機してカメラ間のズレを防ぎます。
3. **100 エピソード単位の遅延生成キャッシュ（`video_sprites.py`, `telemetry_blocks.py`）**:
   - **WebP スプライトシート（`GET /api/datasets/{id}/sprites/{camera_key}/{block_index}`）**: 100 エピソード（`10×10` グリッド、`240×135` タイル、`SPRITE_FORMAT_VERSION = "v2"`）を 1 枚の WebP にまとめ `ROVON_CACHE_DIR` に保存します。高速シーク中や切替直後は `<video>` デコード完了前に `<canvas>` へ即座に描画します。
   - **バイナリテレメトリブロック（`GET /api/datasets/{id}/telemetry/blocks/{block_index}`）**: 100 原盤エピソード分の `observation.state` / `action`（各スロット `64` サンプル）を 32 バイト `TLB1` ヘッダ付きバイナリに圧縮し、波形表示を即時化します。
   - **同時ビルドの直列化**: `_inflight_block_locks` により、同じ未キャッシュブロックへの並列リクエストが重複生成処理（PyAV/FFmpeg 負荷スパイク）を起こすのを防ぎます。

---

### 2.3 フロー 3：非破壊編集と O(1) アクター別履歴管理（Curation & Undo/Redo）

**目的と防ぎたい事故**: 分割（Split）や結合（Merge）のたびに連番 `episode_index` を DB 全体で振り直すと、数千〜数万行の `O(N)` ロック・更新が発生して他ユーザーの操作と競合します。また Undo/Redo 用に毎回データセット全体のスナップショットを保存すると JSONB 容量が肥大化します。

```mermaid
sequenceDiagram
  actor User
  participant API as episode_router.py
  participant Engine as editor.py / editor_clips.py
  participant Order as order_key.py
  participant History as history_manager.py
  participant PG as PostgreSQL

  User->>API: 編集要求 (Trim / Task / Split / Merge / Delete) + expected_version
  API->>Engine: RBAC 検証 & actor_id (<user_id>:<tab_id>) 解決
  Engine->>PG: SELECT ... FOR UPDATE (対象行のみロック)
  Engine->>Order: Split/Unmerge 時、Base-62 key_between(prev, next) 算出
  Engine->>PG: curated_episodes 更新 + バージョン加算
  Engine->>History: 差分 before_rows / after_rows のみ記録 (最大 30 世代)
  History->>PG: pg_notify rovon_dataset_events 発行
  API-->>User: EditMutationResult + updated_versions + history
```

1. **Base-62 可変長辞書順キーによる O(1) 並び順管理（`order_key.py`）**: `curated_episodes.sort_key` は `TEXT COLLATE "C"` の可変長 Base-62 文字列です。Split 時は `key_between(prev, next)` で隣接行の間に入るキーを生成するだけで、無関係な他の行を一切更新しません。
2. **アクター別 O(1) 差分 Undo/Redo（`history_manager.py`）**: クライアントはタブ固有の `X-Rovon-Actor-Id`（サーバー側で `<user_id>:<tab_id>` にスコープ化）を送信します。`edit_operations` には変更前後の対象行（`before_rows` / `after_rows`）のみを最大 30 世代（`MAX_HISTORY_GENERATIONS = 30`）保存するため、他人の作業履歴と干渉せず O(1) で Undo/Redo できます。（複数人競合時の挙動は [multi-user-collaboration.md](./design/multi-user-collaboration.md) を参照。）

---

### 2.4 フロー 4：フレーム厳密 LeRobot v3.0+ ZIP エクスポート（Export）

**目的と防ぎたい事故**: Trim や並べ替え後のクリップは MP4 のキーフレーム途中から始まることが多く、単純なバイトコピーや曖昧なシークでは黒フレーム・フレームずれ・タイムスタンプ不整合が生じます。また重いエンコードを FastAPI イベントループ上で同期実行すると、全ユーザーの応答が停止します。

```mermaid
flowchart LR
  Req["POST /api/datasets/{id}/export/jobs (202 Accepted)"]
  Job["バックグラウンドワーカー (export_jobs.py)"]
  Snap["有効な curated_episodes を sort_key 順に取得 (is_deleted=FALSE)"]
  Parquet["Parquet 行・メタデータ再構築 (export_parquet.py)"]
  Video["キーフレーム seek + PTS 厳密フレーム抽出 (video_export.py)"]
  Zip["クリーンな LeRobot v3.0+ ZIP 生成 -> GET .../download"]

  Req --> Job --> Snap
  Snap --> Parquet
  Snap --> Video
  Parquet --> Zip
  Video --> Zip
```

1. **有効クリップの解決（`exporter.py`）**: `is_deleted = FALSE` の `curated_episodes` を `sort_key` 順に走査し、各 `[start_frame, end_frame]` を Layer 1 の実ファイルへ解決します。
2. **メタデータ・タイムスタンプ再採番（`export_parquet.py`）**: `episode_index`・`frame_index`・`timestamp`・`meta/tasks.parquet`・`meta/episodes/*`・`meta/info.json` を 0 ベースで隙間なく再構築します。
3. **フレーム厳密動画再エンコード（`video_export.py`）**: キーフレーム seek と提示タイムスタンプ（PTS）基準の厳密なフレーム選択をカメラごとに並列実行し、フレームずれをゼロに抑えます。
4. **イベントループ非ブロック実行（`export_jobs.py`）**: `POST /api/datasets/{id}/export/jobs` は即座に `202 Accepted` を返し、進捗ポーリングと `/download` を提供します。

---

## 3. コード探索用索引

### Backend (`backend/src/rovon_server/`)

依存方向は常に **API ルータ境界 → ドメイン・ユースケース層 → 永続化・スキーマ層** への単方向です。

| レイヤー | 主要モジュール | 責務 |
| :--- | :--- | :--- |
| **エントリ・配信** | `main.py`, `cli.py`, `static_frontend.py` | FastAPI 生成、`lifespan` 起動/終了、`rovon` CLI、SPA 静的配信 |
| **API ルータ** | `routers.py`, `auth_router.py`, `team_router.py`, `dataset_router.py`, `episode_router.py`, `media_router.py`, `presence_router.py`, `storage_router.py`, `router_common.py` | リクエスト検証、RBAC 注入、ドメイン例外から HTTP（`401`/`403`/`404`/`409`）への変換 |
| **認証・RBAC・チーム** | `auth.py`, `auth_security.py`, `session_service.py`, `rate_limit.py`, `authorization.py`, `profile.py`, `teams.py`, `team_common.py`, `team_members.py`, `team_datasets.py`, `team_cli.py` | `rovon_session` 認証、`scrypt`、CSRF/レート制限、`Team → Dataset` RBAC、WebP アバター無害化 |
| **取込・スキャン・検索** | `importer.py`, `import_validation.py`, `upload_stream.py`, `scanner.py`, `scanner_metadata.py`, `services.py`, `dataset_queries.py`, `episode_queries.py`, `telemetry_queries.py` | 取込境界防御、LeRobot v3.0+ 解析、Keyset ページング、プレビュー/テレメトリ取得 |
| **編集・同期** | `editor_common.py`, `editor.py`, `editor_clips.py`, `history_manager.py`, `order_key.py`, `presence.py`, `presence_common.py`, `realtime.py` | 3-Way 楽観的ロック、Base-62 キー、O(1) Undo/Redo、ソフトプレゼンス、`LISTEN/NOTIFY` SSE Hub |
| **メディア・キャッシュ・出力** | `media_paths.py`, `video_frame.py`, `video_sprites.py`, `telemetry_blocks.py`, `cache_file_utils.py`, `storage.py`, `storage_stats.py`, `exporter.py`, `export_jobs.py`, `export_parquet.py`, `export_types.py`, `video_export.py` | Range 動画配信、単フレーム抽出、`10×10` WebP スプライト、`TLB1` ブロック、容量集計、ZIP エクスポート |
| **永続化・スキーマ** | `database.py`, `migrations.py`, `models.py` | PostgreSQL SQLAlchemy 2.0 ORM、カラム検査付き冪等マイグレーション、Pydantic v2 モデル |

### Frontend (`frontend/src/`)

| レイヤー | 主要パス | 責務 |
| :--- | :--- | :--- |
| **ルーティング・画面** | `App.tsx`, `main.tsx`, `pages/{RootRedirectPage,LoginPage,HomePage,DatasetsPage,DatasetStudioPage,TeamsIndexPage,TeamDetailPage,SettingsPage}.tsx` | React Router v7 遅延ロード SPA ルート |
| **Studio・UI** | `components/CurationStudio.tsx`, `HeaderBar.tsx`, `EpisodeSidebar.tsx`, `CameraGrid.tsx`, `TelemetryGraph.tsx`, `TimelineControls.tsx`, `InspectorPane.tsx`, `CollaboratorsPopover.tsx`, `ConflictResolutionDialog.tsx`, `components/studio/*`, `components/inspector/*`, `components/teams/*`, `components/settings/*`, `components/ui/*` | 3 ペイン Studio、グローバル通知バー、`@base-ui/react` shadcn 部品、`lucide-react` |
| **React 外ストア** | `lib/playbackStore.ts`, `playbackSync.ts`, `playbackTypes.ts`, `spritePreviewStore.ts`, `spriteFallback.ts`, `telemetryBlockStore.ts`, `telemetryBlockParser.ts`, `lruCache.ts` | 60fps 再生ループ、`<canvas>` スプライト描画、`TLB1` LRU キャッシュ |
| **API・同時編集・状態** | `lib/api.ts`, `lib/api/*`, `lib/collaboration.ts`, `lib/useEpisodePresence.ts`, `lib/clipPlayback.ts`, `lib/virtualList.ts`, `lib/settings.ts`, `lib/workspacePreferences.ts`, `lib/theme.ts`, `lib/i18n.ts`, `lib/locales/{en,ja,types}.ts` | 型付き API クライアント、SSE/プレゼンス、派生 dirty 判定、競合差分サマリー、日英 i18n |
| **型定義** | `types/rovon.ts` | Backend Pydantic スキーマに対応する TypeScript strict 型定義 |
