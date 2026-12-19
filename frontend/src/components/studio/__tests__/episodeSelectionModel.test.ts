import { describe, expect, it } from "vitest";
import type { EpisodeSummary } from "@/types/rovon";
import {
  type EpisodeSelectionState,
  moveEpisodeFocusOnly,
  resolveAdjacentEpisodeId,
  selectEpisodeRange,
  selectSingleEpisode,
  toggleCheckboxEpisode,
  toggleCtrlClickEpisode,
  toggleFocusedEpisodeSelection,
} from "../episodeSelectionModel";

function makeEpisode(id: string, index: number): EpisodeSummary {
  return {
    id,
    dataset_id: "ds-1",
    display_order: index,
    episode_index: index,
    tasks: [`Task ${index}`],
    task_summary: `Task ${index}`,
    length: 100,
    duration_s: 3.3,
    is_deleted: false,
    is_trimmed: false,
    is_merged: false,
    is_edited: false,
    clip_count: 1,
    version: 1,
  };
}

const EPISODES = [
  makeEpisode("ep-0", 0),
  makeEpisode("ep-1", 1),
  makeEpisode("ep-2", 2),
  makeEpisode("ep-3", 3),
  makeEpisode("ep-4", 4),
];

function makeState(overrides: Partial<EpisodeSelectionState> = {}): EpisodeSelectionState {
  return {
    activeEpisodeId: "ep-1",
    focusedEpisodeId: "ep-1",
    anchorEpisodeId: "ep-1",
    checkedEpisodeIds: [],
    ...overrides,
  };
}

describe("episodeSelectionModel", () => {
  it("resolves adjacent episodes and clamps at boundaries", () => {
    expect(resolveAdjacentEpisodeId(EPISODES, "ep-1", 1)).toBe("ep-2");
    expect(resolveAdjacentEpisodeId(EPISODES, "ep-1", -1)).toBe("ep-0");
    expect(resolveAdjacentEpisodeId(EPISODES, "ep-0", -1)).toBe("ep-0");
    expect(resolveAdjacentEpisodeId(EPISODES, "ep-4", 1)).toBe("ep-4");
    expect(resolveAdjacentEpisodeId(EPISODES, "", 1)).toBe("ep-0");
    expect(resolveAdjacentEpisodeId([], "ep-0", 1)).toBeNull();
  });

  it("clears checked multi-selection on single selection", () => {
    expect(selectSingleEpisode("ep-3")).toEqual({
      activeEpisodeId: "ep-3",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-3",
      checkedEpisodeIds: [],
    });
  });

  it("selects contiguous range forward and backward while preserving anchor", () => {
    const first = selectEpisodeRange(EPISODES, makeState({ anchorEpisodeId: "ep-1" }), "ep-3");
    expect(first).toEqual({
      activeEpisodeId: "ep-3",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-1",
      checkedEpisodeIds: ["ep-1", "ep-2", "ep-3"],
    });

    const reversed = selectEpisodeRange(EPISODES, first, "ep-0");
    expect(reversed).toEqual({
      activeEpisodeId: "ep-0",
      focusedEpisodeId: "ep-0",
      anchorEpisodeId: "ep-1",
      checkedEpisodeIds: ["ep-0", "ep-1"],
    });
  });

  it("includes active episode on initial Ctrl+Click and toggles subsequent clicks", () => {
    const firstCtrl = toggleCtrlClickEpisode(EPISODES, makeState(), "ep-3");
    expect(firstCtrl).toEqual({
      activeEpisodeId: "ep-3",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-3",
      checkedEpisodeIds: ["ep-1", "ep-3"],
    });

    const secondCtrl = toggleCtrlClickEpisode(EPISODES, firstCtrl, "ep-0");
    expect(secondCtrl.checkedEpisodeIds).toEqual(["ep-1", "ep-3", "ep-0"]);

    const unchecked = toggleCtrlClickEpisode(EPISODES, secondCtrl, "ep-3");
    expect(unchecked.checkedEpisodeIds).toEqual(["ep-1", "ep-0"]);
    expect(unchecked.activeEpisodeId).toBe("ep-3");
  });

  it("moves only focus on Ctrl+Arrow without altering active or checked items", () => {
    const initial = makeState({
      activeEpisodeId: "ep-1",
      focusedEpisodeId: "ep-1",
      anchorEpisodeId: "ep-1",
      checkedEpisodeIds: ["ep-1"],
    });
    const moved = moveEpisodeFocusOnly(EPISODES, initial, 2);
    expect(moved).toEqual({
      activeEpisodeId: "ep-1",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-1",
      checkedEpisodeIds: ["ep-1"],
    });
  });

  it("toggles focused episode on Ctrl+Space without changing active playback", () => {
    const initial = makeState({
      activeEpisodeId: "ep-1",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-1",
      checkedEpisodeIds: ["ep-1"],
    });
    const added = toggleFocusedEpisodeSelection(EPISODES, initial);
    expect(added).toEqual({
      activeEpisodeId: "ep-1",
      focusedEpisodeId: "ep-3",
      anchorEpisodeId: "ep-3",
      checkedEpisodeIds: ["ep-1", "ep-3"],
    });

    const removed = toggleFocusedEpisodeSelection(EPISODES, added);
    expect(removed.checkedEpisodeIds).toEqual(["ep-1"]);
  });

  it("toggles checkbox directly without changing active episode", () => {
    const updated = toggleCheckboxEpisode(makeState({ activeEpisodeId: "ep-1" }), "ep-4");
    expect(updated).toEqual({
      activeEpisodeId: "ep-1",
      focusedEpisodeId: "ep-4",
      anchorEpisodeId: "ep-4",
      checkedEpisodeIds: ["ep-4"],
    });
  });
});
