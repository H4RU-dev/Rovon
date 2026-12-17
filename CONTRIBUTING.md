# Contributing to Rovon

Thank you for your interest in contributing to **Rovon**! Issues and Pull Requests in both **English** and **Japanese** are welcome.

---

## Development Setup & Workflow

1. Create a feature or fix branch from `main` (e.g., `feat/my-feature` or `fix/issue-description`).
2. Follow [README.md](./README.md) (or [README.ja.md](./README.ja.md)) and [docs/setup-and-env.md](./docs/setup-and-env.md) to configure PostgreSQL (`DATABASE_URL`), Backend (`uv`), and Frontend (`npm`).
3. Implement your changes in accordance with the core engineering rules below and the detailed specifications in [`docs/`](./docs/README.md).
4. Run all Backend and Frontend checks before opening a Pull Request.

---

## Core Engineering Rules

1. **Reference-Separated LeRobot v3.0+ Design**: Do not add `lerobot` or `torch` dependencies. Read and write datasets directly via Parquet (`pyarrow` / `pandas`), MP4 (`av`), and JSON.
2. **PostgreSQL & Non-Destructive Two-Layer Curation**: Keep immutable source metadata (`episodes`) separate from user edits (`curated_episodes`, `edit_operations`). When adding columns or constraints to existing tables, always add idempotent migrations in `init_db()` (`database.py`) because `create_all()` only creates missing tables.
3. **Unidirectional Layer Dependencies**: Keep Backend routers thin (no heavy I/O inside DB sessions) and decouple Frontend high-frequency playback loops from React component state.
4. **UI Consistency & Storage Safety**: Use `@base-ui/react`-based `shadcn` components and `lucide-react`. List any new primitives added under `frontend/src/components/ui/` in both `README.md` and `README.ja.md`, and guard `window` / `localStorage` accesses for Vitest.
5. **Clean-Room Original Implementation**: Never copy, adapt, or port source code, UI layouts, CSS, or logic from similar external dataset viewer or annotation tools. Only use standard OSS dependencies (`backend/pyproject.toml`, `frontend/package.json`) or properly attributed UI primitives.
6. **Input Validation & Resource Hygiene**: Validate all external inputs, archive entries, and paths at the boundary (blocking Zip Slip / path traversal and unsafe symlinks), and always release temporary files, streams, and DB sessions in `try ... finally` blocks.

---

## Documentation Index (`docs/` & `docs/ja/`)

Keep both English (`docs/`) and Japanese (`docs/ja/`) documentation synchronized on every relevant change.

- [docs/README.md](./docs/README.md) ([日本語](./docs/ja/README.md)) — Documentation index & reading guide
- [docs/architecture.md](./docs/architecture.md) ([日本語](./docs/ja/architecture.md)) — System architecture, 4 core data flows, and module navigation index
- [docs/design/multi-user-collaboration.md](./docs/design/multi-user-collaboration.md) ([日本語](./docs/ja/design/multi-user-collaboration.md)) — Route A: Soft presence, in-memory SSE hub, optimistic locking, and 3-way auto-merge
- [docs/design/ui-design-system.md](./docs/design/ui-design-system.md) ([日本語](./docs/ja/design/ui-design-system.md)) — Precision engineering UI design system, 3-pane Studio, and global notification bar
- [docs/testing-and-verification.md](./docs/testing-and-verification.md) ([日本語](./docs/ja/testing-and-verification.md)) — 4-layer testing pyramid, verification commands, and CI workflows
- [docs/database-schema.md](./docs/database-schema.md) ([日本語](./docs/ja/database-schema.md)) — PostgreSQL tables, per-scope versions, and idempotent migration rules
- [docs/api-and-rbac.md](./docs/api-and-rbac.md) ([日本語](./docs/ja/api-and-rbac.md)) — Authentication, team RBAC, optimistic lock contract, and REST/SSE endpoints
- [docs/setup-and-env.md](./docs/setup-and-env.md) ([日本語](./docs/ja/setup-and-env.md)) — Setup, run modes, CLI, and environment variable reference

---

## Running Tests & Checks

```bash
# Backend Lint, Live PostgreSQL SAVEPOINT Integration Tests & Coverage (report-only)
cd backend && uv run ruff check src tests
cd backend && uv run python -m unittest discover -s tests
cd backend && uv run coverage run -m unittest discover -s tests && uv run coverage report

# Frontend Lint, Type Check, Vitest Unit Tests, Coverage (report-only) & Production Build
cd frontend && npm run lint && npx tsc --noEmit && npm run test && npm run build
cd frontend && npm run test:coverage

# Frontend Playwright Mock E2E (install Chromium once via `npx playwright install chromium`)
cd frontend && npm run test:e2e

# Full-Stack Integration E2E (Live PostgreSQL + single-process FastAPI)
bash scripts/run_fullstack_e2e.sh
```

---

## License & Contributor Agreement

By submitting a Pull Request or Contribution to **Rovon**, you agree that your contribution will be licensed under the [Apache License, Version 2.0](./LICENSE), and you grant **Rovon-AI** the right to use, reproduce, modify, sublicense, and distribute your contribution as part of Rovon (including commercial support and enterprise distributions).

---

## Pull Request Checklist

- [ ] Backend passes `uv run ruff check src tests` and `uv run python -m unittest discover -s tests`.
- [ ] Frontend passes `npm run lint`, `npx tsc --noEmit`, `npm run test`, `npm run build`, and `npm run test:e2e` (plus `bash scripts/run_fullstack_e2e.sh` for end-to-end changes).
- [ ] Relevant documentation in both `docs/` (EN) and `docs/ja/` (JA), as well as `README.md` / `README.ja.md`, is updated in sync when behavior, environment variables, or UI primitives change.
- [ ] Temporary files, local datasets (`data/datasets/`), and `.env` are not committed.
