# Rovon Documentation

English | [日本語](./ja/README.md)

Documentation for **Rovon**—covering end-to-end data flows, design rationale, collaboration semantics, UI rules, database schema, API/RBAC, and testing. For contribution checklists, see [CONTRIBUTING.md](../CONTRIBUTING.md); for quick-start instructions, see [README.md](../README.md) ([日本語](../README.ja.md)).

> [!NOTE]
> Keep both English (`docs/`) and Japanese (`docs/ja/`) documentation synchronized whenever specifications change.

---

## Quick Reading Guide

- **Want to understand how data moves through Rovon?** Start with [architecture.md](./architecture.md) (Single-origin topology + the 4 core data flows: Import/Scan, 60fps Playback/Caching, O(1) Curation/Undo, and ZIP Export).
- **Working on multi-user editing or SSE sync?** Read [design/multi-user-collaboration.md](./design/multi-user-collaboration.md).
- **Building Studio UI components or modifying styles?** Check [design/ui-design-system.md](./design/ui-design-system.md).
- **Adding tests or running CI checks?** See [testing-and-verification.md](./testing-and-verification.md).

---

## Document Index (`docs/`)

| Document | Scope |
| :--- | :--- |
| [architecture.md](./architecture.md) | System topology, reference-separated 2-layer design, 4 core data flows (Mermaid), and module index |
| [design/multi-user-collaboration.md](./design/multi-user-collaboration.md) | Route A: Soft presence, in-memory SSE hub, Clean vs. Dirty state machine, 3-way auto-merge & 409 rules |
| [design/ui-design-system.md](./design/ui-design-system.md) | Precision engineering visual language, 3-pane Studio layout, quiet header vs. global banner, 409 dialog rules |
| [testing-and-verification.md](./testing-and-verification.md) | 4-layer testing pyramid (PostgreSQL SAVEPOINT, Vitest, Mock E2E, Full-Stack 2-browser E2E) & CI |
| [database-schema.md](./database-schema.md) | 10 PostgreSQL tables, per-scope version columns, idempotent column-inspected migrations |
| [api-and-rbac.md](./api-and-rbac.md) | Cookie/CSRF auth, `Team → Dataset` RBAC, optimistic concurrency error contract, full endpoint map |
| [setup-and-env.md](./setup-and-env.md) | PostgreSQL / `uv` / `npm` setup, single-server vs. HMR modes, CLI, environment variables |
