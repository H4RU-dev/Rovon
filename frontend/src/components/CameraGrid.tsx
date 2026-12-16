import { Loader2 } from "lucide-react";
import {
  memo,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CameraVideoTile } from "@/components/studio/CameraVideoTile";
import {
  DropZoneOverlay,
  resolveDropZoneFromPointer,
  SplitDividerLayer,
  WORKSPACE_TOP_BAR_HEIGHT_PX,
  WorkspaceTopBar,
} from "@/components/studio/SplitWorkspaceOverlays";
import { buildPreviewFrameUrl, buildVersionedStreamUrl } from "@/lib/clipPlayback";
import type { PlaybackStore } from "@/lib/playbackStore";
import type { SpritePreviewStore } from "@/lib/spritePreviewStore";
import {
  applySplitDrop,
  cacheCameraAspectRatio,
  clearSavedWorkspaceLayout,
  computePipMovableBounds,
  computeWorkspaceGeometry,
  createEmptyLayoutHistory,
  createInitialWorkspaceLayout,
  getLowestCommonSplitDirection,
  type DropZone,
  type SplitDirection,
  enterFocusMode,
  exitFocusMode,
  hidePipCamera,
  loadSavedWorkspaceLayout,
  movePipToPosition,
  type PipCorner,
  pushLayoutHistory,
  redoLayoutHistory,
  resizePipWidth,
  resolveCachedCameraAspectRatio,
  restoreHiddenCamera,
  saveWorkspaceLayout,
  snapPipPixelPosition,
  type SplitDividerRect,
  swapPipWithMain,
  undoLayoutHistory,
  updateSplitRatio,
  type VideoWorkspaceLayout,
  type WorkspaceLayoutHistory,
} from "@/lib/videoWorkspaceLayout";
import type { CameraInfo, ResolvedClip } from "@/types/rovon";

interface CameraGridProps {
  datasetId: string;
  datasetCameras: CameraInfo[];
  activeClip: ResolvedClip | null;
  isLoadingMetadata: boolean;
  isWaitingForSyncBarrier: boolean;
  cacheVersion: number;
  playbackStore: PlaybackStore;
  spritePreviewStore?: SpritePreviewStore;
}

type ActiveInteraction =
  | {
      kind: "divider";
      splitId: string;
      direction: "horizontal" | "vertical";
      containerOrigin: number;
      containerSpan: number;
      startLayout: VideoWorkspaceLayout;
    }
  | {
      kind: "tile-drag";
      sourceCameraKey: string;
      startX: number;
      startY: number;
      activated: boolean;
    }
  | {
      kind: "pip-move";
      cameraKey: string;
      startX: number;
      startY: number;
      startLeft: number;
      startTop: number;
      pipWidth: number;
      pipHeight: number;
      startLayout: VideoWorkspaceLayout;
      activated: boolean;
    }
  | {
      kind: "pip-resize";
      cameraKey: string;
      handleCorner: PipCorner;
      startX: number;
      startWidthPx: number;
      startLayout: VideoWorkspaceLayout;
    };

const DRAG_ACTIVATION_THRESHOLD_PX = 5;
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function CameraGridInner({
  datasetId,
  datasetCameras,
  activeClip,
  isLoadingMetadata,
  isWaitingForSyncBarrier,
  cacheVersion,
  playbackStore,
  spritePreviewStore,
}: CameraGridProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(null);
  const [aspectRevision, setAspectRevision] = useState(0);
  const [soloCameraKey, setSoloCameraKey] = useState<string | null>(null);
  const [raisedPipCameraKey, setRaisedPipCameraKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    cameraKey: string;
    zone: DropZone;
    splitDirection: SplitDirection | null;
  } | null>(null);
  const [activeDividerId, setActiveDividerId] = useState<string | null>(null);

  const interactionRef = useRef<ActiveInteraction | null>(null);
  const dropTargetRef = useRef<{
    cameraKey: string;
    zone: DropZone;
    splitDirection: SplitDirection | null;
  } | null>(null);
  dropTargetRef.current = dropTarget;

  useIsomorphicLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) {
      return;
    }
    const updateSize = () => {
      const nextWidth = Math.floor(el.clientWidth);
      const nextHeight = Math.floor(el.clientHeight);
      if (nextWidth <= 0 || nextHeight <= 0) {
        return;
      }
      setPanelSize((prev) =>
        prev && prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight },
      );
    };
    updateSize();

    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  const cameraKeys = useMemo(() => datasetCameras.map((cam) => cam.key), [datasetCameras]);
  const cameraComboKey = useMemo(() => [...cameraKeys].sort().join("+"), [cameraKeys]);
  const canManageLayout = cameraKeys.length > 1;
  const camerasByKey = useMemo(
    () => new Map(datasetCameras.map((cam) => [cam.key, cam])),
    [datasetCameras],
  );

  const aspectRatios = useMemo(() => {
    void aspectRevision;
    const map: Record<string, number> = {};
    for (const cam of datasetCameras) {
      map[cam.key] = resolveCachedCameraAspectRatio(datasetId, cam.key, {
        width: cam.width,
        height: cam.height,
      });
    }
    return map;
  }, [aspectRevision, datasetCameras, datasetId]);

  const [workspaceState, setWorkspaceState] = useState<{
    comboKey: string;
    layout: VideoWorkspaceLayout;
    isCustom: boolean;
  } | null>(null);

  const activeLayoutState = useMemo(() => {
    if (workspaceState && workspaceState.comboKey === cameraComboKey) {
      return workspaceState;
    }
    const saved = loadSavedWorkspaceLayout(cameraKeys);
    if (saved) {
      return { comboKey: cameraComboKey, layout: saved, isCustom: true };
    }
    const width = panelSize?.width ?? 1280;
    const height = panelSize?.height ?? 720;
    return {
      comboKey: cameraComboKey,
      layout: createInitialWorkspaceLayout(cameraKeys, width, height, aspectRatios),
      isCustom: false,
    };
  }, [aspectRatios, cameraComboKey, cameraKeys, panelSize, workspaceState]);

  const layoutRef = useRef(activeLayoutState.layout);
  layoutRef.current = activeLayoutState.layout;

  const layoutHistoryRef = useRef<WorkspaceLayoutHistory>(createEmptyLayoutHistory());

  useEffect(() => {
    setSoloCameraKey(null);
    layoutHistoryRef.current = createEmptyLayoutHistory();
  }, [cameraComboKey]);

  useEffect(() => {
    if (!canManageLayout) {
      return;
    }
    const handleWorkspaceKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const container = panelRef.current;
      if (!container || !container.contains(document.activeElement)) {
        return;
      }
      const lowerKey = event.key.toLowerCase();
      if (lowerKey === "z" && !event.shiftKey) {
        const result = undoLayoutHistory(layoutHistoryRef.current, layoutRef.current);
        if (!result) return;
        event.preventDefault();
        event.stopPropagation();
        layoutHistoryRef.current = result.history;
        layoutRef.current = result.layout;
        setWorkspaceState({
          comboKey: cameraComboKey,
          layout: result.layout,
          isCustom: true,
        });
        saveWorkspaceLayout(cameraKeys, result.layout);
        return;
      }
      if ((lowerKey === "y" && !event.shiftKey) || (lowerKey === "z" && event.shiftKey)) {
        const result = redoLayoutHistory(layoutHistoryRef.current, layoutRef.current);
        if (!result) return;
        event.preventDefault();
        event.stopPropagation();
        layoutHistoryRef.current = result.history;
        layoutRef.current = result.layout;
        setWorkspaceState({
          comboKey: cameraComboKey,
          layout: result.layout,
          isCustom: true,
        });
        saveWorkspaceLayout(cameraKeys, result.layout);
      }
    };
    window.addEventListener("keydown", handleWorkspaceKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleWorkspaceKeyDown, { capture: true });
    };
  }, [cameraComboKey, cameraKeys, canManageLayout]);

  useEffect(() => {
    if (!soloCameraKey) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSoloCameraKey(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [soloCameraKey]);

  const commitLayout = useCallback(
    (nextLayout: VideoWorkspaceLayout, persist = true) => {
      if (persist && nextLayout !== layoutRef.current) {
        layoutHistoryRef.current = pushLayoutHistory(
          layoutHistoryRef.current,
          layoutRef.current,
          nextLayout,
        );
      }
      layoutRef.current = nextLayout;
      setWorkspaceState({
        comboKey: cameraComboKey,
        layout: nextLayout,
        isCustom: true,
      });
      if (persist) {
        saveWorkspaceLayout(cameraKeys, nextLayout);
      }
    },
    [cameraComboKey, cameraKeys],
  );

  const topOffset = canManageLayout ? WORKSPACE_TOP_BAR_HEIGHT_PX : 0;
  const geometry = useMemo(
    () =>
      computeWorkspaceGeometry({
        containerWidth: panelSize?.width ?? 0,
        containerHeight: panelSize?.height ?? 0,
        topOffset,
        layout: activeLayoutState.layout,
        soloCameraKey,
        cameraKeys,
        aspectRatios,
      }),
    [
      activeLayoutState.layout,
      aspectRatios,
      cameraKeys,
      panelSize?.height,
      panelSize?.width,
      soloCameraKey,
      topOffset,
    ],
  );
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;
  const panelSizeRef = useRef(panelSize);
  panelSizeRef.current = panelSize;

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const interaction = interactionRef.current;
      const container = panelRef.current;
      if (!interaction || !container) {
        return;
      }
      const box = container.getBoundingClientRect();
      const localX = event.clientX - box.left;
      const localY = event.clientY - box.top;

      if (interaction.kind === "divider") {
        const pos = interaction.direction === "horizontal" ? localX : localY;
        const rawRatio =
          interaction.containerSpan > 0
            ? (pos - interaction.containerOrigin) / interaction.containerSpan
            : 0.5;
        const nextSplit = updateSplitRatio(
          layoutRef.current.splitRoot,
          interaction.splitId,
          rawRatio,
          true,
        );
        if (nextSplit !== layoutRef.current.splitRoot) {
          commitLayout({ ...layoutRef.current, splitRoot: nextSplit }, false);
        }
        return;
      }

      if (interaction.kind === "tile-drag") {
        const dist = Math.hypot(
          event.clientX - interaction.startX,
          event.clientY - interaction.startY,
        );
        if (!interaction.activated && dist < DRAG_ACTIVATION_THRESHOLD_PX) {
          return;
        }
        interaction.activated = true;

        let matched: {
          cameraKey: string;
          zone: DropZone;
          splitDirection: SplitDirection | null;
        } | null = null;
        for (const [key, rect] of Object.entries(geometryRef.current.rects)) {
          if (
            key === interaction.sourceCameraKey ||
            !rect.visible ||
            rect.role !== "split"
          ) {
            continue;
          }
          if (
            localX >= rect.left &&
            localX <= rect.left + rect.width &&
            localY >= rect.top &&
            localY <= rect.top + rect.height
          ) {
            const splitDirection = getLowestCommonSplitDirection(
              layoutRef.current.splitRoot,
              interaction.sourceCameraKey,
              key,
            );
            matched = {
              cameraKey: key,
              splitDirection,
              zone: resolveDropZoneFromPointer(
                localX - rect.left,
                localY - rect.top,
                rect.width,
                rect.height,
                splitDirection,
              ),
            };
            break;
          }
        }
        setDropTarget(matched);
        return;
      }

      if (interaction.kind === "pip-move") {
        const dx = event.clientX - interaction.startX;
        const dy = event.clientY - interaction.startY;
        const dist = Math.hypot(dx, dy);
        if (!interaction.activated && dist < DRAG_ACTIVATION_THRESHOLD_PX) {
          return;
        }
        interaction.activated = true;
        const container = panelRef.current;
        if (!container) {
          return;
        }
        const box = container.getBoundingClientRect();
        const bounds = computePipMovableBounds({
          containerWidth: box.width,
          containerHeight: box.height,
          topOffset,
          pipWidth: interaction.pipWidth,
          pipHeight: interaction.pipHeight,
        });
        const snapped = snapPipPixelPosition(
          interaction.startLeft + dx,
          interaction.startTop + dy,
          bounds,
          event.shiftKey || event.altKey,
        );
        const nextLayout = movePipToPosition(
          layoutRef.current,
          interaction.cameraKey,
          snapped.xPct,
          snapped.yPct,
        );
        if (nextLayout !== layoutRef.current) {
          commitLayout(nextLayout, false);
        }
        return;
      }

      if (interaction.kind === "pip-resize") {
        const containerW = panelSizeRef.current?.width ?? 0;
        if (containerW <= 0) {
          return;
        }
        const isRightEdge =
          interaction.handleCorner === "top-right" ||
          interaction.handleCorner === "bottom-right";
        const deltaX = isRightEdge
          ? event.clientX - interaction.startX
          : interaction.startX - event.clientX;
        const nextWidthPct = (interaction.startWidthPx + deltaX) / containerW;
        const nextLayout = resizePipWidth(
          layoutRef.current,
          interaction.cameraKey,
          nextWidthPct,
        );
        if (nextLayout !== layoutRef.current) {
          commitLayout(nextLayout, false);
        }
      }
    };

    const handlePointerUp = () => {
      const interaction = interactionRef.current;
      if (!interaction) {
        return;
      }
      interactionRef.current = null;
      setActiveDividerId(null);

      if (
        interaction.kind === "divider" ||
        interaction.kind === "pip-resize" ||
        (interaction.kind === "pip-move" && interaction.activated)
      ) {
        if (layoutRef.current !== interaction.startLayout) {
          layoutHistoryRef.current = pushLayoutHistory(
            layoutHistoryRef.current,
            interaction.startLayout,
            layoutRef.current,
          );
        }
        saveWorkspaceLayout(cameraKeys, layoutRef.current);
        return;
      }

      if (interaction.kind === "tile-drag") {
        const target = dropTargetRef.current;
        setDropTarget(null);
        if (interaction.activated && target) {
          const nextSplit = applySplitDrop(
            layoutRef.current.splitRoot,
            interaction.sourceCameraKey,
            target.cameraKey,
            target.zone,
          );
          if (nextSplit !== layoutRef.current.splitRoot) {
            commitLayout({ ...layoutRef.current, splitRoot: nextSplit }, true);
          }
        }
        return;
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [cameraKeys, commitLayout, topOffset]);

  const handleAspectDetected = useCallback(
    (cameraKey: string, aspectRatio: number) => {
      cacheCameraAspectRatio(datasetId, cameraKey, aspectRatio);
      setAspectRevision((prev) => prev + 1);
    },
    [datasetId],
  );

  const handleToggleFocus = useCallback(
    (cameraKey: string) => {
      if (!canManageLayout) return;
      const current = layoutRef.current;
      if (current.mode === "focus" && current.focus.mainCameraKey === cameraKey) {
        commitLayout(exitFocusMode(current), true);
      } else {
        commitLayout(enterFocusMode(current, cameraKey, cameraKeys), true);
      }
    },
    [cameraKeys, canManageLayout, commitLayout],
  );

  const handleToggleSolo = useCallback(
    (cameraKey: string) => {
      if (!canManageLayout) return;
      setSoloCameraKey((prev) => (prev === cameraKey ? null : cameraKey));
    },
    [canManageLayout],
  );

  const handleSwapPipWithMain = useCallback(
    (cameraKey: string) => {
      commitLayout(swapPipWithMain(layoutRef.current, cameraKey), true);
    },
    [commitLayout],
  );

  const handleHidePip = useCallback(
    (cameraKey: string) => {
      commitLayout(hidePipCamera(layoutRef.current, cameraKey), true);
    },
    [commitLayout],
  );

  const handleRestoreCamera = useCallback(
    (cameraKey: string) => {
      commitLayout(restoreHiddenCamera(layoutRef.current, cameraKey), true);
    },
    [commitLayout],
  );

  const handleResetLayout = useCallback(() => {
    clearSavedWorkspaceLayout(cameraKeys);
    setSoloCameraKey(null);
    const width = panelSizeRef.current?.width ?? 1280;
    const height = panelSizeRef.current?.height ?? 720;
    const initialLayout = createInitialWorkspaceLayout(
      cameraKeys,
      width,
      height,
      aspectRatios,
    );
    if (initialLayout !== layoutRef.current) {
      layoutHistoryRef.current = pushLayoutHistory(
        layoutHistoryRef.current,
        layoutRef.current,
        initialLayout,
      );
      layoutRef.current = initialLayout;
    }
    setWorkspaceState({
      comboKey: cameraComboKey,
      layout: initialLayout,
      isCustom: false,
    });
  }, [aspectRatios, cameraComboKey, cameraKeys]);

  const handleDividerPointerDown = useCallback(
    (divider: SplitDividerRect, event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      setActiveDividerId(divider.splitId);
      interactionRef.current = {
        kind: "divider",
        splitId: divider.splitId,
        direction: divider.direction,
        containerOrigin: divider.containerOrigin,
        containerSpan: divider.containerSpan,
        startLayout: layoutRef.current,
      };
    },
    [],
  );

  const handleTileDragStart = useCallback(
    (cameraKey: string, event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      interactionRef.current = {
        kind: "tile-drag",
        sourceCameraKey: cameraKey,
        startX: event.clientX,
        startY: event.clientY,
        activated: false,
      };
    },
    [],
  );

  const handlePipDragStart = useCallback(
    (cameraKey: string, event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const rect = geometryRef.current.rects[cameraKey];
      if (!rect) return;
      interactionRef.current = {
        kind: "pip-move",
        cameraKey,
        startX: event.clientX,
        startY: event.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        pipWidth: rect.width,
        pipHeight: rect.height,
        startLayout: layoutRef.current,
        activated: false,
      };
    },
    [],
  );

  const handlePipActivate = useCallback((cameraKey: string) => {
    setRaisedPipCameraKey(cameraKey);
  }, []);

  const handlePipResizeStart = useCallback(
    (
      cameraKey: string,
      handleCorner: PipCorner,
      event: ReactPointerEvent<HTMLDivElement>,
    ) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const rect = geometryRef.current.rects[cameraKey];
      interactionRef.current = {
        kind: "pip-resize",
        cameraKey,
        handleCorner,
        startX: event.clientX,
        startWidthPx: rect?.width ?? 240,
        startLayout: layoutRef.current,
      };
    },
    [],
  );

  const activeByKey = useMemo(
    () => new Map((activeClip?.cameras ?? []).map((cam) => [cam.camera_key, cam])),
    [activeClip?.cameras],
  );

  const dropTargetRect = dropTarget ? geometry.rects[dropTarget.cameraKey] : undefined;
  const hiddenCameraKeys =
    activeLayoutState.layout.mode === "focus" && !soloCameraKey
      ? activeLayoutState.layout.focus.hiddenCameraKeys
      : [];

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      onPointerDown={() => panelRef.current?.focus({ preventScroll: true })}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-neutral-900 focus:outline-none"
    >
      {canManageLayout && !isLoadingMetadata && (
        <WorkspaceTopBar
          camerasByKey={camerasByKey}
          hiddenCameraKeys={hiddenCameraKeys}
          hasCustomLayout={activeLayoutState.isCustom || soloCameraKey !== null}
          onRestoreCamera={handleRestoreCamera}
          onResetLayout={handleResetLayout}
        />
      )}

      {!isLoadingMetadata && isWaitingForSyncBarrier && (
        <div className="pointer-events-none absolute right-2.5 top-10 z-30 flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
          <Loader2 className="h-3 w-3 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Syncing clip...</span>
        </div>
      )}

      {isLoadingMetadata ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-px bg-neutral-800 sm:grid-cols-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="flex min-h-0 min-w-0 flex-col bg-white dark:bg-neutral-900"
            >
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-zinc-100 px-2.5 dark:border-neutral-800">
                <div className="h-3 w-24 animate-pulse rounded bg-zinc-200 dark:bg-neutral-800" />
                <div className="h-3 w-14 animate-pulse rounded bg-zinc-100 dark:bg-neutral-800" />
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center bg-neutral-900">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-600" />
              </div>
            </div>
          ))}
        </div>
      ) : datasetCameras.length === 0 ? (
        <div className="flex h-full w-full items-center justify-center p-4">
          <div className="rounded-md border border-neutral-800 bg-neutral-900 px-6 py-4 text-xs text-neutral-400">
            No camera streams available for this episode
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          {datasetCameras.map((camInfo) => {
            const activeCam = activeByKey.get(camInfo.key);
            const streamUrl = activeCam
              ? buildVersionedStreamUrl(activeCam.stream_url, cacheVersion)
              : "";
            const previewTimestamp = activeCam ? activeCam.from_timestamp : 0;
            const previewFrameUrl = activeCam
              ? buildPreviewFrameUrl(activeCam.stream_url, previewTimestamp, cacheVersion)
              : "";
            const rect = geometry.rects[camInfo.key];
            const isVisible = Boolean(rect?.visible && rect.width > 0 && rect.height > 0);

            return (
              <div
                key={`${datasetId}:${camInfo.key}`}
                style={
                  isVisible && rect
                    ? {
                        left: `${rect.left}px`,
                        top: `${rect.top}px`,
                        width: `${rect.width}px`,
                        height: `${rect.height}px`,
                        zIndex:
                          rect.role === "pip" && raisedPipCameraKey === camInfo.key
                            ? rect.zIndex + 1
                            : rect.zIndex,
                      }
                    : {
                        left: 0,
                        top: `${topOffset}px`,
                        width: 0,
                        height: 0,
                        zIndex: 0,
                      }
                }
                className={
                  isVisible
                    ? "absolute overflow-hidden"
                    : "pointer-events-none invisible absolute overflow-hidden"
                }
              >
                <CameraVideoTile
                  cameraInfo={camInfo}
                  streamUrl={streamUrl}
                  previewFrameUrl={previewFrameUrl}
                  previewTimestamp={previewTimestamp}
                  cacheVersion={cacheVersion}
                  role={rect?.role ?? "split"}
                  canManageLayout={canManageLayout}
                  pipCorner={rect?.corner}
                  playbackStore={playbackStore}
                  spritePreviewStore={spritePreviewStore}
                  onDragStart={handleTileDragStart}
                  onToggleFocus={handleToggleFocus}
                  onToggleSolo={handleToggleSolo}
                  onSwapPipWithMain={handleSwapPipWithMain}
                  onHidePip={handleHidePip}
                  onPipActivate={handlePipActivate}
                  onPipDragStart={handlePipDragStart}
                  onPipResizeStart={handlePipResizeStart}
                  onAspectDetected={handleAspectDetected}
                />
              </div>
            );
          })}

          {canManageLayout && !soloCameraKey && activeLayoutState.layout.mode === "split" && (
            <SplitDividerLayer
              dividers={geometry.dividers}
              activeSplitId={activeDividerId}
              onDividerPointerDown={handleDividerPointerDown}
            />
          )}

          {dropTarget && dropTargetRect && (
            <DropZoneOverlay
              targetRect={dropTargetRect}
              activeZone={dropTarget.zone}
              splitDirection={dropTarget.splitDirection}
            />
          )}
        </div>
      )}
    </div>
  );
}

export const CameraGrid = memo(CameraGridInner);
CameraGrid.displayName = "CameraGrid";
