import { getVideoStreamUrl } from "@/lib/api";
import { fetchEpisodeDetail } from "@/lib/api/datasets";
import { LruCache } from "@/lib/lruCache";
import type { CameraInfo, EpisodeDetail } from "@/types/rovon";

export const PREVIEW_PLAYBACK_RATE = 4;
export const HOVER_PREVIEW_DEBOUNCE_MS = 80;
export const THUMBNAIL_MAX_WIDTH = 160;

const PREVIEW_CACHE_CAPACITY = 120;

export interface EpisodePreviewSegment {
  streamUrl: string;
  fromTimestamp: number;
  toTimestamp: number;
}

/**
 * Pick the representative camera key for sidebar episode thumbnails and hover previews.
 * Prefers the first non-depth RGB camera, falling back to the first camera if all are depth maps.
 */
export function resolvePrimaryPreviewCameraKey(cameras: CameraInfo[]): string | null {
  if (cameras.length === 0) return null;
  const rgbCamera = cameras.find((cam) => !cam.is_depth_map);
  return (rgbCamera ?? cameras[0])?.key ?? null;
}

/**
 * Build a version-aware cache key so episode edits (trim/split/merge) invalidate stale clips.
 */
export function buildEpisodePreviewCacheKey(
  episodeId: string,
  version: number | undefined,
  cameraKey: string,
): string {
  return `${episodeId}:${version ?? 0}:${cameraKey}`;
}

/**
 * Extract ordered playable segments for `cameraKey` from an `EpisodeDetail` payload.
 */
export function extractPreviewSegments(
  detail: EpisodeDetail,
  cameraKey: string,
): EpisodePreviewSegment[] {
  if (!cameraKey || detail.clips.length === 0) return [];
  const segments: EpisodePreviewSegment[] = [];

  for (const clip of detail.clips) {
    const cam = clip.cameras.find((c) => c.camera_key === cameraKey);
    if (!cam || !cam.stream_url) continue;
    const fromTimestamp = Number.isFinite(cam.from_timestamp) && cam.from_timestamp > 0
      ? cam.from_timestamp
      : 0;
    const rawTo = Number.isFinite(cam.to_timestamp) ? cam.to_timestamp : 0;
    const toTimestamp = rawTo > fromTimestamp ? rawTo : fromTimestamp;
    segments.push({
      streamUrl: getVideoStreamUrl(cam.stream_url),
      fromTimestamp,
      toTimestamp,
    });
  }

  return segments;
}

const previewSegmentsCache = new LruCache<string, EpisodePreviewSegment[]>(PREVIEW_CACHE_CAPACITY);
const inflightSegmentLoads = new Map<string, Promise<EpisodePreviewSegment[]>>();

/**
 * Resolve and cache playable preview segments for an episode's representative camera.
 */
export async function loadEpisodePreviewSegments(
  episodeId: string,
  version: number | undefined,
  cameraKey: string,
): Promise<EpisodePreviewSegment[]> {
  if (!episodeId || !cameraKey) return [];
  const cacheKey = buildEpisodePreviewCacheKey(episodeId, version, cameraKey);
  const cached = previewSegmentsCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const inflight = inflightSegmentLoads.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const promise = fetchEpisodeDetail(episodeId)
    .then((detail) => {
      const segments = extractPreviewSegments(detail, cameraKey);
      previewSegmentsCache.set(cacheKey, segments);
      return segments;
    })
    .catch(() => [])
    .finally(() => {
      inflightSegmentLoads.delete(cacheKey);
    });

  inflightSegmentLoads.set(cacheKey, promise);
  return promise;
}

export function clearEpisodePreviewCache(): void {
  previewSegmentsCache.clear();
  inflightSegmentLoads.clear();
}
