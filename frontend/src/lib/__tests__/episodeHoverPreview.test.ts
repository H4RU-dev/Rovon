import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as datasetsApi from "@/lib/api/datasets";
import {
  buildEpisodePreviewCacheKey,
  clearEpisodePreviewCache,
  extractPreviewSegments,
  loadEpisodePreviewSegments,
  PREVIEW_PLAYBACK_RATE,
  resolvePrimaryPreviewCameraKey,
} from "@/lib/episodeHoverPreview";
import type { CameraInfo, EpisodeDetail } from "@/types/rovon";

function makeCamera(overrides: Partial<CameraInfo> = {}): CameraInfo {
  return {
    key: "observation.images.top",
    label: "top",
    width: 640,
    height: 480,
    fps: 30,
    codec: "h264",
    pix_fmt: "yuv420p",
    is_depth_map: false,
    ...overrides,
  };
}

function makeEpisodeDetail(overrides: Partial<EpisodeDetail> = {}): EpisodeDetail {
  return {
    id: "ep-1",
    dataset_id: "ds-1",
    version: 1,
    display_order: 0,
    episode_index: 0,
    robot_type: "so101",
    fps: 30,
    length: 90,
    duration_s: 3.0,
    tasks: ["pick"],
    task_summary: "pick",
    is_deleted: false,
    clips: [
      {
        clip_index: 0,
        source_episode_id: "src-1",
        source_episode_index: 0,
        source_total_frames: 90,
        start_frame: 10,
        end_frame: 80,
        frame_count: 71,
        timeline_start_frame: 0,
        timeline_end_frame: 70,
        fps: 30,
        chunk_index: 0,
        file_index: 0,
        from_timestamp: 1.5,
        to_timestamp: 3.867,
        cameras: [
          {
            camera_key: "observation.images.top",
            label: "top",
            chunk_index: 0,
            file_index: 0,
            relative_path: "videos/top/0.mp4",
            from_timestamp: 1.5,
            to_timestamp: 3.867,
            source_from_timestamp: 1.167,
            source_to_timestamp: 4.167,
            width: 640,
            height: 480,
            fps: 30,
            codec: "h264",
            stream_url: "/api/datasets/ds-1/videos/observation.images.top/0/0",
          },
        ],
      },
    ],
    clip_boundaries: [],
    is_trimmed: true,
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

describe("episodeHoverPreview", () => {
  beforeEach(() => {
    clearEpisodePreviewCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses 4x playback rate for hover previews", () => {
    expect(PREVIEW_PLAYBACK_RATE).toBe(4);
  });

  it("prefers the first non-depth camera and falls back to the first camera", () => {
    expect(resolvePrimaryPreviewCameraKey([])).toBeNull();
    expect(
      resolvePrimaryPreviewCameraKey([
        makeCamera({ key: "depth", is_depth_map: true }),
        makeCamera({ key: "wrist", is_depth_map: false }),
      ]),
    ).toBe("wrist");
    expect(
      resolvePrimaryPreviewCameraKey([makeCamera({ key: "depth_only", is_depth_map: true })]),
    ).toBe("depth_only");
  });

  it("builds version-aware cache keys", () => {
    expect(buildEpisodePreviewCacheKey("ep-1", 3, "top")).toBe("ep-1:3:top");
    expect(buildEpisodePreviewCacheKey("ep-1", undefined, "top")).toBe("ep-1:0:top");
  });

  it("extracts trimmed clip segments for the target camera", () => {
    const detail = makeEpisodeDetail();
    const segments = extractPreviewSegments(detail, "observation.images.top");
    expect(segments).toHaveLength(1);
    expect(segments[0]?.streamUrl).toMatch(/\/api\/datasets\/ds-1\/videos\/observation\.images\.top\/0\/0$/);
    expect(segments[0]?.fromTimestamp).toBe(1.5);
    expect(segments[0]?.toTimestamp).toBe(3.867);
    expect(extractPreviewSegments(detail, "missing_cam")).toEqual([]);
  });

  it("caches loaded segments per version and deduplicates inflight requests", async () => {
    const spy = vi
      .spyOn(datasetsApi, "fetchEpisodeDetail")
      .mockResolvedValue(makeEpisodeDetail({ version: 2 }));

    const [first, second] = await Promise.all([
      loadEpisodePreviewSegments("ep-1", 2, "observation.images.top"),
      loadEpisodePreviewSegments("ep-1", 2, "observation.images.top"),
    ]);
    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(spy).toHaveBeenCalledTimes(1);

    const third = await loadEpisodePreviewSegments("ep-1", 2, "observation.images.top");
    expect(third).toEqual(first);
    expect(spy).toHaveBeenCalledTimes(1);

    // Version bump invalidates the cached segments.
    await loadEpisodePreviewSegments("ep-1", 3, "observation.images.top");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("returns an empty list on fetch failure without poisoning subsequent retries", async () => {
    const spy = vi
      .spyOn(datasetsApi, "fetchEpisodeDetail")
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce(makeEpisodeDetail({ version: 1 }));

    expect(await loadEpisodePreviewSegments("ep-1", 1, "observation.images.top")).toEqual([]);
    expect(await loadEpisodePreviewSegments("ep-1", 1, "observation.images.top")).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
