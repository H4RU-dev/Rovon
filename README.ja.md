<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

[English](./README.md) | 日本語

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
![LeRobot v3.0+](https://img.shields.io/badge/LeRobot-v3.0%2B-orange)
![Python 3.11–3.13](https://img.shields.io/badge/Python-3.11%E2%80%933.13-blue)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green)
[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/bNm4q7dyn)
[![X](https://img.shields.io/badge/X-@Rovon__ai-000000?logo=x&logoColor=white)](https://x.com/Rovon_ai)

**Rovon**（`Rovon-AI/rovon`）は、**LeRobot v3.0+** データセットの閲覧・非破壊編集・チーム共同キュレーションを行う Web プラットフォームです。Parquet / MP4 / JSON を直接読み書きするため `lerobot` や `torch` に依存せず、単一オリジンの FastAPI プロセスで API と Web UI を提供します。

<!--
  デモ動画プレースホルダー:
  GitHub の README では相対パスの MP4 がプレイヤー展開されないことがあります。
  公開時は GitHub の Issue / PR 欄へアップロードして発行した URL に `src` を差し替えてください。
  <p align="center">
    <video src="./docs/images/rovon-demo.mp4" controls width="840"></video>
  </p>
-->

---

## できること

### 1. 高速マルチモーダル再生（可視化ツール相当）
- **60fps 同期再生**: 複数カメラの映像を `0.5x`〜`2x` 倍速・コマ送り対応で、ブラウザ上で途切れなく同期再生します。
- **自由なカメラレイアウト**: 水平・垂直の複合分割、ドラッグ＆ドロップでの並び替え、境界リサイズ、Focus（1 カメラを大きく映し、他をドラッグ可能な PiP で重ねる）、Solo 表示（`Esc`）、ワンクリックの `Reset layout` に対応しています。
- **波形連動＆高速スクラブ**: `observation.state` / `action` の波形グラフをクリック／ドラッグでシークでき、1 万〜10 万エピソード規模でも矢印キー長押しで素早く切り替えられます。

### 2. 非破壊タイムライン編集 & フレーム厳密出力（DAW／動画編集ソフト相当）
- **原盤データに触れない運用**: 編集状態は原盤データセットと分離して管理されるため、ディスク上のデータセットを再スキャンしても編集内容は失われません。
- **タイムライン編集**: Trim（`I` / `O`）、Split（`S`）、複数エピソードの Merge、タスク文言の編集、論理削除、タブ単位で最大 30 世代の Undo / Redo が可能です。
- **フレーム厳密な LeRobot v3.0+ ZIP エクスポート**: Trim や Merge 後のクリップをフレームずれなく再構築・再採番し、そのまま学習に使える LeRobot v3.0+ ZIP として出力します。

### 3. チーム権限管理 & リアルタイム共同編集（Git / 共同編集 Web アプリ相当）
- **チームワークスペース & 柔軟な権限管理**: 個人用・共有チームごとにデータセットを整理し、ロールベースのアクセス制御とメンバー単位の個別権限オーバーライドを設定できます。
- **リアルタイムプレゼンス & 同期**: 誰がどのエピソードを閲覧・編集中かを確認でき、ワンクリックでそのエピソードへ移動できます。閲覧中は他メンバーの変更が即座に反映されます。
- **安全な同時編集**: タスク文言とクリップ範囲など独立した編集は自動マージされ、衝突した変更は差分モーダルで「最新採用 / 上書き / スキップ」を選択できます。

<!--
  Studio スクリーンショットプレースホルダー（画像を追加したらコメントアウトを外してパスを更新してください）
  <p align="center">
    <img src="./docs/images/studio-overview.png" alt="Rovon Curation Studio" width="840" />
  </p>
-->

---

## クイックスタート

### 動作要件
- **PostgreSQL**（16 以上推奨）
- **uv**（Python 3.11–3.13 / Backend は `.python-version` で `3.12` を指定）
- **Node.js** 22 以上（`22.12+` 推奨） & **npm**

以下のコマンドはすべて `Rovon/` リポジトリルート直下で実行してください。

### 1. PostgreSQL の起動と `.env` の設定

ローカル環境で最も手軽に DB を用意する方法は Docker です：

```bash
docker run -d --name rovon-postgres \
  -e POSTGRES_USER=rovon \
  -e POSTGRES_PASSWORD=your_password \
  -e POSTGRES_DB=rovon \
  -p 5432:5432 \
  -v rovon_pgdata:/var/lib/postgresql/data \
  postgres:16
```

[`.env.example`](./.env.example) を `.env` にコピーし、`DATABASE_URL` を設定します（SQLAlchemy + `psycopg` v3 を使うため、スキームは必ず `postgresql+psycopg://` を指定してください）：

```bash
cp .env.example .env
```

```dotenv
DATABASE_URL=postgresql+psycopg://rovon:your_password@localhost:5432/rovon
```

パスワードに URL 予約文字（`%`, `@`, `:`, `/`, `?`, `#`, `&`, `+` 等）が含まれる場合は URL エンコードしてください（`python3 -c "from urllib.parse import quote_plus; print(quote_plus('p@ss#word'))"`）。

<details>
<summary>Docker を使わず OS へ直接 PostgreSQL を導入する場合（Ubuntu/Debian, macOS, Windows）</summary>

1. PostgreSQL をインストールして起動します：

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

     *(`psql` が見つからない場合は `$(brew --prefix postgresql@16)/bin` を `PATH` に追加してください。)*

   - **Windows**: [PostgreSQL 公式インストーラ](https://www.postgresql.org/download/windows/) または `winget install PostgreSQL.PostgreSQL.16` で導入します。

2. `rovon` ユーザーとデータベースを作成します（テーブルはサーバー起動時に自動作成されます）：

   ```bash
   # Ubuntu / Debian: sudo -u postgres psql
   # macOS / Windows: psql postgres
   CREATE USER rovon WITH PASSWORD 'your_password';
   CREATE DATABASE rovon OWNER rovon;
   \q
   ```

</details>

### 2. 依存関係のインストールとビルド

```bash
# Backend 依存パッケージのインストール
uv sync --project backend

# Frontend 静的 SPA バンドルのビルド（frontend/dist/ へ出力）
cd frontend && npm install && npm run build && cd ..
```

### 3. Rovon の起動

```bash
uv run --project backend rovon
```

ブラウザで **`http://localhost:8000`**（LAN 内の別 PC からは `http://<サーバIP>:8000`）を開きます。FastAPI が静的 UI と `/api/*` を単一オリジン・単一ポートで配信するため、プロキシや CORS 設定は不要です。

<details>
<summary>アクセス URL・HMR 開発モード・運用メモ（Rescan / Default チーム / Git LFS）</summary>

| 画面 / API | ローカル PC | 社内 LAN / 共有サーバー | 備考 |
| :--- | :--- | :--- | :--- |
| **Rovon Web 画面** | `http://localhost:8000` | `http://<サーバIP>:8000` | FastAPI が直接配信するメイン 3 ペイン Studio |
| **API ドキュメント (Swagger UI)** | `http://localhost:8000/docs` | `http://<サーバIP>:8000/docs` | `ROVON_ENABLE_DOCS=false` で無効化可 |
| **ヘルスチェック** | `http://localhost:8000/health` | `http://<サーバIP>:8000/health` | `{"status": "ok"}` を返却 |
| **Frontend 開発サーバー (HMR)** | `http://localhost:3000` | `http://<サーバIP>:3000` | `:8000` 起動状態で `cd frontend && npm run dev` |

- **運用中のデータセット更新**: データセットはチーム単位の分離パス（`./data/datasets/<team_id>/<dataset_id>`）に保存されます。ファイル追加・更新時にサーバー再起動は不要で、ヘッダー右上の **Rescan**（または `POST /api/scan?team_id=...`）で即時反映されます。
- **チーム自動移行と Default オーナー**: 起動時に既存 DB も `Team → Dataset` モデルへ自動移行されます（各ユーザーの `Personal` チーム＋共有 `Default` チーム）。`Default` チームのオーナーは `ROVON_INITIAL_OWNER_USERNAME` または `uv run --project backend python -m rovon_server.team_cli set-default-owner <username>` で指定します。
- **Hugging Face データセットの取得（Git LFS）**: `git clone` した場合は `git lfs pull` を実行するか `hf download` を使用し、`.parquet` / `.mp4` がポインタファイルのままにならないようにしてください。

</details>

---

## キーボードショートカット

| ショートカット | 操作 |
| :--- | :--- |
| `Space` | 再生 / 一時停止 |
| `←` / `→` | 1 フレーム戻る / 進む |
| `↑` / `↓` | 前後のエピソードに切り替え |
| `I` / `O` | 現在フレームを開始点（In）/ 終端点（Out）として Trim |
| `S` | 現在フレーム位置でエピソードを分割（Split） |
| `Delete` / `Backspace` | 選択中エピソードを論理削除 |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Y` / `Cmd+Shift+Z` | Redo |
| `Esc` | カメラの Solo 表示を解除 |

---

## 設定・開発向け情報

<details>
<summary>環境変数リファレンス（クリックして展開）</summary>

| 変数名 | 必須 / デフォルト値 | 説明 |
| :--- | :--- | :--- |
| `DATABASE_URL` | **必須** | PostgreSQL 接続 URL（`postgresql+psycopg://<user>:<password>@<host>:<port>/<dbname>`） |
| `ROVON_HOST` | `0.0.0.0` | `rovon` CLI の待ち受けホスト |
| `ROVON_PORT` | `8000` | `rovon` CLI の待ち受けポート |
| `ROVON_FRONTEND_DIST_DIR` | `<repo>/frontend/dist` | FastAPI が配信するビルド済みフロントエンドディレクトリ |
| `ROVON_ENABLE_DOCS` | `true` | Swagger UI（`/docs`）・ReDoc（`/redoc`）・`/openapi.json` の公開可否 |
| `ROVON_DATASETS_DIR` | `<repo>/data/datasets` | データセット格納ルートディレクトリ |
| `ROVON_CACHE_DIR` | `<repo>/data/.rovon_cache` | スプライトシートおよび `TLB1` テレメトリブロックのキャッシュディレクトリ |
| `ROVON_BACKEND_URL` | `http://127.0.0.1:8000` | Vite 開発サーバーの `/api` プロキシ先 Backend URL（HMR 時のみ） |
| `ROVON_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | 許可する CORS オリジン（HMR や別オリジン構成時のみ） |
| `VITE_API_URL` | `""`（同一オリジン `/api/*`） | 別オリジンの Backend へ接続する場合のみ指定 |
| `ROVON_DEV_AUTH_MODE` | `false` | ローカル開発専用ワンクリックログイン（`POST /api/auth/dev-login`）の有効化。共有・本番環境では `false` 推奨 |
| `ROVON_ALLOW_REGISTRATION` | `true` | ログイン画面からの新規アカウント作成を許可するかどうか |
| `ROVON_SESSION_TTL_HOURS` | `168` | 通常ログインセッションの有効期限（時間、`1`〜`720`） |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | 開発モードセッションの有効期限（時間、`1`〜`168`） |
| `ROVON_COOKIE_SECURE` | `auto` | セッション Cookie の `Secure` 属性制御（`auto` は HTTPS / `X-Forwarded-Proto` に追従） |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | `true` 時のみ新規ユーザーを共有 `Default` チームへ `viewer` で自動参加 |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | `Default` チームのオーナー未設定時に `owner` を付与するユーザー名 |

</details>

<details>
<summary>ディレクトリ構成・テスト実行コマンド（クリックして展開）</summary>

```text
Rovon/
├── backend/                  # FastAPI バックエンド、PostgreSQL ORM、LeRobot v3.0+ I/O
├── frontend/                 # Vite + React 19 + React Router SPA（frontend/dist/ へ出力）
├── docs/                     # 設計・アーキテクチャ・API ドキュメント（英語 & docs/ja/ 日本語版）
├── scripts/                  # フルスタック検証スクリプト
├── data/datasets/            # データセット格納ディレクトリ（Git 管理対象外）
├── .env.example              # 環境変数テンプレート
├── CONTRIBUTING.md           # 開発・コントリビュートガイド
└── LICENSE                   # Apache License 2.0
```

コントリビュート手順の詳細は [CONTRIBUTING.md](./CONTRIBUTING.md) を参照してください。テスト一式の実行コマンドは以下のとおりです：

```bash
cd backend && uv run ruff check src tests && uv run python -m unittest discover -s tests
cd frontend && npm run lint && npx tsc --noEmit && npm run test && npm run build
cd frontend && npm run test:e2e
bash scripts/run_fullstack_e2e.sh
```

</details>

---

## ドキュメント

アーキテクチャ、DB スキーマ、同時編集仕様などの詳細は [`docs/ja/`](./docs/ja/README.md) にまとめています：

| ドキュメント | 内容 |
| :--- | :--- |
| [architecture.md](./docs/ja/architecture.md) | 単一オリジン構成、2 層設計、4 つのコアデータフロー、コード索引 |
| [design/multi-user-collaboration.md](./docs/ja/design/multi-user-collaboration.md) | ソフトプレゼンス、SSE Hub、Clean/Dirty 状態遷移、3-Way 自動マージと `409` ルール |
| [design/ui-design-system.md](./docs/ja/design/ui-design-system.md) | 3 ペイン Studio 構成、視覚ルール、競合ダイアログ仕様 |
| [database-schema.md](./docs/ja/database-schema.md) | PostgreSQL テーブル構成、項目別バージョン管理、冪等マイグレーション |
| [api-and-rbac.md](./docs/ja/api-and-rbac.md) | Cookie/CSRF 認証、`Team → Dataset` RBAC、全エンドポイント一覧 |
| [setup-and-env.md](./docs/ja/setup-and-env.md) | 詳細セットアップ手順、CLI、環境変数リファレンス |
| [testing-and-verification.md](./docs/ja/testing-and-verification.md) | 4 層テストピラミッドと CI 検証 |

---

## ライセンス

**Rovon** 本体のソースコードは **[Apache License, Version 2.0](./LICENSE)** の下で公開されています（Copyright 2026 Rovon-AI）。

### サードパーティコンポーネント

Rovon のアプリケーション本体は、公開された LeRobot v3.0+ データセット仕様に準拠してフルスクラッチで開発されています。リポジトリ内に直接配置しているサードパーティ製の汎用 UI コンポーネントは以下のとおりです：

- **`frontend/src/components/ui/`**（`accordion.tsx`、`alert-dialog.tsx`、`badge.tsx`、`button.tsx`、`checkbox.tsx`、`dialog.tsx`、`input.tsx`、`popover.tsx`、`progress.tsx`、`switch.tsx`、`tabs.tsx`、`tooltip.tsx`）および **`frontend/src/styles/globals.css`** のベーステーマ CSS 変数:
  - **[shadcn/ui](https://ui.shadcn.com/)**（MIT License）により生成された標準 UI コンポーネント群です。
  - **[@base-ui/react](https://base-ui.com/)**（MIT License）、**[Tailwind CSS](https://tailwindcss.com/)**（MIT License）、**[class-variance-authority](https://cva.style/)**（Apache-2.0 License）、**[lucide-react](https://lucide.dev/)**（ISC License）をベースとしています。
- **ローカルバンドルフォント（`frontend/package.json`）**:
  - **[@fontsource/inter](https://fontsource.org/fonts/inter)** および **[@fontsource/jetbrains-mono](https://fontsource.org/fonts/jetbrains-mono)**（SIL Open Font License 1.1）を同梱し、オフライン環境でも UI・テレメトリ数値のタイポグラフィを一貫表示します。
