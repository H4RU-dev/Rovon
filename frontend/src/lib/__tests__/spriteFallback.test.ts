import { afterEach, describe, expect, it, vi } from "vitest";
import {
  drawSourceLetterboxedOnCanvas,
  drawSpriteSlotOnCanvas,
  FallbackScrubController,
  SPRITE_COLUMNS,
  SPRITE_TILE_HEIGHT,
  SPRITE_TILE_WIDTH,
} from "@/lib/spriteFallback";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createMockCanvas(width = 320, height = 180) {
  const ctx = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: "",
  };
  const canvas = {
    width,
    height,
    style: { opacity: "0" },
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx };
}

describe("spriteFallback", () => {
  it("computes 10x10 sprite grid tile coordinates and draws onto canvas", () => {
    const { canvas, ctx } = createMockCanvas(240, 135);
    const img = {
      naturalWidth: SPRITE_COLUMNS * SPRITE_TILE_WIDTH,
      naturalHeight: SPRITE_COLUMNS * SPRITE_TILE_HEIGHT,
    } as HTMLImageElement;

    // Slot 23 => row 2, col 3 => sx = 720, sy = 270
    const ok = drawSpriteSlotOnCanvas(canvas, { width: 640, height: 360 }, img, 23);
    expect(ok).toBe(true);
    expect(canvas.style.opacity).toBe("1");
    expect(ctx.drawImage).toHaveBeenCalledWith(
      img,
      3 * SPRITE_TILE_WIDTH,
      2 * SPRITE_TILE_HEIGHT,
      SPRITE_TILE_WIDTH,
      SPRITE_TILE_HEIGHT,
      0,
      0,
      240,
      135,
    );

    // Out-of-bounds slot returns false without drawing
    ctx.drawImage.mockClear();
    expect(drawSpriteSlotOnCanvas(canvas, undefined, img, 100)).toBe(false);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("draws letterboxed fallback frames and ignores zero-sized sources", () => {
    const { canvas, ctx } = createMockCanvas(200, 100);
    const source = {} as CanvasImageSource;

    drawSourceLetterboxedOnCanvas(canvas, source, 0, 100);
    expect(ctx.drawImage).not.toHaveBeenCalled();

    drawSourceLetterboxedOnCanvas(canvas, source, 100, 100);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 200, 100);
    expect(ctx.drawImage).toHaveBeenCalledWith(source, 50, 0, 100, 100);
    expect(canvas.style.opacity).toBe("1");
  });

  it("schedules fallback fetch and paints canvas when active", async () => {
    const { canvas, ctx } = createMockCanvas(240, 135);
    const canvases = new Map<string, HTMLCanvasElement>([["cam_0", canvas]]);
    const bitmap = { width: 240, height: 135, close: vi.fn() };

    vi.stubGlobal("window", {
      setTimeout: vi.fn((fn: () => void) => {
        fn();
        return 1;
      }),
      clearTimeout: vi.fn(),
    });
    vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 })),
    );

    const controller = new FallbackScrubController({
      canvases,
      getLifecycleEpoch: () => 1,
      getScrubSessionId: () => 1,
      isScrubbingActive: () => true,
    });

    controller.schedule(
      "ds-1",
      [
        {
          key: "cam_0",
          label: "cam_0",
          width: 240,
          height: 135,
          fps: 30,
          codec: "h264",
          pix_fmt: "yuv420p",
          is_depth_map: false,
        },
      ],
      "ep-1",
      3,
    );
    await new Promise((r) => setTimeout(r, 15));

    expect(ctx.drawImage).toHaveBeenCalled();
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    controller.reset();
  });
});
