import { describe, expect, it } from "vitest";
import {
  buildConflictSummary,
  buildScopedActorId,
  computeEditDraftDirtyState,
  filterVisibleParticipants,
  groupParticipantsByEpisode,
  isOwnScopedActor,
  mergePartialRemoteEpisodeDrafts,
} from "@/lib/collaboration";
import type { EpisodeDetail, PresenceParticipant } from "@/types/rovon";

function makeParticipant(overrides: Partial<PresenceParticipant> = {}): PresenceParticipant {
  return {
    actor_id: "u1:tab1",
    user_id: "u1",
    username: "alice",
    display_name: "Alice",
    avatar_url: null,
    dataset_id: "ds1",
    episode_id: "ep1",
    episode_index: 0,
    can_edit: true,
    mode: "editing",
    has_lock: false,
    acquired_at: "2026-12-14T00:00:00Z",
    last_heartbeat_at: "2026-12-14T00:00:00Z",
    expires_at: "2026-12-14T00:00:45Z",
    ...overrides,
  };
}

function makeEpisodeDetail(overrides: Partial<EpisodeDetail> = {}): EpisodeDetail {
  return {
    id: "ep1",
    dataset_id: "ds1",
    sort_key: "0001",
    version: 3,
    display_order: 0,
    episode_index: 0,
    robot_type: "so101",
    fps: 30,
    length: 50,
    duration_s: 50 / 30,
    tasks: ["Pick cube"],
    task_summary: "Pick cube",
    is_deleted: false,
    clips: [],
    clip_boundaries: [],
    is_trimmed: false,
    is_merged: false,
    cameras: [],
    state_info: null,
    action_info: null,
    parquet_columns: [],
    preview_rows: [],
    history: {
      can_undo: false,
      can_redo: false,
      current_step: 0,
      total_steps: 0,
      current_action_label: null,
      undo_label: null,
      redo_label: null,
    },
    ...overrides,
  };
}

describe("collaboration helpers", () => {
  it("builds and matches scoped actor IDs", () => {
    expect(buildScopedActorId("user-1", "tab-a")).toBe("user-1:tab-a");
    expect(buildScopedActorId("user-1", null)).toBeNull();
    expect(isOwnScopedActor("user-1:tab-a", "user-1", "tab-a")).toBe(true);
    expect(isOwnScopedActor("user-1:tab-b", "user-1", "tab-a")).toBe(false);
  });

  it("filters viewer participants while preserving self", () => {
    const editor = makeParticipant({ actor_id: "u1:t1", can_edit: true, mode: "editing" });
    const viewer = makeParticipant({
      actor_id: "u2:t2",
      user_id: "u2",
      can_edit: false,
      mode: "viewing",
    });
    const selfViewer = makeParticipant({
      actor_id: "u3:t3",
      user_id: "u3",
      can_edit: false,
      mode: "viewing",
    });

    const all = [editor, viewer, selfViewer];
    expect(filterVisibleParticipants(all, true, "u3:t3")).toHaveLength(3);
    const filtered = filterVisibleParticipants(all, false, "u3:t3");
    expect(filtered.map((p) => p.actor_id)).toEqual(["u1:t1", "u3:t3"]);
  });

  it("groups participants by episode excluding self and orders editors before viewers", () => {
    const editor = makeParticipant({
      actor_id: "u2:t2",
      user_id: "u2",
      display_name: "Bob",
      episode_id: "ep1",
      mode: "editing",
    });
    const viewer = makeParticipant({
      actor_id: "u3:t3",
      user_id: "u3",
      display_name: "Carol",
      episode_id: "ep1",
      can_edit: false,
      mode: "viewing",
    });
    const self = makeParticipant({ actor_id: "u1:t1", episode_id: "ep1" });

    const grouped = groupParticipantsByEpisode([viewer, self, editor], "u1:t1");
    expect(grouped.get("ep1")?.map((p) => p.actor_id)).toEqual(["u2:t2", "u3:t3"]);
  });

  it("derives edit draft dirty state from baseline and clears automatically when reverted", () => {
    const baseline = { task: "Pick cube", maxFrame: 49 };
    expect(
      computeEditDraftDirtyState({ taskDraft: "Pick cube", inFrame: 0, outFrame: 49 }, baseline),
    ).toEqual({ isDirty: false, isTaskDirty: false, isTrimDirty: false });

    expect(
      computeEditDraftDirtyState({ taskDraft: "Pick red cube", inFrame: 0, outFrame: 49 }, baseline),
    ).toEqual({ isDirty: true, isTaskDirty: true, isTrimDirty: false });

    // Reverting task back to baseline returns cleanly to isDirty=false.
    expect(
      computeEditDraftDirtyState({ taskDraft: "Pick cube", inFrame: 0, outFrame: 49 }, baseline),
    ).toEqual({ isDirty: false, isTaskDirty: false, isTrimDirty: false });

    expect(
      computeEditDraftDirtyState({ taskDraft: "Pick cube", inFrame: 5, outFrame: 40 }, baseline),
    ).toEqual({ isDirty: true, isTaskDirty: false, isTrimDirty: true });
  });

  it("preserves dirty fields and syncs clean fields during partial Apply Latest", () => {
    const oldBase = { task: "Original task", maxFrame: 49 };
    const newBase = { task: "Remote task", maxFrame: 29 };

    // Editing taskDraft locally while remote trimmed episode shorter -> preserve taskDraft, sync clean trim bounds.
    expect(
      mergePartialRemoteEpisodeDrafts(
        { taskDraft: "Local task draft", inFrame: 0, outFrame: 49 },
        oldBase,
        newBase,
      ),
    ).toEqual({ taskDraft: "Local task draft", inFrame: 0, outFrame: 29 });

    // Editing trim locally while remote updated task -> preserve trim (clamped to new maxFrame), sync clean task.
    expect(
      mergePartialRemoteEpisodeDrafts(
        { taskDraft: "Original task", inFrame: 5, outFrame: 45 },
        oldBase,
        newBase,
      ),
    ).toEqual({ taskDraft: "Remote task", inFrame: 5, outFrame: 29 });
  });

  it("builds conflict diff summaries and disables overwrite on deleted or structure_changed", () => {
    const serverEp = makeEpisodeDetail({ task_summary: "Server task", length: 42 });

    const taskConflict = buildConflictSummary(
      { kind: "task", episodeId: "ep1", episodeIndex: 0, taskText: "Local task" },
      serverEp,
      "field_conflict",
    );
    expect(taskConflict.canOverwrite).toBe(true);
    expect(taskConflict.isHistoryConflict).toBe(false);
    expect(taskConflict.diffRows[0]).toEqual({
      field: "task",
      localValue: "Local task",
      serverValue: "Server task",
    });

    const deletedConflict = buildConflictSummary(
      { kind: "task", episodeId: "ep1", episodeIndex: 0, taskText: "Local task" },
      makeEpisodeDetail({ is_deleted: true }),
      "deleted",
    );
    expect(deletedConflict.canOverwrite).toBe(false);
    expect(deletedConflict.reason).toBe("deleted");

    const structureConflict = buildConflictSummary(
      { kind: "trim", episodeId: "ep1", episodeIndex: 0, startFrame: 2, endFrame: 21 },
      serverEp,
      "structure_changed",
    );
    expect(structureConflict.canOverwrite).toBe(false);
    expect(structureConflict.reason).toBe("structure_changed");

    const missingEp = buildConflictSummary(
      { kind: "task", episodeId: "ep1", episodeIndex: 0, taskText: "Local task" },
      null,
    );
    expect(missingEp.canOverwrite).toBe(false);
    expect(missingEp.isEpisodeMissing).toBe(true);

    const undoConflict = buildConflictSummary(
      { kind: "undo", datasetId: "ds1", actionLabel: "Trim [0..10]" },
      null,
    );
    expect(undoConflict.canOverwrite).toBe(false);
    expect(undoConflict.isHistoryConflict).toBe(true);
  });
});
