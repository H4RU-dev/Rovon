import { describe, expect, it } from "vitest";
import { resolveDropZoneFromPointer } from "@/components/studio/SplitWorkspaceOverlays";

describe("resolveDropZoneFromPointer", () => {
  const width = 1000;
  const height = 500;

  it("uses full-width top and bottom zones for horizontal pairs", () => {
    expect(resolveDropZoneFromPointer(0, 20, width, height, "horizontal")).toBe(
      "top",
    );
    expect(
      resolveDropZoneFromPointer(width, 20, width, height, "horizontal"),
    ).toBe("top");
    expect(
      resolveDropZoneFromPointer(0, height - 20, width, height, "horizontal"),
    ).toBe("bottom");
    expect(
      resolveDropZoneFromPointer(width, height - 20, width, height, "horizontal"),
    ).toBe("bottom");
  });

  it("uses wide full-height left and right zones for vertical pairs", () => {
    expect(resolveDropZoneFromPointer(220, 0, width, height, "vertical")).toBe(
      "left",
    );
    expect(
      resolveDropZoneFromPointer(220, height, width, height, "vertical"),
    ).toBe("left");
    expect(resolveDropZoneFromPointer(780, 0, width, height, "vertical")).toBe(
      "right",
    );
    expect(
      resolveDropZoneFromPointer(780, height, width, height, "vertical"),
    ).toBe("right");
    expect(resolveDropZoneFromPointer(500, 0, width, height, "vertical")).toBe(
      "center",
    );
    expect(
      resolveDropZoneFromPointer(500, height, width, height, "vertical"),
    ).toBe("center");
  });

  it("maps unavailable directional edges to Swap", () => {
    expect(
      resolveDropZoneFromPointer(20, height / 2, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(980, height / 2, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(500, 20, width, height, "vertical"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(500, height - 20, width, height, "vertical"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(500, 20, width, height, "horizontal"),
    ).toBe("top");
  });

  it("uses Swap in the remaining body", () => {
    expect(
      resolveDropZoneFromPointer(500, height * 0.18, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(500, height * 0.82, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(500, 100, width, height, "horizontal"),
    ).toBe("center");
    expect(resolveDropZoneFromPointer(0, 250, width, height, "horizontal")).toBe(
      "center",
    );
    expect(
      resolveDropZoneFromPointer(width, 250, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(280, 250, width, height, "horizontal"),
    ).toBe("center");
    expect(
      resolveDropZoneFromPointer(720, 250, width, height, "horizontal"),
    ).toBe("center");
  });

  it("falls back to Swap for degenerate panel dimensions", () => {
    expect(
      resolveDropZoneFromPointer(0, 0, 0, height, "horizontal"),
    ).toBe("center");
    expect(resolveDropZoneFromPointer(0, 0, width, 0, "vertical")).toBe(
      "center",
    );
  });
});
