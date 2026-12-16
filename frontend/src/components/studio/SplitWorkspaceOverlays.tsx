import { RotateCcw } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { formatMessage, useLocale } from "@/lib/i18n";
import type {
  ComputedCameraRect,
  DropZone,
  SplitDividerRect,
} from "@/lib/videoWorkspaceLayout";
import type { CameraInfo } from "@/types/rovon";

export const WORKSPACE_TOP_BAR_HEIGHT_PX = 32;

const DROP_ZONE_CENTER_WIDTH_RATIO = 0.4;
const DROP_ZONE_EDGE_HEIGHT_RATIO = 0.18;
const DROP_ZONE_CENTER_START_RATIO = (1 - DROP_ZONE_CENTER_WIDTH_RATIO) / 2;
const DROP_ZONE_CENTER_END_RATIO = 1 - DROP_ZONE_CENTER_START_RATIO;
const DROP_ZONE_SIDE_WIDTH_RATIO = 0.18;
const DROP_ZONE_SIDE_HEIGHT_RATIO = 0.4;
const DROP_ZONE_SIDE_START_RATIO = (1 - DROP_ZONE_SIDE_HEIGHT_RATIO) / 2;
const DROP_ZONE_SIDE_END_RATIO = 1 - DROP_ZONE_SIDE_START_RATIO;
const DROP_ZONE_SWAP_CLIP_PATH = `polygon(
  0 0,
  ${DROP_ZONE_CENTER_START_RATIO * 100}% 0,
  ${DROP_ZONE_CENTER_START_RATIO * 100}% ${DROP_ZONE_EDGE_HEIGHT_RATIO * 100}%,
  ${DROP_ZONE_CENTER_END_RATIO * 100}% ${DROP_ZONE_EDGE_HEIGHT_RATIO * 100}%,
  ${DROP_ZONE_CENTER_END_RATIO * 100}% 0,
  100% 0,
  100% ${DROP_ZONE_SIDE_START_RATIO * 100}%,
  ${(1 - DROP_ZONE_SIDE_WIDTH_RATIO) * 100}% ${DROP_ZONE_SIDE_START_RATIO * 100}%,
  ${(1 - DROP_ZONE_SIDE_WIDTH_RATIO) * 100}% ${DROP_ZONE_SIDE_END_RATIO * 100}%,
  100% ${DROP_ZONE_SIDE_END_RATIO * 100}%,
  100% 100%,
  ${DROP_ZONE_CENTER_END_RATIO * 100}% 100%,
  ${DROP_ZONE_CENTER_END_RATIO * 100}% ${(1 - DROP_ZONE_EDGE_HEIGHT_RATIO) * 100}%,
  ${DROP_ZONE_CENTER_START_RATIO * 100}% ${(1 - DROP_ZONE_EDGE_HEIGHT_RATIO) * 100}%,
  ${DROP_ZONE_CENTER_START_RATIO * 100}% 100%,
  0 100%,
  0 ${DROP_ZONE_SIDE_END_RATIO * 100}%,
  ${DROP_ZONE_SIDE_WIDTH_RATIO * 100}% ${DROP_ZONE_SIDE_END_RATIO * 100}%,
  ${DROP_ZONE_SIDE_WIDTH_RATIO * 100}% ${DROP_ZONE_SIDE_START_RATIO * 100}%,
  0 ${DROP_ZONE_SIDE_START_RATIO * 100}%
)`;

export function resolveDropZoneFromPointer(
  localX: number,
  localY: number,
  width: number,
  height: number,
): DropZone {
  if (width <= 0 || height <= 0) {
    return "center";
  }
  const nx = localX / width;
  const ny = localY / height;
  const isCenterColumn =
    nx >= DROP_ZONE_CENTER_START_RATIO && nx <= DROP_ZONE_CENTER_END_RATIO;
  const isCenterRow =
    ny >= DROP_ZONE_SIDE_START_RATIO && ny <= DROP_ZONE_SIDE_END_RATIO;
  if (isCenterColumn && ny < DROP_ZONE_EDGE_HEIGHT_RATIO) return "top";
  if (isCenterColumn && ny > 1 - DROP_ZONE_EDGE_HEIGHT_RATIO) return "bottom";
  if (isCenterRow && nx < DROP_ZONE_SIDE_WIDTH_RATIO) return "left";
  if (isCenterRow && nx > 1 - DROP_ZONE_SIDE_WIDTH_RATIO) return "right";
  return "center";
}

function getDropHighlightStyle(
  zone: DropZone,
  rect: ComputedCameraRect,
): { left: number; top: number; width: number; height: number; clipPath?: string } {
  switch (zone) {
    case "left":
      return {
        left: rect.left,
        top: rect.top + rect.height * DROP_ZONE_SIDE_START_RATIO,
        width: rect.width * DROP_ZONE_SIDE_WIDTH_RATIO,
        height: rect.height * DROP_ZONE_SIDE_HEIGHT_RATIO,
      };
    case "right":
      return {
        left: rect.left + rect.width * (1 - DROP_ZONE_SIDE_WIDTH_RATIO),
        top: rect.top + rect.height * DROP_ZONE_SIDE_START_RATIO,
        width: rect.width * DROP_ZONE_SIDE_WIDTH_RATIO,
        height: rect.height * DROP_ZONE_SIDE_HEIGHT_RATIO,
      };
    case "top":
      return {
        left: rect.left + rect.width * DROP_ZONE_CENTER_START_RATIO,
        top: rect.top,
        width: rect.width * DROP_ZONE_CENTER_WIDTH_RATIO,
        height: rect.height * DROP_ZONE_EDGE_HEIGHT_RATIO,
      };
    case "bottom":
      return {
        left: rect.left + rect.width * DROP_ZONE_CENTER_START_RATIO,
        top: rect.top + rect.height * (1 - DROP_ZONE_EDGE_HEIGHT_RATIO),
        width: rect.width * DROP_ZONE_CENTER_WIDTH_RATIO,
        height: rect.height * DROP_ZONE_EDGE_HEIGHT_RATIO,
      };
    case "center":
      return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        clipPath: DROP_ZONE_SWAP_CLIP_PATH,
      };
  }
}

interface WorkspaceTopBarProps {
  camerasByKey: ReadonlyMap<string, CameraInfo>;
  hiddenCameraKeys: readonly string[];
  hasCustomLayout: boolean;
  onRestoreCamera: (cameraKey: string) => void;
  onResetLayout: () => void;
}

export function WorkspaceTopBar({
  camerasByKey,
  hiddenCameraKeys,
  hasCustomLayout,
  onRestoreCamera,
  onResetLayout,
}: WorkspaceTopBarProps) {
  const { messages } = useLocale();
  const vw = messages.studio.videoWorkspace;

  return (
    <div
      className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 bg-white px-2.5 dark:border-neutral-800 dark:bg-neutral-900"
      style={{ height: `${WORKSPACE_TOP_BAR_HEIGHT_PX}px` }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {hiddenCameraKeys.map((key) => {
          const cam = camerasByKey.get(key);
          const label = cam?.label || key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onRestoreCamera(key)}
              className="inline-flex h-5 shrink-0 items-center rounded border border-zinc-200 bg-zinc-50 px-1.5 font-mono text-[11px] font-medium text-zinc-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:border-blue-700 dark:hover:bg-blue-950/60 dark:hover:text-blue-300"
            >
              {formatMessage(vw.restoreCameraLabel, { name: label })}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={!hasCustomLayout}
        onClick={onResetLayout}
        title={vw.resetLayoutTooltip}
        aria-label={vw.resetLayoutButton}
        className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:disabled:hover:bg-neutral-900"
      >
        <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
        <span>{vw.resetLayoutButton}</span>
      </button>
    </div>
  );
}

interface SplitDividerLayerProps {
  dividers: readonly SplitDividerRect[];
  activeSplitId: string | null;
  onDividerPointerDown: (
    divider: SplitDividerRect,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => void;
}

export function SplitDividerLayer({
  dividers,
  activeSplitId,
  onDividerPointerDown,
}: SplitDividerLayerProps) {
  return (
    <>
      {dividers.map((divider) => {
        const isActive = activeSplitId === divider.splitId;
        const isHoriz = divider.direction === "horizontal";
        return (
          <div
            key={divider.splitId}
            role="separator"
            aria-orientation={isHoriz ? "vertical" : "horizontal"}
            data-split-divider={divider.splitId}
            onPointerDown={(event) => onDividerPointerDown(divider, event)}
            style={{
              left: `${divider.x}px`,
              top: `${divider.y}px`,
              width: `${divider.width}px`,
              height: `${divider.height}px`,
            }}
            className={`group/div absolute z-10 flex items-center justify-center ${
              isHoriz ? "cursor-col-resize" : "cursor-row-resize"
            }`}
          >
            <div
              className={`transition-colors duration-100 ${
                isHoriz ? "h-full w-0.5" : "h-0.5 w-full"
              } ${
                isActive
                  ? "bg-blue-500"
                  : "bg-transparent group-hover/div:bg-blue-500/80"
              }`}
            />
          </div>
        );
      })}
    </>
  );
}

interface DropZoneOverlayProps {
  targetRect: ComputedCameraRect;
  activeZone: DropZone;
}

export function DropZoneOverlay({ targetRect, activeZone }: DropZoneOverlayProps) {
  const { messages } = useLocale();
  const vw = messages.studio.videoWorkspace;
  const highlight = getDropHighlightStyle(activeZone, targetRect);
  const labelMap: Record<DropZone, string> = {
    center: vw.dropZoneCenter,
    left: vw.dropZoneLeft,
    right: vw.dropZoneRight,
    top: vw.dropZoneTop,
    bottom: vw.dropZoneBottom,
  };

  return (
    <div
      data-drop-zone-overlay={activeZone}
      style={{
        left: `${highlight.left}px`,
        top: `${highlight.top}px`,
        width: `${highlight.width}px`,
        height: `${highlight.height}px`,
        clipPath: highlight.clipPath,
      }}
      className={`pointer-events-none absolute z-30 flex items-center justify-center border-2 border-blue-500 bg-blue-500/20 transition-all duration-75 ${
        activeZone === "center" ? "" : "rounded"
      }`}
    >
      <span className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">
        {labelMap[activeZone]}
      </span>
    </div>
  );
}
