import { describe, expect, it } from "vitest";
import { resolveDropZoneFromPointer } from "@/components/studio/SplitWorkspaceOverlays";

describe("resolveDropZoneFromPointer", () => {
  const width = 1000;
  const height = 500;

  it("uses compact top and bottom zones centered on the panel", () => {
    expect(resolveDropZoneFromPointer(500, 20, width, height)).toBe("top");
    expect(resolveDropZoneFromPointer(500, 480, width, height)).toBe("bottom");
    expect(resolveDropZoneFromPointer(300, 20, width, height)).toBe("top");
    expect(resolveDropZoneFromPointer(700, 480, width, height)).toBe("bottom");
  });

  it("uses compact left and right zones centered on the panel edges", () => {
    expect(resolveDropZoneFromPointer(20, 250, width, height)).toBe("left");
    expect(resolveDropZoneFromPointer(980, 250, width, height)).toBe("right");
    expect(resolveDropZoneFromPointer(20, 150, width, height)).toBe("left");
    expect(resolveDropZoneFromPointer(980, 350, width, height)).toBe("right");
  });

  it("uses Swap in the remaining body and corners", () => {
    expect(resolveDropZoneFromPointer(100, 0, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(900, 0, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(299, 0, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(701, 0, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(500, height * 0.18, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(500, height * 0.82, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(500, 100, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(20, 149, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(20, 351, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(180, 250, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(820, 250, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(100, height, width, height)).toBe("center");
    expect(resolveDropZoneFromPointer(900, height, width, height)).toBe("center");
  });

  it("falls back to Swap for degenerate panel dimensions", () => {
    expect(resolveDropZoneFromPointer(0, 0, 0, height)).toBe("center");
    expect(resolveDropZoneFromPointer(0, 0, width, 0)).toBe("center");
  });
});
