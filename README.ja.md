<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

[English](./README.md) | 日本語

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
![LeRobot v3.0+](https://img.shields.io/badge/LeRobot-v3.0%2B-orange)
![Python 3.11–3.13](https://img.shields.io/badge/Python-3.11%E2%80%933.13-blue)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green)
![Status: Beta](https://img.shields.io/badge/Status-Beta-yellow)
[![Discord](https://img.shields.io/badge/Discord-Join-5865F2?logo=discord&logoColor=white)](https://discord.gg/bNm4q7dyn)
[![X](https://img.shields.io/badge/X-@Rovon__ai-000000?logo=x&logoColor=white)](https://x.com/Rovon_ai)

> **チームで LeRobot データセットを仕上げる** — エピソードを分担し、誰がどこを触っているか見ながら、互いの上書きを防いで編集できます。*（β版）*

Rovon（`Rovon-AI/rovon`）は現在 **β版** として公開しています（PyPI パッケージ `0.2.0b1` / GitHub プレリリースタグ `v0.1.0-beta.1` 等）。**LeRobot v3.0+** の Parquet / MP4 / JSON を直接読み書きするため `lerobot` や `torch` に依存せず、元ファイルは変えずに編集結果を非破壊で管理します。編集完了後は、フレームずれのない LeRobot v3.0+ ZIP としてエクスポートできます。

<p align="center">
  <img src="./docs/images/rovon-demo.gif" alt="Rovon 共同キュレーションデモ（ライブ同期・プレゼンス表示・競合検知）" width="960" />
</p>

---

## Rovon を選ぶ理由

- **Parallel curation（並列キュレーション）** — エピソードを分担し、プレゼンス表示で互いの担当箇所がすぐ分かります。
- **Collision-safe（衝突防止）** — 独立した編集は自動マージされ、競合時はモーダルで検知して黙って上書きしません。
- **Frame-exact export（フレーム厳密出力）** — 非破壊の Trim / Split / Merge / 論理削除から、フレーム正確な LeRobot v3.0+ ZIP を書き出せます。

---

## クイックスタート

> **前提**: [Docker](https://docs.docker.com/get-docker/)（Docker Compose v2 対応）がインストールされていること。

```bash
git clone https://github.com/Rovon-AI/rovon.git
cd rovon
docker compose up -d
```

ブラウザで **`http://localhost:8000`** を開くとログイン / アカウント登録画面が表示されます（初回ビルドは約 3〜5 分、DB テーブル作成とマイグレーションは起動時に自動実行されます）。

> **サンプルデータ（任意）**: ホスト側に `uv` がある場合は、`uv run --project backend python scripts/generate_dummy_dataset.py` を実行すると、`./data/datasets/`（コンテナへマウント済み）に 2D アニメーション付きのオリジナルデモ 2 種（`rovon_arm_demo/`・`rovon_mobile_demo/`）を生成できます。生成後は Web UI の **Import Dataset → Local path** から `/app/data/datasets/rovon_arm_demo` を指定して取り込めます。（※ 実行用 Docker イメージ内に `scripts/` は含まれていないため、Docker のみの環境ではコンテナ内から生成スクリプトを実行できません。）

> **⚠️ セキュリティ**: `compose.yaml` の開発用デフォルトパスワード（`POSTGRES_PASSWORD=rovon_dev_password`）はローカル試用専用です。**共有・本番環境では必ず変更**してください。

<details>
<summary>Docker の詳細設定（停止・初期化・ポート競合・外部ドライブ・非 root UID/GID）（クリックして展開）</summary>

- **停止 / 初期化**: `docker compose down` で停止します（DB データは名前付きボリューム `rovon_pgdata` に保持）。DB データも消して初期化したい場合のみ `docker compose down -v` を実行してください。
- **デフォルトパスワードの変更**: `.env.example` を `.env` にコピーし、`POSTGRES_PASSWORD` に強力なパスワードを設定してから `docker compose up -d` を実行してください。
- **ポート競合が発生した場合**: `Bind for 0.0.0.0:8000 failed: port is already allocated` などのエラーが出た場合は、`.env` または環境変数で `ROVON_PORT` を変更します：
  ```bash
  ROVON_PORT=8080 docker compose up -d
  # または .env に ROVON_PORT=8080 を追記して docker compose up -d
  ```
  変更後は `http://localhost:8080` でアクセスできます。
- **データセット保存先・キャッシュ先の変更（別ディスク / 外付けストレージ）**: デフォルトでは `./data/datasets` と `./data/.rovon_cache` がコンテナ内にバインドマウントされます。分離したい場合は `.env` に以下を設定してください：
  ```dotenv
  ROVON_DATASETS_HOST_DIR=/mnt/external-ssd/rovon/datasets
  ROVON_CACHE_HOST_DIR=./data/.rovon_cache
  ```
  - **事前にディレクトリを作成する**: 指定パスが存在しない場合、Docker が `root` 所有で作ってしまうことがあります。`docker compose up -d` の前に `mkdir -p` で作成してください。
  - **シンボリックリンクの注意**: マウント外を指すシンボリックリンクはコンテナ内から辿れないため、対象ディレクトリを直接 `ROVON_DATASETS_HOST_DIR` に指定してください。
- **非 root 実行（Linux での UID / GID 合わせ）**: `app` コンテナは非 root ユーザー（デフォルト `UID=1000` / `GID=1000`）で実行されます。Linux で UID / GID が異なる場合は `id -u` / `id -g` で確認し、`.env` に設定してください：
  ```dotenv
  ROVON_UID=1001
  ROVON_GID=1001
  ```
  設定後は `docker compose up -d` で反映されます（既存ディレクトリに root 所有ファイルがある場合は `sudo chown -R $(id -u):$(id -g) ./data/datasets ./data/.rovon_cache` 等で修正してください）。

</details>

---

## 複数人での同時編集（LAN / `localhost` 以外からの接続）

Rovon はデフォルトで `0.0.0.0:8000` で待ち受け、Web UI と API を単一ポートから配信するため、同一ネットワーク内の別 PC からホストの IP アドレスを指定するだけで複数人同時編集ができます。

### 1. ホスト（サーバー）側を起動する

1. `.env.example` を `.env` にコピーし、共有環境向けに `POSTGRES_PASSWORD` を強力なパスワードへ変更します（`ROVON_DEV_AUTH_MODE=false` のままにします）。
2. ホストマシンで Rovon を起動します（`docker compose up -d`）。
3. ホストのファイアウォール等で TCP ポート **`8000`**（`ROVON_PORT` 変更時はそのポート）の受信を許可します（例: Ubuntu `ufw` の場合は `sudo ufw allow 8000/tcp`）。

### 2. ホストの IP アドレスを確認する

- **Linux**: `hostname -I`
- **macOS**: `ipconfig getifaddr en0`（Wi-Fi の場合）またはシステム設定 → ネットワーク
- **Windows**: `ipconfig`（IPv4 アドレスを確認）

### 3. 別 PC（共同編集者）から接続する

- **同一 LAN 内**: 各メンバーのブラウザで **`http://<ホストのIPアドレス>:8000`**（`ROVON_PORT` 変更時は `:<ROVON_PORT>`）を開きます。クライアント PC 側では `localhost` ではなくホストの IP アドレスを使用してください。
- **別ネットワーク / インターネット越し**: HTTP を直接公開せず、VPN（Tailscale / WireGuard 等）または HTTPS 対応リバースプロキシ（Nginx / Caddy 等）経由で接続してください。`ROVON_COOKIE_SECURE=auto`（既定）により、HTTPS（`X-Forwarded-Proto: https`）ではセッション Cookie の `Secure` 属性が自動で有効になります。
- ※ 単一オリジン配信のため、`ROVON_CORS_ORIGINS` や `VITE_API_URL` の設定は不要です。

### 4. アカウント作成とチーム権限の設定

1. 各メンバーがそれぞれ自分のアカウントを登録・ログインします。
2. **Teams** 画面で共有チームを作成します（既存の共有 `Default` チームを使う場合は `ROVON_INITIAL_OWNER_USERNAME` でオーナーを指定）。
3. チームにメンバーを**ユーザー名指定**で追加し、`editor` または `admin` など編集可能なロールを付与します（`viewer` は閲覧専用）。
4. 対象データセットをそのチームへインポート（または移動）すれば、同じデータセットを同時に開いてプレゼンス表示・SSE 自動同期・3-Way 自動マージ・競合差分モーダル付きで同時編集できます。

---

## 機能詳細

### 高速マルチモーダル再生
- **60fps 同期再生**: 複数カメラの映像を `0.5x`〜`2x` 倍速・コマ送り対応で、ブラウザ上で途切れなく同期再生します。
- **自由なカメラレイアウト**: 水平・垂直の複合分割、ドラッグ＆ドロップでの並び替え、境界リサイズ、Focus（1 カメラを大きく映し、他をドラッグ可能な PiP で重ねる）、Solo 表示（`Esc`）、ワンクリックの `Reset layout` に対応しています。
- **波形連動＆高速スクラブ**: `observation.state` / `action` の波形グラフをクリック／ドラッグでシークでき、1 万〜10 万エピソード規模でも矢印キー長押しで素早く切り替えられます。

### 非破壊タイムライン編集 & 出力
- **原盤データに触れない運用**: 編集状態は原盤データセットと分離して管理されるため、ディスク上のデータセットを再スキャンしても編集内容は失われません。
- **タイムライン編集**: Trim（`I` / `O`）、Split（`S`）、複数エピソードの Merge、タスク文言の編集、論理削除、タブ単位で最大 30 世代の Undo / Redo が可能です。
- **フレーム厳密な LeRobot v3.0+ ZIP エクスポート**: Trim や Merge 後のクリップをフレームずれなく再構築・再採番し、そのまま学習に使える LeRobot v3.0+ ZIP として出力します。

### チーム権限管理 & リアルタイム共同編集
- **チームワークスペース & 柔軟な権限管理**: 個人用・共有チームごとにデータセットを整理し、ロールベースのアクセス制御とメンバー単位の個別権限オーバーライドを設定できます。
- **リアルタイムプレゼンス & 同期**: 誰がどのエピソードを閲覧・編集中かを確認でき、ワンクリックでそのエピソードへ移動できます。閲覧中は他メンバーの変更が即座に反映されます。
- **安全な同時編集**: タスク文言とクリップ範囲など独立した編集は自動マージされ、衝突した変更は差分モーダルで「最新採用 / 上書き / スキップ」を選択できます。

---

## キーボードショートカット

- `Space`: 再生 / 一時停止
- `←` / `→`: 1 フレーム戻る / 進む
- `↑` / `↓`: 前後のエピソードに切り替え
- `I` / `O`: 現在フレームを開始点（In）/ 終端点（Out）として Trim
- `S`: 現在フレーム位置でエピソードを分割（Split）
- `Delete` / `Backspace`: 選択中エピソードを論理削除
- `Ctrl+Z` / `Cmd+Z`: Undo
- `Ctrl+Y` / `Cmd+Shift+Z`: Redo

---

## 開発者向け（ローカル開発・テスト）

Rovon のコードを開発・デバッグする場合は、リビルド不要で高速に反復できるよう **ハイブリッド構成（PostgreSQL だけ Docker ＋ Backend/Frontend はローカル実行）** を推奨します。アーキテクチャ規約やコントリビュート手順の詳細は [CONTRIBUTING.md](./CONTRIBUTING.md) を参照してください。

### 動作要件

- **PostgreSQL**（Docker またはローカルに起動済みのサーバー）
- **uv**（Python パッケージ & 環境マネージャ、Python 3.11–3.13 / Backend は `.python-version` で `3.12` を指定）
- **Node.js** 22 以上（`22.12+` 推奨） & **npm**

特記がない限り、コマンドは `Rovon/` ディレクトリ直下で実行してください。

### 1. PostgreSQL の起動と `DATABASE_URL` 設定

- **ハイブリッド構成（おすすめ・Docker で DB のみ起動）**:
  ```bash
  docker run -d --name rovon-postgres \
    -e POSTGRES_USER=rovon \
    -e POSTGRES_PASSWORD=your_password \
    -e POSTGRES_DB=rovon \
    -p 5432:5432 \
    -v rovon_pgdata:/var/lib/postgresql/data \
    postgres:16
  ```
- **ローカルへ直接インストールする場合**:
  - Ubuntu / Debian: `sudo apt update && sudo apt install -y postgresql postgresql-contrib && sudo systemctl enable --now postgresql`
  - macOS (Homebrew): `brew install postgresql@16 && brew services start postgresql@16`
  - Windows: [PostgreSQL 公式インストーラ](https://www.postgresql.org/download/windows/) または `winget install PostgreSQL.PostgreSQL.16`
  - インストール後、`psql`（Ubuntu: `sudo -u postgres psql` / macOS・Windows: `psql postgres`）でユーザーと DB を作成：
    ```sql
    CREATE USER rovon WITH PASSWORD 'your_password';
    CREATE DATABASE rovon OWNER rovon;
    \q
    ```

[`.env.example`](./.env.example) を `.env` にコピーし、`DATABASE_URL` を設定します（スキームは必ず `postgresql+psycopg://` を使用し、パスワードに `%`, `@`, `:`, `/`, `?`, `#`, `&`, `+` 等が含まれる場合は URL エンコードしてください）：

```bash
cp .env.example .env
```

```dotenv
DATABASE_URL=postgresql+psycopg://rovon:your_password@localhost:5432/rovon
```

### 2. 依存インストール・起動・HMR 開発モード

```bash
# Backend 依存インストール
uv sync --project backend

# Frontend 依存インストール & 本番ビルド（単一ポート :8000 配信用）
cd frontend && npm install && npm run build && cd ..

# Backend 起動（:8000 で /api/* とビルド済み SPA を配信）
uv run --project backend rovon
```

フロントエンドを編集しながら開発する場合は、上記 Backend（`:8000`）を起動した状態で別ターミナルから Vite HMR 開発サーバー（`:3000`）を起動します：

```bash
cd frontend
npm run dev
```

### 3. アクセス URL

| 画面 / API | ローカル PC | 社内 LAN / 共有サーバー | 備考 |
| :--- | :--- | :--- | :--- |
| **Rovon Web 画面** | `http://localhost:8000` | `http://<サーバIP>:8000` | FastAPI が直接配信するメイン 3 ペイン画面（ポート `8000` のみ開放） |
| **Backend API ドキュメント (Swagger UI)** | `http://localhost:8000/docs` | `http://<サーバIP>:8000/docs` | 全 REST API 仕様を確認可能（`ROVON_ENABLE_DOCS=false` で無効化可） |
| **Backend ヘルスチェック** | `http://localhost:8000/health` | `http://<サーバIP>:8000/health` | `{"status": "ok"}` を返却 |
| **Frontend 開発サーバー (HMR 専用)** | `http://localhost:3000` | `http://<サーバIP>:3000` | `npm run dev` 起動時のみ使用 |

### 4. デモ用ダミーデータセットの生成（任意）

Rovon オリジナルの 2D アニメーション付きデモデータセット（`rovon_arm_demo/`・`rovon_mobile_demo/`、各 5 エピソード・波形完全連動）を `./data/datasets/` 配下に通常のディレクトリとして生成できます：

```bash
uv run --project backend python scripts/generate_dummy_dataset.py
# 例: 個別指定・出力先変更（/tmp/rovon_arm_demo/ に生成）
# uv run --project backend python scripts/generate_dummy_dataset.py --dataset rovon_arm_demo --output-dir /tmp
```

### 5. テスト・検証コマンド

```bash
cd backend && uv run ruff check src tests && uv run python -m unittest discover -s tests
cd frontend && npm run lint && npx tsc --noEmit && npm run test && npm run build
cd frontend && npm run test:e2e
bash scripts/run_fullstack_e2e.sh
```

<details>
<summary>環境変数一覧（クリックして展開）</summary>

| 変数名 | 必須 / デフォルト値 | 説明 |
| :--- | :--- | :--- |
| `DATABASE_URL` | **必須** | PostgreSQL 接続 URL（`postgresql+psycopg://<user>:<password>@<host>:<port>/<dbname>`） |
| `ROVON_HOST` | `0.0.0.0` | `rovon` CLI の待ち受けホスト |
| `ROVON_PORT` | `8000` | `rovon` CLI の待ち受けポート |
| `ROVON_FRONTEND_DIST_DIR` | `<repo>/frontend/dist` | FastAPI が配信するビルド済みフロントエンドディレクトリ（相対パスはリポジトリルート基準） |
| `ROVON_ENABLE_DOCS` | `true` | Swagger UI（`/docs`）・ReDoc（`/redoc`）・`/openapi.json` を公開するかどうか（`false` で無効化） |
| `ROVON_DATASETS_DIR` | `<repo>/data/datasets` | データセット格納ディレクトリ（相対パスはリポジトリルート基準） |
| `ROVON_CACHE_DIR` | `<repo>/data/.rovon_cache` | 遅延生成されるカメラ用スプライトシートおよびバイナリテレメトリブロックのキャッシュディレクトリ |
| `ROVON_DATASETS_HOST_DIR` | `./data/datasets` | **Docker Compose 用**: コンテナ内 `/app/data/datasets` にバインドマウントするホスト側ディレクトリ |
| `ROVON_CACHE_HOST_DIR` | `./data/.rovon_cache` | **Docker Compose 用**: コンテナ内 `/app/data/.rovon_cache` にバインドマウントするホスト側ディレクトリ |
| `ROVON_UID` / `ROVON_GID` | `1000` / `1000` | **Docker Compose 用**: `app` コンテナを実行する非 root ユーザーの UID / GID |
| `ROVON_BACKEND_URL` | `http://127.0.0.1:8000` | Vite 開発サーバーの `/api` プロキシ先 Backend URL（UI 開発 HMR 時のみ使用） |
| `ROVON_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | 許可する CORS オリジン（Vite 開発 HMR や別オリジン構成時のみ使用） |
| `VITE_API_URL` | `""`（同一オリジン `/api/*`） | Frontend ビルドを別オリジンの Backend へ直接接続する場合のみ指定 |
| `ROVON_DEV_AUTH_MODE` | `false` | ローカル開発専用のワンクリックログイン（`POST /api/auth/dev-login`、無効時は `404` を返却）を有効化 |
| `ROVON_ALLOW_REGISTRATION` | `true` | ログイン画面からの新規アカウント作成を許可するかどうか |
| `ROVON_SESSION_TTL_HOURS` | `168` | 通常ログインセッションの有効期限（時間、`1`〜`720`） |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | 開発モードセッションの有効期限（時間、`1`〜`168`） |
| `ROVON_COOKIE_SECURE` | `auto` | セッション Cookie の `Secure` 属性制御（`auto` は HTTPS / `X-Forwarded-Proto` に追従） |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | `true` 時のみ新規ユーザーを共有 `Default` チームへ `viewer` で自動参加 |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | `Default` チームのオーナー未設定時に `owner` を付与するユーザー名 |

</details>

<details>
<summary>ディレクトリ構成（クリックして展開）</summary>

```text
Rovon/
├── README.md                 # 英語版ドキュメント
├── README.ja.md              # 日本語版ドキュメント
├── CONTRIBUTING.md           # 開発・コントリビュートガイド
├── LICENSE                   # Apache License 2.0
├── .env.example              # 環境変数テンプレート
├── compose.yaml              # Docker Compose 一発起動設定（PostgreSQL + Rovon）
├── Dockerfile                # マルチステージビルド（Frontend SPA + FastAPI Backend）
├── .dockerignore             # Docker ビルドコンテキスト除外設定
├── docs/                     # 設計・アーキテクチャ・API ドキュメント（英語 & docs/ja/ 日本語版）および画像
├── backend/                  # FastAPI バックエンド、PostgreSQL ORM、LeRobot v3.0+ I/O
├── frontend/                 # Vite + React 19 + React Router SPA（frontend/dist/ へ出力）
├── scripts/                  # フルスタック検証・デモデータ生成スクリプト
└── data/datasets/            # データセット格納ディレクトリ（Git 管理対象外）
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
