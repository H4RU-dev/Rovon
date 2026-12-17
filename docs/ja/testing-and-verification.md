# テスト戦略と開発者向け検証ガイド

[English](../testing-and-verification.md) | 日本語

**ステータス**: 実装済み

Rovon は DB 仕様に対する脆いモックテストを避けつつ UI の検証サイクルを高速に保つため、4 層のテストピラミッドで品質を担保しています。

---

## 1. テストピラミッドと設計意図

```mermaid
flowchart TB
  FS["Full-Stack E2E (scripts/run_fullstack_e2e.sh)<br/>実 PostgreSQL + 単一 FastAPI + ビルド済み SPA + 2 ブラウザ (3 本)"]
  MockE2E["Frontend モック E2E (frontend/e2e/)<br/>Playwright Chromium + mockRovonApi.ts (26 本)"]
  Unit["Frontend 単体テスト (frontend/src/**/__tests__/)<br/>Vitest 純粋ロジック・Store・バリデーション (21 ファイル / 101 本)"]
  Backend["Backend 結合・単体テスト (backend/tests/)<br/>実 PostgreSQL + 外側 Tx & SAVEPOINT ロールバック (99 本)"]

  FS --> MockE2E --> Unit
  FS --> Backend
```

### 各レイヤーの役割

1. **Backend 結合・単体テスト（`backend/tests/`, `unittest` ＋ 実 PostgreSQL SAVEPOINT）**:
   - **なぜ SQLite モックではなく実 PostgreSQL を使うのか？** `JSONB`、`TEXT COLLATE "C"` による辞書順 `sort_key`、`SELECT ... FOR UPDATE`、`pg_notify` / `LISTEN` SSE、`UUID` 型など PostgreSQL 固有の挙動を本番同等環境で検証するためです。
   - **高速・独立実行の仕組み**: 外側トランザクション内で実行し各リクエストの commit を `SAVEPOINT` ロールバックへ差し替えるため、テストごとにスキーマ再作成を行わずクリーンな状態を保てます。
   - **網羅対象**: 認証境界（`401` / `403` / `404` 存在列挙防止）、Zip Slip・シンボリックリンク検証、`expected_version` 必須（`422`）、3-Way 自動マージ（`task` vs `clips`）、`409` 競合理由（`deleted`, `structure_changed`, `field_conflict`, `history_conflict`）、SSE `permissions_changed`、`DatasetEventHub.has_actor` ABA 保護。
2. **Frontend 単体テスト（`frontend/src/**/__tests__/`, Vitest）**:
   - ブラウザ起動なしで純粋ロジックを網羅検証します（`computeEditDraftDirtyState`, `mergePartialRemoteEpisodeDrafts`, `buildConflictSummary`, `playbackStore`, `telemetryBlockParser`, `lruCache`, `virtualList`, `authValidation`, 日英 `i18n` キー整合性）。
3. **Frontend モック E2E（`frontend/e2e/`, Playwright ＋ `mockRovonApi.ts`）**:
   - `vite preview` と決定的 API モック上で、Studio 編集フロー、PiP フォーカス／ドロップゾーン、RBAC 権限ドロワー、テーマ・言語永続化、409 差分モーダル（`field_conflict` 上書き vs `deleted` 上書き不可）を検証します。
4. **Full-Stack E2E（`frontend/e2e-fullstack/`, `scripts/run_fullstack_e2e.sh`）**:
   - 実 PostgreSQL に接続した単一プロセス FastAPI（`frontend/dist/` 配信）を起動し、ダミー LeRobot v3.0 データセットを生成して検証します：
     - `01-auth-team-delete.spec.ts`: 認証、チーム所有権ブロッカー、アカウント物理削除。
     - `02-dataset-curation.spec.ts`: 実データ取込、リロード後の DB 永続化、Undo。
     - `03-concurrent-collaboration.spec.ts`: 2 つの独立した Playwright `BrowserContext` による同時編集（実 SSE クリーン自動追従、部分「最新を反映」での入力保持、3-Way 自動マージ、検索時の SSE/プレゼンス維持、同一項目 409 解決）。

---

## 2. ローカル検証コマンド

### Backend

```bash
cd backend
uv run ruff check src tests
uv run python -m unittest discover -s tests -v

# レポート専用カバレッジ計測
uv run coverage run -m unittest discover -s tests && uv run coverage report
```

### Frontend（Lint・型チェック・単体・ビルド・モック E2E）

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run test
npm run build

# レポート専用カバレッジ計測
npm run test:coverage

# Playwright モック E2E（初回のみ `npx playwright install chromium` が必要）
npm run test:e2e -- --reporter=list
```

### Full-Stack E2E（実 PostgreSQL ＋ FastAPI ＋ ビルド済み SPA）

```bash
# PostgreSQL 起動および DATABASE_URL（またはリポジトリ直下 .env）設定が必要
bash scripts/run_fullstack_e2e.sh
```

---

## 3. GitHub Actions CI (`.github/workflows/`)

- **`ci.yml`** は `main` への push およびすべての Pull Request で 4 ジョブを並列実行します：
  1. `backend-tests`: PostgreSQL 16 サービス ＋ `ruff check` ＋ `coverage run -m unittest discover -s tests -v`。
  2. `frontend-checks`: `npm run lint` ＋ `npx tsc --noEmit` ＋ `npm run test:coverage` ＋ `npm run build`。
  3. `frontend-e2e`: Playwright Chromium ＋ `npm run build` ＋ `npm run test:e2e`。
  4. `fullstack-e2e`: PostgreSQL 16 サービス ＋ `bash scripts/run_fullstack_e2e.sh`。
- **`security.yml`** は `pip-audit` と `npm audit` による脆弱性検査を実行します。
