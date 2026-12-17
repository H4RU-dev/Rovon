# UI 設計とデザインシステム

[English](../../design/ui-design-system.md) | 日本語

**ステータス**: 実装済み

Rovon はロボティクス・フィジカル AI 開発者向けの **精密エンジニアリングツール** として、マーケティングサイト風の装飾を排し、余白の緊張感・高い情報密度・操作の即応性を重視したオリジナル UI を採用しています。

---

## 1. 視覚ルールと基本原則

- **Surface 階層と色彩設計**:
  - ライトモード（`bg-white` / `bg-neutral-50` / `bg-neutral-100`、主文字 `text-neutral-950`）と `.dark` クラスベースのダークモード（`bg-neutral-950` / `bg-neutral-900`）の双方で明確なコントラストを維持し、枠の中に枠を入れる角丸カードの入れ子ではなく `1px` ボーダー（`border-neutral-200` / `border-neutral-800`）で空間を仕切ります。
  - ブランドアクセントは `#0a4c95` / `blue-600` ＋ 濃色アクション（`neutral-900`）に絞り、amber / rose / emerald は警告・破壊的操作やエラー・自動マージ確認に限定します。
- **禁止事項**:
  - `bg-gradient-*`、ネオン風シャドウ、装飾目的の `backdrop-blur` は使用しません。
  - 静的カード／パネルに `shadow-md` / `shadow-lg` を使いません（ポップオーバー・モーダル・ダイアログ等の浮遊要素のみ許可）。
  - 角丸はコンテナが `rounded-md`（6px）まで、ボタン・入力欄・バッジは `rounded`（4px）に統一します。
  - 見出し・ボタン・空状態・通知文に絵文字を一切入れません。
  - `hover:scale-*` や `hover:-translate-y-*` の浮遊アニメーションは禁止し、`100ms〜150ms` の背景色・ボーダー色変化のみにします。
- **タイポグラフィと桁揃え**:
  - フレーム番号・タイムスタンプ・FPS・解像度・ファイルサイズ・UUID・ファイルパスには必ず `font-mono tabular-nums` を適用し、60fps 再生中や一覧表示で横幅がブレないようにします。
- **UI プリミティブと多言語対応**:
  - `@base-ui/react` ベースの `shadcn`（`frontend/src/components/ui/`）と `lucide-react`（`14px〜16px`、`strokeWidth={1.75}`）で統一し、全画面を日英 `i18n`（`frontend/src/lib/i18n.ts`, `locales/{en,ja}.ts`）に対応させています。

---

## 2. 3 ペイン Studio レイアウトと映像領域最大化

**なぜこのレイアウトなのか？** カメラ映像と多軸時系列波形の視認性を最大化するため、周辺ペインは必要な時だけ表示する構成にしています。

```text
+-------------------------------------------------------------------------+
| HeaderBar (パンくず, Undo/Redo, 再スキャン, 設定, 参加者ポップオーバー) |
+-------------------------------------------------------------------------+
| StudioNotificationBanner (条件付き全幅バー: エラー / 更新通知 / 自動マージ)|
+---------------+-----------------------------------------+---------------+
| EpisodeSidebar| 中央ステージ                            | InspectorPane |
| (284px,       |  - CameraGrid (マルチカメラ / PiP)      | (320px,       |
|  仮想スクロール|  - TelemetryGraph (uPlot + 軸選択)      |  初期は閉じ)  |
|  検索・結合)  |  - TimelineControls (スクラブ, I/O/S)   |               |
+---------------+-----------------------------------------+---------------+
```

- **デフォルト閉の Inspector（`InspectorPane.tsx`）**: PC 画面では右 Inspector（`Overview` / `Edit` タブ）を初期状態で閉じ、カメラ映像とタイムライン領域を最大限確保します。
- **タブ状態保持**: `<TabsContent value="edit" keepMounted>` により `Overview` タブへ切り替えても `EditTab` がアンマウントされず、入力中の `taskDraft` / `inFrame` / `outFrame` が失われません。
- **モバイル／タブレットドロワー**: `lg` 未満では `EpisodeSidebar` と `InspectorPane` がスライドオーバーで開き、背景ステージに `inert` を設定してフォーカスを閉じ込めます。

---

## 3. 平時の静かなヘッダーとグローバル通知バー

**なぜ `HeaderBar` と `StudioNotificationBanner` を分離したのか？** ヘッダー内にエラー文言を詰め込むと狭い画面で文字切れが起き、逆に「最新を反映」を `EditTab` 内だけに置くと `Overview` タブ表示中や Inspector を閉じている間に気付けなくなるためです。

- **平時の静かな `HeaderBar.tsx`**: パンくず・Undo/Redo・再スキャン・設定・参加者ポップオーバー（`CollaboratorsPopover.tsx`）のみをコンパクトに並べ、SSE 接続が切れたときだけ `再接続中...` バッジを表示します。
- **条件付き全幅 `StudioNotificationBanner.tsx`**: 異常時や協調通知時のみ `HeaderBar` 直下にスリムな全幅バーを表示します。
  1. **エラー通知（rose）**: API やバリデーションエラーを閉じるボタン付きで表示。
  2. **編集中リモート更新通知（blue）**: `「入力中に他メンバーがこのエピソードを更新しました。」` ＋ **`最新を反映`** ボタン（編集中の項目を維持したまま部分同期）。
  3. **3-Way 自動マージ通知（emerald）**: `「他メンバーの変更と重複しない箇所を自動マージしました。」`（`4.5秒` で自動消去）。

### 409 競合ダイアログのボタン優先度（`ConflictResolutionDialog.tsx`）

- **項目競合（`reason: "field_conflict"`）**: `あなたの変更` vs `サーバーの最新状態`（`updated_by_user` 付き）を比較し、**自分の変更で上書き** をプライマリ、**最新状態を採用** をセカンダリにします。
- **削除・構造変更競合（`reason: "deleted"` / `"structure_changed"` / 未存在）**: 他メンバーによる削除・復元や分割・結合のため安全に保存できない旨を明示し、**自分の変更で上書き** を非表示にして **最新状態を採用** をプライマリにします。
- **履歴競合（`undo` / `redo`）**: **競合した履歴をスキップ** と **最新状態を採用** を提示します。

---

## 4. コード探索用索引

| 領域 | ファイル | 責務 |
| :--- | :--- | :--- |
| **Studio 外枠・通知** | `CurationStudio.tsx`, `HeaderBar.tsx`, `studio/StudioNotificationBanner.tsx`, `studio/HeaderPopovers.tsx` | 3 ペイン統合、静かなヘッダー、SSE 再接続表示、全幅通知バー |
| **一覧・メディア表示** | `EpisodeSidebar.tsx`, `studio/EpisodeRow.tsx`, `CameraGrid.tsx`, `TelemetryGraph.tsx`, `TimelineControls.tsx` | 仮想スクロール一覧、マルチカメラ/PiP、`uPlot` 波形、再生・編集コントロール |
| **インスペクタ・モーダル** | `InspectorPane.tsx`, `inspector/OverviewTab.tsx`, `inspector/EditTab.tsx`, `inspector/CollaborationBanners.tsx`, `ConflictResolutionDialog.tsx`, `CollaboratorsPopover.tsx` | メタデータ・スキーマ表示、`keepMounted` 編集ドラフト、ソフトプレゼンス、409 ダイアログ |
| **テーマ・i18n** | `ThemeSynchronizer.tsx`, `lib/theme.ts`, `lib/i18n.ts`, `lib/locales/{en,ja,types}.ts` | Light/Dark/System テーマ同期および日英翻訳辞書 |
