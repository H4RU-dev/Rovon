# UI Design System & Curation Studio Architecture

English | [日本語](../ja/design/ui-design-system.md)

**Status**: Implemented

Rovon is designed as a **precision engineering tool** for robotics and physical AI developers—prioritizing high information density, calm contrast, and immediate responsiveness over marketing-style decoration.

---

## 1. Visual Language & Core Rules

- **Surface & Color Hierarchy**:
  - Light mode (`bg-white` / `bg-neutral-50` / `bg-neutral-100`, primary text `text-neutral-950`) and `.dark` class-based dark mode (`bg-neutral-950` / `bg-neutral-900`), separated by crisp `1px` borders (`border-neutral-200` / `border-neutral-800`) instead of nested rounded cards.
  - Primary brand accent is `#0a4c95` / `blue-600`, paired with dark neutral primary actions (`neutral-900`). Amber, rose, and emerald are reserved for warnings, destructive actions/errors, and merge confirmations.
- **Strict Exclusions**:
  - No gradients (`bg-gradient-*`), neon glow shadows, or decorative `backdrop-blur`.
  - No `shadow-md` / `shadow-lg` on static cards or panels (floating popovers, modals, and dialogs only).
  - Border radius capped at `rounded-md` (`6px`) for containers and `rounded` (`4px`) for buttons, inputs, and badges.
  - Zero emojis in headings, buttons, empty states, or notifications.
  - No floating hover animations (`hover:scale-*`, `hover:-translate-y-*`); state transitions use subtle `100ms–150ms` color/border shifts only.
- **Typography & Tabular Numbers**:
  - Every frame index, timestamp, FPS, resolution, file size, UUID, and path uses `font-mono tabular-nums` so numbers never jitter horizontally during 60fps playback or table scrolling.
- **UI Primitives & Multi-Language Support**:
  - Built exclusively with `@base-ui/react`-backed `shadcn` primitives (`frontend/src/components/ui/`), `lucide-react` (`14px–16px`, `strokeWidth={1.75}`), and full EN/JA i18n (`frontend/src/lib/i18n.ts`, `locales/{en,ja}.ts`).

---

## 2. 3-Pane Studio Layout & Space Maximization

**Why this layout?** Camera streams and multi-axis telemetry waveforms require maximum viewport area.

```text
+-------------------------------------------------------------------------+
| HeaderBar (Breadcrumbs, Undo/Redo, Rescan, Settings, Collaborators)     |
+-------------------------------------------------------------------------+
| StudioNotificationBanner (Conditional: Errors / Remote Update / Merged) |
+---------------+-----------------------------------------+---------------+
| EpisodeSidebar| Center Stage                            | InspectorPane |
| (284px,       |  - CameraGrid (Multi-Cam / Focus PiP)  | (320px,       |
|  Virtualized  |  - TelemetryGraph (uPlot + Axis Picker) |  Closed by    |
|  Search &     |  - TimelineControls (Scrub, I/O/S, 2x)  |  default)     |
|  Bulk Merge)  |                                         |               |
+---------------+-----------------------------------------+---------------+
```

- **Default-Closed Inspector (`InspectorPane.tsx`)**: On desktop, the right Inspector (`Overview` and `Edit` tabs) starts closed to maximize camera and waveform area and toggles cleanly from `HeaderBar`.
- **Tab State Retention**: `<TabsContent value="edit" keepMounted>` keeps `EditTab` mounted while inspecting `Overview`, preserving dirty `taskDraft` / `inFrame` / `outFrame` state.
- **Mobile & Tablet Drawers**: Below `lg`, `EpisodeSidebar` and `InspectorPane` open as slide-over drawers while setting `inert` on the main stage (`CurationStudio.tsx`) to trap focus cleanly.

---

## 3. Quiet Header vs. Global Notification Bar

**Why separate `HeaderBar` and `StudioNotificationBanner`?** Packing inline error pills inside `HeaderBar` caused text truncation and hid notifications on narrow screens, while putting "Apply latest" only inside `EditTab` hid remote update alerts when the user was on `Overview` or had the Inspector collapsed.

- **Quiet `HeaderBar.tsx`**: Always stays compact and calm—showing workspace/episode breadcrumbs, Undo/Redo, Rescan, Settings, Collaborators popover (`CollaboratorsPopover.tsx`), and an amber `Reconnecting...` pill **only** when the SSE stream drops.
- **Full-Width `StudioNotificationBanner.tsx`**: Rendered directly below `HeaderBar` **only** when one of three states is active:
  1. **Error alert (`rose`)**: API or validation errors with a dismiss button.
  2. **Remote update during dirty editing (`blue`)**: `"Updated by another member while you have unsaved edits."` + **`Apply latest`** button (triggers partial merge keeping edited fields intact).
  3. **3-way auto-merge confirmation (`emerald`)**: `"Concurrent non-overlapping change was auto-merged."` (auto-dismisses after `4.5s`).

### 409 Conflict Dialog Action Hierarchy (`ConflictResolutionDialog.tsx`)

- **Field conflict (`reason: "field_conflict"`)**: Shows `Your change` vs. `Server latest` (with `updated_by_user`); **Overwrite with mine** is primary and **Adopt latest** is secondary.
- **Deleted or structural conflict (`reason: "deleted"` / `"structure_changed"` / missing)**: Explicitly states that the episode was deleted/restored or split/merged/reordered, hides **Overwrite with mine** to prevent unsafe corruption, and makes **Adopt latest** primary.
- **History conflict (`undo` / `redo`)**: Makes **Skip conflicting step** primary alongside **Adopt latest**.

---

## 4. Code Navigation Index

| Area | Files | Responsibility |
| :--- | :--- | :--- |
| **Studio Shell & Chrome** | `CurationStudio.tsx`, `HeaderBar.tsx`, `studio/StudioNotificationBanner.tsx`, `studio/HeaderPopovers.tsx` | 3-pane orchestration, quiet header, SSE pill, full-width conditional banner |
| **Navigation & Media Panes** | `EpisodeSidebar.tsx`, `studio/EpisodeRow.tsx`, `CameraGrid.tsx`, `TelemetryGraph.tsx`, `TimelineControls.tsx` | Virtualized episode list, multi-cam layout/PiP, `uPlot` waveforms, frame controls |
| **Inspector & Modals** | `InspectorPane.tsx`, `inspector/OverviewTab.tsx`, `inspector/EditTab.tsx`, `inspector/CollaborationBanners.tsx`, `ConflictResolutionDialog.tsx`, `CollaboratorsPopover.tsx` | Metadata/schema view, `keepMounted` edit drafts, soft-presence indicators, 409 modal |
| **Theming & i18n** | `ThemeSynchronizer.tsx`, `lib/theme.ts`, `lib/i18n.ts`, `lib/locales/{en,ja,types}.ts` | Light/Dark/System theme sync and full EN/JA translation coverage |
