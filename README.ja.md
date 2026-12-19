<p align="center">
  <img src="./docs/images/rovon-logo.png" alt="Rovon" width="560" />
</p>

# Rovon

[English](./README.md) | 日本語

**Rovon** は、**Rovon-AI**（`Rovon-AI/rovon`）が開発する異種ロボット・フィジカル AI 向けデータセット統合閲覧・キュレーションプラットフォームです。
ローカルの **LeRobot v3.0+** データセットの高速インデックス化、マルチカメラ動画の 60fps 同期再生、時系列波形グラフ表示、および非破壊でのデータセット編集・エクスポートを提供します。

---

## 主な機能

- **LeRobot v3.0+ 参照分離ローダー**: `lerobot` 本体や `torch` に依存せず、標準の Parquet / MP4 / JSON ファイル仕様のみでメタデータ・時系列データ・結合済みカメラ動画を直接読み取ります。
- **PostgreSQL による 2 層非破壊キュレーション**: 原盤データと編集結果（Trim / Split / Merge / 論理削除）を分離して管理します。データセットの再スキャンを実行しても、既存の編集状態や履歴は失われません。
- **ゼロレイテンシ切り替え & 60fps 同期再生**:
  - 単一ブートストラップリクエスト・PostgreSQL 側の SQL 集計・200 件単位のページング取得・近傍先読み・サイドバー仮想スクロール（$O(1)$ DOM）により、1,000〜10 万エピソード規模でも初期表示と矢印キー長押し操作を軽快に保ちます。
  - 100 エピソード単位の遅延生成・ディスクキャッシュ付き WebP スプライトシート（`10×10`）と `TLB1` バイナリテレメトリブロック、高速キーフレームフォールバック、React 再描画なしの直接 `<canvas>` / `uPlot` 更新（`SpritePreviewStore`, `TelemetryBlockStore`）、および即時 Task メタデータ追従（`InspectorPane`）を組み合わせ、長押し高速移動中のプレビュー・波形・タスク表示と `preload="metadata"` 動画再生を滑らかに両立します。
- **認証画面 & 開発用モード**: PostgreSQL セッション管理（`HttpOnly` Cookie、`scrypt` パスワードハッシュ、半角英数字 5〜20 文字・記号不可ポリシー、**設定 → アカウント** からの 2 段階確認・パスワード再入力付きアカウント完全物理削除、`ROVON_DEV_AUTH_MODE=true` 時のみ有効になるローカル開発専用モード）を搭載しています。
- **チームワークスペース & 柔軟な権限管理（RBAC + 個別権限）**: すべてのデータセットがチームに所属する統一 `Team → Dataset` モデルを採用。登録時の `Personal` チーム自動作成、共有 `Default` チームへの自動移行、ユーザー名指定でのメンバー追加、4 段階ロール（`owner` / `admin` / `editor` / `viewer`）＋ `custom` ロールとメンバー単位の個別権限オーバーライド（`can_edit`, `can_import`, `can_export`, `can_delete_dataset`, `can_move_dataset`, `can_manage_members`）、データセットのチーム間移動、シンボリックリンク先を消さない安全削除、および REST・動画・スプライト・`TLB1`・SSE・エクスポート全 API の認可保護を備えています。
- **リアルタイム共同プレゼンス & 楽観的競合制御（3-Way 自動マージ）**: エピソード一覧・データセット一覧・スタジオヘッダーの参加者ポップオーバー（クリックで該当エピソードへジャンプ、リース TTL `45秒` / ハートビート `15秒`）でアクティブメンバーをリアルタイム表示。未編集の閲覧・再生時は SSE 経由で即座に最新状態へ追従しつつ、編集中は入力中ドラフトと基準バージョンを保護して「最新を反映」で未編集項目のみを同期します。サーバー側では独立した `task` と `clips` の同時編集のみ安全に 3-Way 自動マージし、削除や構造変更（Split/Merge/Unmerge）や同一項目の競合時には理由付きの 409 差分モーダル（最新採用 / 自分の変更で上書き / 競合履歴スキップ）と `Updated by` 表示を提供します。
- **マルチページワークスペース ＆ レスポンシブ 3 ペイン解析スタジオ**（PC 3 ペイン表示 ＆ モバイル／タブレット向けドロワー対応）:
  - **ワークスペース ＆ 設定画面**: `Home`（最近開いたデータセット・オンボーディング）、`Datasets`（検索・ソート対応カタログ）、`Teams`（メンバー管理・RBAC 詳細権限・データセット移動）、および `Settings`（公開プロフィール＆アバター、ユーザー名・パスワード変更、Light/Dark/System テーマ切替・日英言語切替・再生既定値・チームスコープのストレージとキャッシュ管理・アカウント削除）を備えたマルチページ構成。
  - **ヘッダー（Curation Studio）**: データセット一覧／チームへのパンくずリンク、閲覧専用バッジ、Undo / Redo（最大 30 世代）、再スキャン、キーボードショートカット一覧、再生・テーマ設定（自動再生・削除済み表示）、アカウント・ログアウトメニュー。
  - **左ペイン（エピソード一覧 ＆ インポート）**: LeRobot v3.0+ ZIP アーカイブのアップロード取り込み（セキュリティ検証・自動インデックス化対応）、編集済み ZIP エクスポート、即時検索、複数エピソードの選択統合（Merge）。
  - **中央ペイン（カメラビュー ＆ タイムライン）**: カメラ台数に応じた動的グリッド表示、再生位置に連動した全次元のリアルタイム数値表示（`All` / `Graph` 切替対応）と複数軸のチェックボックス選択による同時プロットに対応した折りたたみ式時系列波形グラフ（`observation.state` / `action` 重畳、クリック／ドラッグシーク対応）、タイムライン上のワンクリック編集アイコン（前方カット・後方カット・分割・リセット）、倍速切替（`0.5x / 1x / 1.5x / 2x`）・コマ送り。
  - **右ペイン（インスペクタ、初期状態は閉じ・ヘッダーから開閉）**: `Overview`（タスク確認・論理削除/復元・カメラおよび次元情報・折りたたみ式 Parquet スキーマ）と `Edit`（数値指定 Trim・タスク指示文編集・分割・結合クリップの並び替え/切り離し）。
- **フレーム厳密な LeRobot v3.0+ ZIP エクスポート**:
  - 有効な編集結果のみを対象に、Parquet 行と MP4 フレームをフレームずれなく連結再構築し、`episode_index`・`frame_index`・`timestamp`・`meta/tasks.parquet` を再採番したクリーンなデータセット ZIP を出力します。
  - キーフレーム seek と提示タイムスタンプ基準のフレーム選択、カメラ単位の並列再エンコードにより、出力フレーム数に比例した時間でエクスポートします。

---

## ディレクトリ構成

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
├── backend/                  # FastAPI バックエンド（API + 静的 SPA 配信）・PostgreSQL ORM・LeRobot I/O
├── frontend/                 # Vite + React 19 + React Router SPA フロントエンド UI（frontend/dist/ へ出力）
├── scripts/                  # スクリプト
└── data/datasets/            # データセット格納ディレクトリ（Git 管理対象外）
```

---

## クイックスタート（Docker）

PostgreSQL の手動構築なしで、1 コマンドでデータベース（PostgreSQL 16）・バックエンド・ビルド済みフロントエンドを起動できます（**所要時間の目安: 初回ビルド込みで約 3〜5 分**、2 回目以降は数秒）。

> **前提**: [Docker](https://docs.docker.com/get-docker/)（Docker Compose v2 対応）がインストールされていること。

```bash
git clone https://github.com/Rovon-AI/rovon.git
cd rovon
docker compose up -d
```

1. ブラウザで **`http://localhost:8000`** を開くと、ログイン / アカウント登録画面が表示されます（初回起動時に DB テーブル作成とマイグレーションが自動実行されます）。
2. 停止するときは `docker compose down` を実行します（DB データは名前付きボリューム `rovon_pgdata` に保持されるため消えません）。
3. DB データも含めて完全に初期化したい場合のみ `docker compose down -v` を実行してください。

> **⚠️ 本番環境・共有環境での注意**:
> `compose.yaml` の開発用デフォルトパスワード（`POSTGRES_PASSWORD=rovon_dev_password`）はローカル試用専用です。**本番では必ず変更**してください（`.env.example` を `.env` にコピーし、`POSTGRES_PASSWORD` に強力なパスワードを設定してから `docker compose up -d` を実行してください）。

> **ポート競合が発生した場合**:
> `Bind for 0.0.0.0:8000 failed: port is already allocated` などのエラーが出た場合は、`.env` または環境変数で `ROVON_PORT` を別のポートに変更して再実行してください：
> ```bash
> ROVON_PORT=8080 docker compose up -d
> # または .env に ROVON_PORT=8080 を追記して docker compose up -d
> ```
> 変更後は `http://localhost:8080` でアクセスできます。

### データセット保存先・キャッシュ先の変更（別ディスク / 外付けストレージ）

デフォルトでは `./data/datasets` と `./data/.rovon_cache` がコンテナ内にバインドマウントされます。大容量のデータセットを外付け HDD/SSD に置き、キャッシュだけを高速なローカル SSD に分離したい場合は、`.env` に以下を設定してください：

```dotenv
ROVON_DATASETS_HOST_DIR=/mnt/external-ssd/rovon/datasets
ROVON_CACHE_HOST_DIR=./data/.rovon_cache
```

- **事前にディレクトリを作成する**: 指定したパスがホスト上に存在しない場合、Docker が `root` 所有で自動作成してしまうことがあります。`docker compose up -d` の前に `mkdir -p` で作成してください。
- **シンボリックリンクの注意**: ホスト側のマウント外のパスを指すシンボリックリンクはコンテナ内から辿れないため、対象ディレクトリを直接 `ROVON_DATASETS_HOST_DIR` に指定してください。

### 非 root 実行（Linux での UID / GID 合わせ）

`app` コンテナはセキュリティとホスト側ファイルの権限保護のため、非 root ユーザー（デフォルト `UID=1000` / `GID=1000`）で実行されます。Linux 環境でご自身のユーザーの UID / GID が `1000` 以外の場合は、`.env` に以下を設定して所有者を一致させてください：

```bash
id -u  # UID を確認
id -g  # GID を確認
```

```dotenv
ROVON_UID=1001
ROVON_GID=1001
```

設定後は `docker compose up -d` で反映されます（既存ディレクトリに root 所有のファイルがある場合は `sudo chown -R $(id -u):$(id -g) ./data/datasets ./data/.rovon_cache` 等で所有者を変更してください）。

---

## 複数人での同時編集（LAN / `localhost` 以外からの接続）

Rovon はデフォルトで `0.0.0.0:8000` で待ち受け、Web UI と API を単一ポートから配信するため、同一ネットワーク内の別 PC からホストの IP アドレスを指定するだけで複数人同時編集ができます。

### 1. ホスト（サーバー）側を起動する

1. `.env.example` を `.env` にコピーし、共有環境向けに `POSTGRES_PASSWORD` を強力なパスワードへ変更します（`ROVON_DEV_AUTH_MODE=false` のままにします）。
2. ホストマシンで Rovon を起動します：
   ```bash
   docker compose up -d
   ```
   ※ 手動セットアップ時もデフォルトで `0.0.0.0:8000` で待ち受けます。
3. ホストのファイアウォール等で TCP ポート **`8000`**（`ROVON_PORT` 変更時はそのポート）の受信を許可します（例: Ubuntu `ufw` の場合は `sudo ufw allow 8000/tcp`）。

### 2. ホストの IP アドレスを確認する

ホストマシンで以下を実行し、LAN 側の IP アドレスを確認します：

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

## 環境変数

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
| `ROVON_DEV_AUTH_MODE` | `false` | ローカル開発専用のワンクリックログイン（`POST /api/auth/dev-login`、無効時は `404` を返却）を有効化（共有・本番環境では `false` 推奨） |
| `ROVON_ALLOW_REGISTRATION` | `true` | ログイン画面からの新規アカウント作成を許可するかどうか |
| `ROVON_SESSION_TTL_HOURS` | `168` | 通常ログインセッションの有効期限（時間、`1`〜`720`） |
| `ROVON_DEV_SESSION_TTL_HOURS` | `24` | 開発モードセッションの有効期限（時間、`1`〜`168`） |
| `ROVON_COOKIE_SECURE` | `auto` | セッション Cookie の `Secure` 属性制御（`auto` は HTTPS / `X-Forwarded-Proto: https` で `true`、HTTP では `false`） |
| `ROVON_DEFAULT_TEAM_AUTO_JOIN` | `false` | `true` の場合のみ、新規ユーザーを共有 `Default` チームへ `viewer` ロールで自動参加させる |
| `ROVON_INITIAL_OWNER_USERNAME` | `""` | 共有 `Default` チームのオーナー未設定時に `owner` を付与するユーザー名（大文字・小文字無視）を明示指定 |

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
- **Node.js** 22 以上（22.12 以降推奨） & **npm**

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

- **運用中のデータセット更新**: `./data/datasets/<team_id>/<dataset_id>` 配下の変更はサーバー再起動不要で、ヘッダー右上の **Rescan**（または `POST /api/scan?team_id=...`）で反映されます。
- **自動マイグレーションと Default チーム**: 起動時にテーブル作成・移行が自動実行されます。`Default` チームのオーナーは `ROVON_INITIAL_OWNER_USERNAME` または `uv run --project backend python -m rovon_server.team_cli set-default-owner <username>` で指定できます。
- **Hugging Face データセットの取得（Git LFS）**: `git clone` した場合は `git lfs pull` を実行するか `hf download` を使用してください。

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
