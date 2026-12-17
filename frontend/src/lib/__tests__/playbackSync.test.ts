import { describe, expect, it, vi } from "vitest";
import {
  areCamerasSettled,
  evaluatePlaybackTick,
  requestClipVideosSeek,
  seekMatchingShardCameras,
} from "@/lib/playbackSync";
import type { RegisteredVideoHandle } from "@/lib/playbackTypes";
import type { EpisodeDetail, ResolvedClip } from "@/types/rovon";

function makeHandle(opts: {
  src?: string;
  readyState?: number;
  currentTime?: number;
  seeking?: boolean;
  ended?: boolean;
  pendingSeek?: boolean;
}): RegisteredVideoHandle {
  const video = {
    readyState: opts.readyState ?? 4,
    currentTime: opts.currentTime ?? 0,
    seeking: opts.seeking ?? false,
    ended: opts.ended ?? false,
    getAttribute: (attr: string) => (attr === "src" ? (opts.src ?? null) : null),
  } as unknown as HTMLVideoElement;
  return {
    video,
    requestSeek: vi.fn(),
    hasPendingSeek: () => opts.pendingSeek ?? false,
    clearPendingSeek: vi.fn(),
  };
}

function makeClip(overrides: Partial<ResolvedClip> = {}): ResolvedClip {
  return {
    clip_index: 0,
    source_episode_id: "src-1",
    source_episode_index: 0,
    source_total_frames: 30,
    start_frame: 0,
    end_frame: 29,
    frame_count: 30,
    timeline_start_frame: 0,
    timeline_end_frame: 29,
    fps: 30,
    chunk_index: 0,
    file_index: 0,
    from_timestamp: 0,
    to_timestamp: 1.0,
    cameras: [
      {
        camera_key: "cam_main",
        label: "Main",
        chunk_index: 0,
        file_index: 0,
        relative_path: "videos/cam_main/chunk-000/file-000.mp4",
        stream_url: "/api/datasets/ds/videos/cam_main/0/0",
        from_timestamp: 0,
        to_timestamp: 1.0,
        source_from_timestamp: 0,
        source_to_timestamp: 1.0,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
      },
      {
        camera_key: "cam_wrist",
        label: "Wrist",
        chunk_index: 0,
        file_index: 0,
        relative_path: "videos/cam_wrist/chunk-000/file-000.mp4",
        stream_url: "/api/datasets/ds/videos/cam_wrist/0/0",
        from_timestamp: 10.0,
        to_timestamp: 11.0,
        source_from_timestamp: 10.0,
        source_to_timestamp: 11.0,
        width: 640,
        height: 480,
        fps: 30,
        codec: "h264",
      },
    ],
    ...overrides,
  };
}

describe("playbackSync", () => {
  it("clamps local frames when seeking clip cameras and checks shard matching", () => {
    const clip = makeClip();
    const hMain = makeHandle({ src: "/api/datasets/ds/videos/cam_main/0/0?v=2", readyState: 4 });
    const hWrist = makeHandle({ src: "/api/datasets/ds/videos/cam_wrist/0/0?v=999", readyState: 0 });
    const handles = new Map<string, RegisteredVideoHandle>([
      ["cam_main", hMain],
      ["cam_wrist", hWrist],
    ]);

    requestClipVideosSeek(handles, clip, 999);
    // Clamped to frame 29 (~0.967s)
    expect(vi.mocked(hMain.requestSeek).mock.calls[0][0]).toBeCloseTo(29 / 30, 2);
    // cam_wrist has readyState 0 < VIDEO_READY_STATE_METADATA
    expect(hWrist.requestSeek).not.toHaveBeenCalled();

    vi.mocked(hMain.requestSeek).mockClear();
    seekMatchingShardCameras(handles, 2, clip, -5);
    expect(vi.mocked(hMain.requestSeek).mock.calls[0][0]).toBeCloseTo(0, 2);
    expect(hWrist.requestSeek).not.toHaveBeenCalled();
  });

  it("checks camera settlement status", () => {
    const clip = makeClip();
    const hMain = makeHandle({ src: "/api/datasets/ds/videos/cam_main/0/0?v=1", readyState: 4 });
    const hWrist = makeHandle({
      src: "/api/datasets/ds/videos/cam_wrist/0/0?v=1",
      readyState: 4,
      seeking: true,
    });
    const handles = new Map([
      ["cam_main", hMain],
      ["cam_wrist", hWrist],
    ]);
    const elements = new Map([
      ["cam_main", hMain.video],
      ["cam_wrist", hWrist.video],
    ]);
    expect(areCamerasSettled(handles, elements, 1, clip)).toBe(false);

    (hWrist.video as { seeking: boolean }).seeking = false;
    expect(areCamerasSettled(handles, elements, 1, clip)).toBe(true);
  });

  it("evaluates playback tick drift correction and clip/episode transitions", () => {
    const clip0 = makeClip({ clip_index: 0, timeline_start_frame: 0, frame_count: 30 });
    const clip1Same = makeClip({
      clip_index: 1,
      timeline_start_frame: 30,
      timeline_end_frame: 59,
      frame_count: 30,
    });
    const episode = {
      id: "ep-1",
      length: 60,
      clips: [clip0, clip1Same],
    } as unknown as EpisodeDetail;

    const hMain = makeHandle({ currentTime: 0.5, readyState: 4 });
    // Secondary camera drifted far from expected 10.5s
    const hWrist = makeHandle({ currentTime: 10.9, readyState: 4 });
    const handles = new Map([
      ["cam_main", hMain],
      ["cam_wrist", hWrist],
    ]);
    const elements = new Map([
      ["cam_main", hMain.video],
      ["cam_wrist", hWrist.video],
    ]);

    const tick = evaluatePlaybackTick(episode, 0, handles, elements);
    expect(tick).toEqual({ kind: "continue", currentFrame: 15 });
    expect(hWrist.requestSeek).toHaveBeenCalledWith(10.5);

    // Master reaches end of clip 0 -> transitions to same_shard_next
    (hMain.video as { currentTime: number }).currentTime = 1.0;
    expect(evaluatePlaybackTick(episode, 0, handles, elements)).toEqual({
      kind: "same_shard_next",
      nextClipIndex: 1,
      currentFrame: 30,
      nextClip: clip1Same,
    });

    // Different stream on clip 1 -> sync_barrier_next
    clip1Same.cameras[0].stream_url = "/api/datasets/ds/videos/cam_main/0/1";
    expect(evaluatePlaybackTick(episode, 0, handles, elements)).toEqual({
      kind: "sync_barrier_next",
      nextClipIndex: 1,
      currentFrame: 30,
    });

    // Last clip ends -> ended
    expect(evaluatePlaybackTick(episode, 1, handles, elements)).toEqual({
      kind: "ended",
      currentFrame: 59,
      activeClip: clip1Same,
    });
  });
});
