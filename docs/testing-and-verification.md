# Testing Strategy & Developer Verification Guide

English | [日本語](./ja/testing-and-verification.md)

**Status**: Implemented

Rovon verifies correctness across four complementary layers—avoiding brittle mock-heavy unit tests for database behavior while keeping UI feedback loops fast.

---

## 1. Testing Pyramid & Design Rationale

```mermaid
flowchart TB
  FS["Full-Stack E2E (scripts/run_fullstack_e2e.sh)<br/>Live PostgreSQL + Single FastAPI + Built SPA + 2 Browsers (3 specs)"]
  MockE2E["Frontend Mock E2E (frontend/e2e/)<br/>Playwright Chromium + mockRovonApi.ts (26 specs)"]
  Unit["Frontend Unit Tests (frontend/src/**/__tests__/)<br/>Vitest Pure Logic, Stores & Validation (21 files / 101 tests)"]
  Backend["Backend Integration & Unit (backend/tests/)<br/>Live PostgreSQL + Outer Tx & SAVEPOINT Rollback (99 tests)"]

  FS --> MockE2E --> Unit
  FS --> Backend
```

### Why Each Layer Exists

1. **Backend Integration Tests (`backend/tests/`, `unittest` + Live PostgreSQL SAVEPOINT)**:
   - **Why real PostgreSQL instead of SQLite mocks?** Rovon relies on PostgreSQL-specific behavior: `JSONB` payloads, `TEXT COLLATE "C"` lexicographic `sort_key` ordering, `SELECT ... FOR UPDATE`, `pg_notify` / `LISTEN` SSE events, and `UUID` columns.
   - **How tests stay isolated and fast**: Each test wraps the session in an outer transaction and intercepts commits with `SAVEPOINT` rollbacks, leaving the database clean without recreating schemas between tests.
   - **Coverage focus**: Auth boundaries (`401` / `403` / `404` non-enumeration), Zip Slip / symlink security guards, required `expected_version` (`422`), 3-way auto-merge (`task` vs. `clips`), `409` conflict reasons (`deleted`, `structure_changed`, `field_conflict`, `history_conflict`), SSE `permissions_changed`, and `DatasetEventHub.has_actor` ABA protection.
2. **Frontend Unit Tests (`frontend/src/**/__tests__/`, Vitest)**:
   - Runs in Node without browser overhead to exhaustively test pure logic: `computeEditDraftDirtyState`, `mergePartialRemoteEpisodeDrafts`, `buildConflictSummary`, `playbackStore`, `telemetryBlockParser`, `lruCache`, `virtualList`, `authValidation`, and EN/JA `i18n` key parity.
3. **Frontend Mock E2E (`frontend/e2e/`, Playwright + `mockRovonApi.ts`)**:
   - Exercises Chromium interactions against `vite preview` and deterministic route mocks: Studio editing workflows, PiP focus/drop zones, RBAC permission drawers, theme/language persistence, and 409 diff modal variants (`field_conflict` Overwrite vs. `deleted` non-overwrite).
4. **Full-Stack E2E (`frontend/e2e-fullstack/`, `scripts/run_fullstack_e2e.sh`)**:
   - Boots a real single-process FastAPI server backed by live PostgreSQL and `frontend/dist/`, generates a real dummy LeRobot v3.0 dataset, and verifies:
     - `01-auth-team-delete.spec.ts`: Auth, team ownership blocker, and physical account deletion.
     - `02-dataset-curation.spec.ts`: Real LeRobot import, task persistence across reload, and Undo.
     - `03-concurrent-collaboration.spec.ts`: Two independent Playwright `BrowserContext` sessions collaborating live over real SSE + PostgreSQL (clean auto-follow, dirty-draft preservation on partial `Apply latest`, 3-way merge, search-filter SSE stability, and same-field 409 modal resolution).

---

## 2. Local Verification Commands

### Backend

```bash
cd backend
uv run ruff check src tests
uv run python -m unittest discover -s tests -v

# Report-only coverage check
uv run coverage run -m unittest discover -s tests && uv run coverage report
```

### Frontend (Lint, Typecheck, Unit Tests, Build, Mock E2E)

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run test
npm run build

# Report-only coverage check
npm run test:coverage

# Playwright Mock E2E (install Chromium once via `npx playwright install chromium`)
npm run test:e2e -- --reporter=list
```

### Full-Stack E2E (PostgreSQL + FastAPI + Built SPA)

```bash
# Requires PostgreSQL running and DATABASE_URL configured (or .env at repo root)
bash scripts/run_fullstack_e2e.sh
```

---

## 3. GitHub Actions CI (`.github/workflows/`)

- **`ci.yml`** runs 4 parallel jobs on every push to `main` and every Pull Request:
  1. `backend-tests`: PostgreSQL 16 service + `ruff check` + `coverage run -m unittest discover -s tests -v`.
  2. `frontend-checks`: `npm run lint` + `npx tsc --noEmit` + `npm run test:coverage` + `npm run build`.
  3. `frontend-e2e`: Playwright Chromium + `npm run build` + `npm run test:e2e`.
  4. `fullstack-e2e`: PostgreSQL 16 service + `bash scripts/run_fullstack_e2e.sh`.
- **`security.yml`** runs dependency vulnerability checks (`pip-audit` and `npm audit`).
