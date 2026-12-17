# Rovon ドキュメント

[English](../README.md) | 日本語

**Rovon** の全体アーキテクチャ、データの処理フロー、設計意図、同時編集仕様、UI デザインシステム、DB スキーマ、API / RBAC、およびテスト戦略をまとめたドキュメント群です。コントリビューション手順や PR チェックリストは [CONTRIBUTING.md](../../CONTRIBUTING.md)、ユーザー向けクイックスタートは [README.ja.md](../../README.ja.md)（[English](../../README.md)）を参照してください。

> [!NOTE]
> 仕様・環境変数・UI プリミティブを変更した際は、英語版（`docs/`）と日本語版（`docs/ja/`）の双方を必ず同期更新してください。

---

## 目的別リーディングガイド

- **全体像とデータの流れを掴みたい**: まず [architecture.md](./architecture.md)（単一オリジン構成 ＋ 4 つのコアデータフロー：取り込み・スキャン／60fps 再生・キャッシュ／O(1) 編集・履歴／ZIP エクスポート）を参照してください。
- **複数人同時編集・SSE 同期を扱う**: [design/multi-user-collaboration.md](./design/multi-user-collaboration.md) を参照してください。
- **Studio UI やデザインを変更する**: [design/ui-design-system.md](./design/ui-design-system.md) を参照してください。
- **テスト追加や CI 検証手順を確認する**: [testing-and-verification.md](./testing-and-verification.md) を参照してください。

---

## ドキュメント一覧 (`docs/ja/`)

| ドキュメント | 内容 |
| :--- | :--- |
| [architecture.md](./architecture.md) | システム全体構成、参照分離 2 層設計、4 つのコアデータフロー（Mermaid 図）、コード索引 |
| [design/multi-user-collaboration.md](./design/multi-user-collaboration.md) | Route A：ソフトプレゼンス、インメモリ SSE Hub、Clean/Dirty 状態遷移、3-Way 自動マージと 409 ルール |
| [design/ui-design-system.md](./design/ui-design-system.md) | 精密エンジニアリングツールとしての視覚ルール、3 ペイン構成、静かなヘッダーと全幅通知バー、409 UI |
| [testing-and-verification.md](./testing-and-verification.md) | 4 層テストピラミッド（PostgreSQL SAVEPOINT、Vitest、Mock E2E、Full-Stack 2 ブラウザ E2E）と CI |
| [database-schema.md](./database-schema.md) | PostgreSQL 全 10 テーブル、項目別バージョンカラム、冪等なカラム検査付きマイグレーション規約 |
| [api-and-rbac.md](./api-and-rbac.md) | Cookie/CSRF 認証、`Team → Dataset` RBAC、楽観的ロックエラー規約、全エンドポイント一覧 |
| [setup-and-env.md](./setup-and-env.md) | PostgreSQL / `uv` / `npm` セットアップ、単一サーバー／HMR 起動モード、CLI、環境変数リファレンス |
