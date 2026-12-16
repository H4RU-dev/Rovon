import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applySplitDrop,
  buildWorkspaceStorageKey,
  clearAspectRatioCache,
  clearSavedWorkspaceLayout,
  collectSplitLeafKeys,
  computePipMovableBounds,
  computeWorkspaceGeometry,
  createEmptyLayoutHistory,
  createInitialWorkspaceLayout,
  enterFocusMode,
  exitFocusMode,
  getLeafParentSplitDirection,
  hidePipCamera,
  loadSavedWorkspaceLayout,
  MAX_LAYOUT_HISTORY,
  movePipToCorner,
  movePipToPosition,
  PIP_EDGE_MARGIN_PX,
  PIP_MAGNET_THRESHOLD_PX,
  pushLayoutHistory,
  redoLayoutHistory,
  resizePipWidth,
  resolveCachedCameraAspectRatio,
  restoreHiddenCamera,
  saveWorkspaceLayout,
  snapPipPixelPosition,
  snapSplitRatio,
  swapPipWithMain,
  undoLayoutHistory,
  updateSplitRatio,
  type SplitTreeNode,
} from "@/lib/videoWorkspaceLayout";
import { TILE_HEADER_HEIGHT_PX } from "@/lib/cameraLayout";
import { installMockWindowStorage, type MockWindowStorageHandle } from "@/test/mockWindowStorage";

describe("videoWorkspaceLayout", () => {
  let mockWin: MockWindowStorageHandle;

  beforeEach(() => {
    mockWin = installMockWindowStorage();
    clearAspectRatioCache();
  });

  afterEach(() => {
    mockWin.restore();
    clearAspectRatioCache();
  });

  it("creates aspect-optimized initial split layouts for 1, 2, 3, and 4 cameras", () => {
    const one = createInitialWorkspaceLayout(["top"], 1200, 700, { top: 16 / 9 });
    expect(one.splitRoot.type).toBe("leaf");
    expect(collectSplitLeafKeys(one.splitRoot)).toEqual(["top"]);

    const twoWide = createInitialWorkspaceLayout(["top", "wrist"], 1200, 400, {
      top: 16 / 9,
      wrist: 4 / 3,
    });
    expect(twoWide.splitRoot.type).toBe("split");
    if (twoWide.splitRoot.type === "split") {
      expect(twoWide.splitRoot.direction).toBe("horizontal");
      expect(twoWide.splitRoot.ratio).toBeGreaterThan(0.5);
    }

    const twoTallViewport = createInitialWorkspaceLayout(["top", "wrist"], 420, 900, {
      top: 16 / 9,
      wrist: 16 / 9,
    });
    expect(twoTallViewport.splitRoot.type).toBe("split");
    if (twoTallViewport.splitRoot.type === "split") {
      expect(twoTallViewport.splitRoot.direction).toBe("vertical");
    }

    const three = createInitialWorkspaceLayout(["top", "left", "right"], 1200, 700);
    expect(collectSplitLeafKeys(three.splitRoot)).toEqual(["top", "left", "right"]);

    const four = createInitialWorkspaceLayout(["c1", "c2", "c3", "c4"], 1200, 700);
    expect(collectSplitLeafKeys(four.splitRoot)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("snaps split ratios at 30%, 50%, 70% within +-2% and clamps bounds", () => {
    expect(snapSplitRatio(0.29)).toBe(0.3);
    expect(snapSplitRatio(0.32)).toBe(0.3);
    expect(snapSplitRatio(0.485)).toBe(0.5);
    expect(snapSplitRatio(0.519)).toBe(0.5);
    expect(snapSplitRatio(0.685)).toBe(0.7);
    expect(snapSplitRatio(0.715)).toBe(0.7);
    expect(snapSplitRatio(0.41)).toBeCloseTo(0.41);
    expect(snapSplitRatio(0.05)).toBe(0.15);
    expect(snapSplitRatio(0.95)).toBe(0.85);

    const layout = createInitialWorkspaceLayout(["top", "wrist"], 1200, 700);
    if (layout.splitRoot.type !== "split") throw new Error("expected split");
    const updated = updateSplitRatio(layout.splitRoot, layout.splitRoot.id, 0.51);
    expect(updated.type === "split" && updated.ratio).toBe(0.5);
  });

  it("handles 5-zone D&D on a 2-camera layout (horizontal <-> vertical and center swap)", () => {
    const base = createInitialWorkspaceLayout(["top", "wrist"], 1200, 500);
    expect(base.splitRoot.type).toBe("split");
    if (base.splitRoot.type !== "split") throw new Error("expected split");
    expect(base.splitRoot.direction).toBe("horizontal");
    expect(getLeafParentSplitDirection(base.splitRoot, "top")).toBe("horizontal");
    expect(getLeafParentSplitDirection(base.splitRoot, "wrist")).toBe("horizontal");

    // Drag wrist below top -> vertical split with top first.
    const vertical = applySplitDrop(base.splitRoot, "wrist", "top", "bottom");
    expect(vertical.type).toBe("split");
    if (vertical.type === "split") {
      expect(vertical.direction).toBe("vertical");
      expect(collectSplitLeafKeys(vertical)).toEqual(["top", "wrist"]);
      expect(getLeafParentSplitDirection(vertical, "top")).toBe("vertical");
      expect(getLeafParentSplitDirection(vertical, "wrist")).toBe("vertical");
    }

    // Drag the lower wrist camera to the right of top -> side-by-side.
    const horizontal = applySplitDrop(vertical, "wrist", "top", "right");
    expect(horizontal.type).toBe("split");
    if (horizontal.type === "split") {
      expect(horizontal.direction).toBe("horizontal");
      expect(collectSplitLeafKeys(horizontal)).toEqual(["top", "wrist"]);
    }

    // Drag wrist to the left of top -> the opposite side-by-side order.
    const horizontalLeft = applySplitDrop(vertical, "wrist", "top", "left");
    expect(collectSplitLeafKeys(horizontalLeft)).toEqual(["wrist", "top"]);

    // Drag top to center of wrist -> swap camera keys
    const swapped = applySplitDrop(horizontal, "top", "wrist", "center");
    expect(collectSplitLeafKeys(swapped)).toEqual(["wrist", "top"]);
  });

  it("uses the source panel's local direction across mixed split branches", () => {
    const root: SplitTreeNode = {
      type: "split",
      id: "root",
      direction: "horizontal",
      ratio: 0.6,
      first: {
        type: "split",
        id: "stack",
        direction: "vertical",
        ratio: 0.5,
        first: { type: "leaf", id: "top-leaf", cameraKey: "top" },
        second: { type: "leaf", id: "wrist-leaf", cameraKey: "wrist" },
      },
      second: { type: "leaf", id: "side-leaf", cameraKey: "side" },
    };

    expect(getLeafParentSplitDirection(root, "wrist")).toBe("vertical");
    expect(getLeafParentSplitDirection(root, "side")).toBe("horizontal");
  });

  it("moves one of three cameras beside a target while retaining the other branch", () => {
    const root: SplitTreeNode = {
      type: "split",
      id: "root",
      direction: "vertical",
      ratio: 0.6,
      first: { type: "leaf", id: "top-leaf", cameraKey: "top" },
      second: {
        type: "split",
        id: "lower-row",
        direction: "horizontal",
        ratio: 0.5,
        first: { type: "leaf", id: "wrist-leaf", cameraKey: "wrist" },
        second: { type: "leaf", id: "right-leaf", cameraKey: "right" },
      },
    };

    expect(getLeafParentSplitDirection(root, "top")).toBe("vertical");
    expect(getLeafParentSplitDirection(root, "wrist")).toBe("horizontal");
    expect(getLeafParentSplitDirection(root, "right")).toBe("horizontal");

    const moved = applySplitDrop(root, "wrist", "top", "right");
    expect(moved.type).toBe("split");
    if (moved.type !== "split") throw new Error("expected split");
    expect(moved.direction).toBe("vertical");
    expect(moved.ratio).toBe(root.ratio);
    expect(moved.first.type).toBe("split");
    if (moved.first.type === "split") {
      expect(moved.first.direction).toBe("horizontal");
      expect(collectSplitLeafKeys(moved.first)).toEqual(["top", "wrist"]);
    }
    expect(moved.second.type).toBe("leaf");
    if (moved.second.type === "leaf") {
      expect(moved.second.cameraKey).toBe("right");
    }
    expect(collectSplitLeafKeys(moved)).toEqual(["top", "wrist", "right"]);
  });

  it("handles moving a sibling leaf node across a 3-camera split tree", () => {
    const base = createInitialWorkspaceLayout(["top", "left", "right"], 1200, 700);
    // Move "left" below "top" -> "right" collapses up, "top" splits vertically with "left"
    const moved = applySplitDrop(base.splitRoot, "left", "top", "bottom");
    expect(collectSplitLeafKeys(moved)).toHaveLength(3);
    expect(new Set(collectSplitLeafKeys(moved))).toEqual(new Set(["top", "left", "right"]));
    expect(moved.type).toBe("split");
    if (moved.type === "split") {
      expect(moved.first.type).toBe("split");
      if (moved.first.type === "split") {
        expect(moved.first.direction).toBe("vertical");
        expect(collectSplitLeafKeys(moved.first)).toEqual(["top", "left"]);
      }
      expect(moved.second.type).toBe("leaf");
      if (moved.second.type === "leaf") {
        expect(moved.second.cameraKey).toBe("right");
      }
    }
  });

  it("swaps corners when moving a PiP window to an occupied corner", () => {
    const keys = ["top", "left", "right"];
    const base = createInitialWorkspaceLayout(keys, 1200, 700);
    const focused = enterFocusMode(base, "top", keys);

    expect(focused.focus.pips.left.corner).toBe("bottom-right");
    expect(focused.focus.pips.right.corner).toBe("bottom-left");

    const swapped = movePipToCorner(focused, "left", "bottom-left");
    expect(swapped.focus.pips.left.corner).toBe("bottom-left");
    expect(swapped.focus.pips.right.corner).toBe("bottom-right");
  });

  it("swaps PiP with main camera and preserves PiP corner and width", () => {
    const keys = ["top", "wrist"];
    const base = createInitialWorkspaceLayout(keys, 1200, 700);
    let focused = enterFocusMode(base, "top", keys);
    focused = resizePipWidth(focused, "wrist", 0.35);

    const swapped = swapPipWithMain(focused, "wrist");
    expect(swapped.focus.mainCameraKey).toBe("wrist");
    expect(swapped.focus.pips.wrist).toBeUndefined();
    expect(swapped.focus.pips.top).toEqual({ corner: "bottom-right", widthPct: 0.35 });
  });

  it("caps initial Focus PiPs at 3 and restores 4th+ camera into top-left corner", () => {
    const keys = ["cam1", "cam2", "cam3", "cam4", "cam5"];
    const base = createInitialWorkspaceLayout(keys, 1200, 700);
    const focused = enterFocusMode(base, "cam1", keys);

    expect(Object.keys(focused.focus.pips)).toEqual(["cam2", "cam3", "cam4"]);
    expect(focused.focus.pips.cam2.corner).toBe("bottom-right");
    expect(focused.focus.pips.cam3.corner).toBe("bottom-left");
    expect(focused.focus.pips.cam4.corner).toBe("top-right");
    expect(focused.focus.hiddenCameraKeys).toEqual(["cam5"]);

    // Restore 5th camera -> placed in top-left
    const withFifth = restoreHiddenCamera(focused, "cam5");
    expect(withFifth.focus.pips.cam5.corner).toBe("top-left");
    expect(withFifth.focus.hiddenCameraKeys).toEqual([]);

    // Hide cam2 -> free corner is bottom-right, restore cam2 -> back into bottom-right
    const hidden = hidePipCamera(withFifth, "cam2");
    expect(hidden.focus.hiddenCameraKeys).toEqual(["cam2"]);
    const restored = restoreHiddenCamera(hidden, "cam2");
    expect(restored.focus.pips.cam2.corner).toBe("bottom-right");
    expect(restored.focus.hiddenCameraKeys).toEqual([]);

    // Back to split mode
    expect(exitFocusMode(restored).mode).toBe("split");
  });

  it("computes geometry for all cameras in split, focus, and solo modes", () => {
    const keys = ["top", "left", "right", "rear", "overhead"];
    const base = createInitialWorkspaceLayout(keys, 1000, 600);

    // 1) Split mode: every camera visible, zero-gap coverage
    const splitGeo = computeWorkspaceGeometry({
      containerWidth: 1000,
      containerHeight: 600,
      topOffset: 32,
      layout: base,
      soloCameraKey: null,
      cameraKeys: keys,
    });
    expect(splitGeo.dividers.length).toBe(4);
    for (const key of keys) {
      expect(splitGeo.rects[key].visible).toBe(true);
      expect(splitGeo.rects[key].role).toBe("split");
      expect(splitGeo.rects[key].width).toBeGreaterThan(0);
      expect(splitGeo.rects[key].height).toBeGreaterThan(0);
    }

    // 2) Focus mode: main fills viewport, 3 PiPs visible, overhead hidden
    const focused = enterFocusMode(base, "top", keys);
    const focusGeo = computeWorkspaceGeometry({
      containerWidth: 1000,
      containerHeight: 600,
      topOffset: 32,
      layout: focused,
      soloCameraKey: null,
      cameraKeys: keys,
    });
    expect(focusGeo.rects.top).toMatchObject({
      left: 0,
      top: 32,
      width: 1000,
      height: 568,
      role: "main",
      visible: true,
    });
    expect(focusGeo.rects.left.role).toBe("pip");
    expect(focusGeo.rects.left.visible).toBe(true);
    expect(focusGeo.rects.overhead.visible).toBe(false);
    expect(focusGeo.rects.overhead.width).toBe(0);

    // 3) Solo mode: only solo camera visible
    const soloGeo = computeWorkspaceGeometry({
      containerWidth: 1000,
      containerHeight: 600,
      topOffset: 32,
      layout: focused,
      soloCameraKey: "right",
      cameraKeys: keys,
    });
    expect(soloGeo.rects.right).toMatchObject({
      left: 0,
      top: 32,
      width: 1000,
      height: 568,
      role: "solo",
      visible: true,
    });
    for (const other of ["top", "left", "rear", "overhead"]) {
      expect(soloGeo.rects[other].visible).toBe(false);
    }
  });

  it("caches resolved camera aspect ratios across transient missing dimensions", () => {
    const initial = resolveCachedCameraAspectRatio("ds-1", "wrist", { width: 640, height: 480 });
    expect(initial).toBeCloseTo(4 / 3);

    // Episode switch / loading state without dimensions reuses cached 4:3 instead of 16:9
    const fallback = resolveCachedCameraAspectRatio("ds-1", "wrist", { width: null, height: null });
    expect(fallback).toBeCloseTo(4 / 3);
  });

  it("persists per camera-combo layout and falls back safely on invalid localStorage data", () => {
    const keys = ["top", "wrist"];
    const storageKey = buildWorkspaceStorageKey(["wrist", "top"]);
    expect(storageKey).toBe("rovon.video_workspace.v1.top+wrist");

    const layout = enterFocusMode(
      createInitialWorkspaceLayout(keys, 1200, 700),
      "top",
      keys,
    );
    saveWorkspaceLayout(keys, layout);
    expect(loadSavedWorkspaceLayout(keys)).toEqual(layout);

    // 1) Malformed JSON
    mockWin.storage.setItem(storageKey, "{broken");
    expect(loadSavedWorkspaceLayout(keys)).toBeNull();
    expect(mockWin.storage.getItem(storageKey)).toBeNull();

    // 2) Missing or unknown camera key
    mockWin.storage.setItem(
      storageKey,
      JSON.stringify({
        ...layout,
        focus: { ...layout.focus, mainCameraKey: "unknown_cam" },
      }),
    );
    expect(loadSavedWorkspaceLayout(keys)).toBeNull();

    // 3) Duplicate PiP corners
    const threeKeys = ["top", "left", "right"];
    const threeFocus = enterFocusMode(
      createInitialWorkspaceLayout(threeKeys, 1200, 700),
      "top",
      threeKeys,
    );
    mockWin.storage.setItem(
      buildWorkspaceStorageKey(threeKeys),
      JSON.stringify({
        ...threeFocus,
        focus: {
          ...threeFocus.focus,
          pips: {
            left: { corner: "bottom-right", widthPct: 0.24 },
            right: { corner: "bottom-right", widthPct: 0.24 },
          },
        },
      }),
    );
    expect(loadSavedWorkspaceLayout(threeKeys)).toBeNull();

    // Clear removes stored entry
    saveWorkspaceLayout(keys, layout);
    clearSavedWorkspaceLayout(keys);
    expect(loadSavedWorkspaceLayout(keys)).toBeNull();
  });

  it("keeps top-right PiP below the main tile header bar in focus mode", () => {
    const fourKeys = ["cam_a", "cam_b", "cam_c", "cam_d"];
    const layout = enterFocusMode(
      createInitialWorkspaceLayout(fourKeys, 1000, 600),
      "cam_a",
      fourKeys,
    );
    // cam_d is assigned to top-right by default
    expect(layout.focus?.pips.cam_d?.corner).toBe("top-right");

    const topOffset = 28;
    const geom = computeWorkspaceGeometry({
      containerWidth: 1000,
      containerHeight: 600,
      topOffset,
      layout,
      soloCameraKey: null,
      cameraKeys: fourKeys,
    });
    const topRightPip = geom.rects.cam_d;
    expect(topRightPip).toBeDefined();
    expect(topRightPip.top).toBeGreaterThanOrEqual(
      topOffset + TILE_HEADER_HEIGHT_PX + PIP_EDGE_MARGIN_PX,
    );
  });

  it("snaps PiP pixel position to all 4 edges within threshold and skips snap when disabled", () => {
    const bounds = computePipMovableBounds({
      containerWidth: 1000,
      containerHeight: 600,
      topOffset: 28,
      pipWidth: 200,
      pipHeight: 150,
    });
    expect(bounds.minX).toBe(4);
    expect(bounds.maxX).toBe(796);
    expect(bounds.minY).toBe(28 + TILE_HEADER_HEIGHT_PX + PIP_EDGE_MARGIN_PX);
    expect(bounds.maxY).toBe(446);

    // Within threshold of top-left corner -> snaps to (minX, minY)
    const snappedTL = snapPipPixelPosition(
      bounds.minX + PIP_MAGNET_THRESHOLD_PX,
      bounds.minY + PIP_MAGNET_THRESHOLD_PX - 1,
      bounds,
    );
    expect(snappedTL.left).toBe(bounds.minX);
    expect(snappedTL.top).toBe(bounds.minY);
    expect(snappedTL.xPct).toBe(0);
    expect(snappedTL.yPct).toBe(0);

    // Within threshold of right edge, mid-height -> snaps X to maxX, keeps Y free
    const midY = Math.round((bounds.minY + bounds.maxY) / 2);
    const snappedRight = snapPipPixelPosition(
      bounds.maxX - (PIP_MAGNET_THRESHOLD_PX - 1),
      midY,
      bounds,
    );
    expect(snappedRight.left).toBe(bounds.maxX);
    expect(snappedRight.top).toBe(midY);
    expect(snappedRight.xPct).toBe(1);

    // Just outside the small threshold -> stays un-snapped
    const free = snapPipPixelPosition(
      bounds.minX + PIP_MAGNET_THRESHOLD_PX + 1,
      bounds.minY + PIP_MAGNET_THRESHOLD_PX + 1,
      bounds,
    );
    expect(free.left).toBe(bounds.minX + PIP_MAGNET_THRESHOLD_PX + 1);
    expect(free.top).toBe(bounds.minY + PIP_MAGNET_THRESHOLD_PX + 1);

    // disableSnap = true (Alt held) -> does not snap even inside threshold
    const altFree = snapPipPixelPosition(
      bounds.minX + 5,
      bounds.minY + 5,
      bounds,
      true,
    );
    expect(altFree.left).toBe(bounds.minX + 5);
    expect(altFree.top).toBe(bounds.minY + 5);
  });

  it("moves PiP freely with movePipToPosition and allows multiple freely-moved PiPs in same quadrant", () => {
    const threeKeys = ["main", "pip_1", "pip_2"];
    let layout = enterFocusMode(
      createInitialWorkspaceLayout(threeKeys, 1000, 600),
      "main",
      threeKeys,
    );

    layout = movePipToPosition(layout, "pip_1", 0.85, 0.85);
    layout = movePipToPosition(layout, "pip_2", 0.72, 0.78);

    expect(layout.focus?.pips.pip_1).toMatchObject({
      corner: "bottom-right",
      xPct: 0.85,
      yPct: 0.85,
    });
    expect(layout.focus?.pips.pip_2).toMatchObject({
      corner: "bottom-right",
      xPct: 0.72,
      yPct: 0.78,
    });

    // Save & reload succeeds even though both share corner="bottom-right"
    saveWorkspaceLayout(threeKeys, layout);
    const loaded = loadSavedWorkspaceLayout(threeKeys);
    expect(loaded).not.toBeNull();
    expect(loaded?.focus?.pips.pip_1?.xPct).toBeCloseTo(0.85, 5);
    expect(loaded?.focus?.pips.pip_2?.xPct).toBeCloseTo(0.72, 5);
  });

  it("pushes, undoes, redoes, and caps workspace layout history", () => {
    const keys = ["cam_a", "cam_b"];
    const base = createInitialWorkspaceLayout(keys, 1000, 600);
    const focused = enterFocusMode(base, "cam_a", keys);
    const moved = movePipToPosition(focused, "cam_b", 0.3, 0.4);

    let history = createEmptyLayoutHistory();
    expect(undoLayoutHistory(history, base)).toBeNull();
    expect(redoLayoutHistory(history, base)).toBeNull();

    history = pushLayoutHistory(history, base, focused);
    history = pushLayoutHistory(history, focused, moved);
    expect(history.past).toHaveLength(2);
    expect(history.future).toHaveLength(0);

    const undo1 = undoLayoutHistory(history, moved);
    expect(undo1).not.toBeNull();
    expect(undo1?.layout).toBe(focused);
    expect(undo1?.history.past).toHaveLength(1);
    expect(undo1?.history.future).toHaveLength(1);

    const undo2 = undoLayoutHistory(undo1!.history, undo1!.layout);
    expect(undo2?.layout).toBe(base);

    const redo1 = redoLayoutHistory(undo2!.history, undo2!.layout);
    expect(redo1?.layout).toBe(focused);

    // New push clears future
    const branched = pushLayoutHistory(undo1!.history, focused, base);
    expect(branched.future).toHaveLength(0);

    // Cap at MAX_LAYOUT_HISTORY
    let capped = createEmptyLayoutHistory();
    let prev = base;
    for (let i = 0; i < MAX_LAYOUT_HISTORY + 5; i += 1) {
      const next = movePipToPosition(focused, "cam_b", (i % 10) / 10, 0.5);
      capped = pushLayoutHistory(capped, prev, next);
      prev = next;
    }
    expect(capped.past).toHaveLength(MAX_LAYOUT_HISTORY);
  });
});
