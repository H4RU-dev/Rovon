import { Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { applyAutoplayVideoAttributes, buildEpisodeFastFrameUrl } from "@/lib/clipPlayback";
import {
  type EpisodePreviewSegment,
  HOVER_PREVIEW_DEBOUNCE_MS,
  loadEpisodePreviewSegments,
  PREVIEW_PLAYBACK_RATE,
  THUMBNAIL_MAX_WIDTH,
} from "@/lib/episodeHoverPreview";

interface EpisodeThumbnailPreviewProps {
  episodeId: string;
  episodeIndex: number;
  episodeVersion?: number;
  primaryCameraKey: string | null;
  cacheVersion: number;
  isHovered: boolean;
  isDeleted: boolean;
  canEdit: boolean;
  isCheckedForMerge: boolean;
  isMutating: boolean;
  onToggleMergeId: (episodeId: string) => void;
}

const SEGMENT_LOOP_EPSILON_S = 0.04;

export function EpisodeThumbnailPreview({
  episodeId,
  episodeIndex,
  episodeVersion,
  primaryCameraKey,
  cacheVersion,
  isHovered,
  isDeleted,
  canEdit,
  isCheckedForMerge,
  isMutating,
  onToggleMergeId,
}: EpisodeThumbnailPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [segments, setSegments] = useState<EpisodePreviewSegment[]>([]);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [isVideoReady, setIsVideoReady] = useState(false);

  const thumbnailUrl = primaryCameraKey
    ? buildEpisodeFastFrameUrl(episodeId, primaryCameraKey, cacheVersion, THUMBNAIL_MAX_WIDTH)
    : "";

  // Reset image error state when the episode or camera/cache version changes.
  useEffect(() => {
    setImgFailed(false);
  }, [thumbnailUrl]);

  // Debounce hover video metadata fetch and release video state immediately on hover exit.
  useEffect(() => {
    if (!isHovered || !primaryCameraKey) {
      setSegments([]);
      setSegmentIndex(0);
      setIsVideoReady(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void loadEpisodePreviewSegments(episodeId, episodeVersion, primaryCameraKey).then((loaded) => {
        if (cancelled) return;
        setSegments(loaded);
        setSegmentIndex(0);
        setIsVideoReady(false);
      });
    }, HOVER_PREVIEW_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [episodeId, episodeVersion, isHovered, primaryCameraKey]);

  const activeSegment = segments[segmentIndex] ?? null;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSegment) return;

    applyAutoplayVideoAttributes(video);
    video.playbackRate = PREVIEW_PLAYBACK_RATE;

    const startPlaybackAtSegment = () => {
      video.playbackRate = PREVIEW_PLAYBACK_RATE;
      if (Math.abs(video.currentTime - activeSegment.fromTimestamp) > 0.15) {
        try {
          video.currentTime = activeSegment.fromTimestamp;
        } catch {
          // Ignore seek errors before metadata is ready.
        }
      }
      const playPromise = video.play();
      if (playPromise !== undefined) {
        void playPromise.catch(() => {
          // Ignore AbortError/NotAllowedError on rapid hover transitions or headless environments.
        });
      }
    };

    if (video.readyState >= 1) {
      startPlaybackAtSegment();
    }

    const handleLoadedMetadata = () => startPlaybackAtSegment();
    const handleCanPlay = () => {
      video.playbackRate = PREVIEW_PLAYBACK_RATE;
      if (video.paused) {
        const playPromise = video.play();
        if (playPromise !== undefined) {
          void playPromise.catch(() => {});
        }
      }
    };
    const handlePlaying = () => {
      setIsVideoReady(true);
    };
    const advanceOrLoop = () => {
      if (segments.length > 1) {
        setSegmentIndex((prev) => (prev + 1) % segments.length);
        return;
      }
      try {
        video.currentTime = activeSegment.fromTimestamp;
        if (video.paused) {
          const playPromise = video.play();
          if (playPromise !== undefined) {
            void playPromise.catch(() => {});
          }
        }
      } catch {
        // Ignore seek errors during teardown.
      }
    };
    const handleTimeUpdate = () => {
      if (
        activeSegment.toTimestamp > activeSegment.fromTimestamp &&
        video.currentTime >= activeSegment.toTimestamp - SEGMENT_LOOP_EPSILON_S
      ) {
        advanceOrLoop();
      }
    };
    const handleEnded = () => advanceOrLoop();

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("playing", handlePlaying);
    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("ended", handleEnded);

    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("ended", handleEnded);
    };
  }, [activeSegment, segments.length]);

  const checkboxVisibilityClass = isCheckedForMerge
    ? "opacity-90"
    : "opacity-40 group-hover:opacity-75 group-focus-within:opacity-75 hover:!opacity-90";

  return (
    <div
      className={`relative h-10 w-14 shrink-0 overflow-hidden rounded border border-neutral-200 bg-neutral-100 dark:border-neutral-700/80 dark:bg-neutral-800 ${
        isDeleted ? "opacity-60" : ""
      }`}
    >
      {thumbnailUrl && !imgFailed ? (
        <img
          src={thumbnailUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-neutral-400 dark:text-neutral-500">
          <Video className="h-4 w-4" strokeWidth={1.75} />
        </div>
      )}

      {isHovered && activeSegment && (
        <video
          key={`${activeSegment.streamUrl}:${segmentIndex}`}
          ref={videoRef}
          src={activeSegment.streamUrl}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
            isVideoReady ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {isHovered && isVideoReady && (
        <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 py-px font-mono text-[9px] font-semibold leading-none text-white">
          {PREVIEW_PLAYBACK_RATE}×
        </span>
      )}

      {canEdit && (
        <div
          onClick={(event) => event.stopPropagation()}
          className={`absolute top-0.5 left-0.5 z-10 transition-opacity duration-150 ${checkboxVisibilityClass}`}
        >
          <label
            title="Select for merge"
            className="flex cursor-pointer select-none items-center justify-center rounded p-0.5"
          >
            <Checkbox
              checked={isCheckedForMerge}
              disabled={isMutating}
              aria-label={`Select episode ${episodeIndex} for merge`}
              onCheckedChange={() => onToggleMergeId(episodeId)}
              className="border-neutral-400/70 bg-white/50 shadow-xs backdrop-blur-[1px] group-hover:border-neutral-500/80 dark:border-neutral-500/70 dark:bg-neutral-900/50 dark:group-hover:border-neutral-400/80"
            />
          </label>
        </div>
      )}
    </div>
  );
}
