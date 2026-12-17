import { describe, expect, it } from "vitest";
import {
  extractScrubTelemetryFromBlock,
  parseTelemetryBlockBuffer,
} from "@/lib/telemetryBlockParser";
import type { EpisodeSummary } from "@/types/rovon";

function buildTlb1Buffer(options?: {
  magic?: number;
  slotCount?: number;
  samplesPerSlot?: number;
  stateDim?: number;
  actionDim?: number;
  slotTotalFrames?: number[];
  slotSampleCounts?: number[];
  stateValues?: number[];
  actionValues?: number[];
}): ArrayBuffer {
  const magic = options?.magic ?? 0x31424c54;
  const slotCount = options?.slotCount ?? 2;
  const samplesPerSlot = options?.samplesPerSlot ?? 5;
  const stateDim = options?.stateDim ?? 1;
  const actionDim = options?.actionDim ?? 1;
  const metaBytes = new TextEncoder().encode(
    JSON.stringify({
      fps: 30,
      state_names: ["joint_0"],
      action_names: ["act_0"],
    }),
  );
  const metaLength = metaBytes.byteLength;
  const payloadOffset = Math.ceil((32 + metaLength) / 4) * 4;
  const stateFloats = slotCount * stateDim * samplesPerSlot;
  const actionFloats = slotCount * actionDim * samplesPerSlot;
  const totalBytes = payloadOffset + (slotCount * 2 + stateFloats + actionFloats) * 4;

  const buffer = new ArrayBuffer(totalBytes);
  const view = new DataView(buffer);
  view.setUint32(0, magic, true);
  view.setUint32(4, slotCount, true);
  view.setUint32(8, samplesPerSlot, true);
  view.setUint32(12, stateDim, true);
  view.setUint32(16, actionDim, true);
  view.setUint32(20, metaLength, true);
  view.setUint32(24, payloadOffset, true);
  new Uint8Array(buffer, 32, metaLength).set(metaBytes);

  if (slotCount > 0 && samplesPerSlot > 0) {
    new Uint32Array(buffer, payloadOffset, slotCount).set(
      options?.slotTotalFrames ?? [100, 50],
    );
    new Uint32Array(buffer, payloadOffset + slotCount * 4, slotCount).set(
      options?.slotSampleCounts ?? [5, 1],
    );
    let cursor = payloadOffset + slotCount * 8;
    if (stateFloats > 0) {
      const vals = options?.stateValues ?? Array.from({ length: stateFloats }, (_, i) => i);
      new Float32Array(buffer, cursor, stateFloats).set(vals);
      cursor += stateFloats * 4;
    }
    if (actionFloats > 0) {
      const vals = options?.actionValues ?? Array.from({ length: actionFloats }, (_, i) => -i);
      new Float32Array(buffer, cursor, actionFloats).set(vals);
    }
  }
  return buffer;
}

function makeSummary(overrides: Partial<EpisodeSummary> = {}): EpisodeSummary {
  return {
    id: "ep-1",
    dataset_id: "ds-1",
    display_order: 0,
    episode_index: 0,
    tasks: ["pick"],
    task_summary: "pick",
    length: 100,
    duration_s: 3.33,
    clip_count: 1,
    is_deleted: false,
    is_merged: false,
    is_trimmed: false,
    is_edited: false,
    version: 1,
    ...overrides,
  };
}

describe("telemetryBlockParser", () => {
  it("parses TLB1 binary buffer and extracts full and trimmed scrub snapshots", () => {
    const buffer = buildTlb1Buffer({
      stateValues: [1, 2, 3, 4, 5, 10, 20, 30, 40, 50],
      actionValues: [0, -1, -2, -3, Number.NaN, 5, 6, 7, 8, 9],
    });
    const block = parseTelemetryBlockBuffer(buffer);
    expect(block).not.toBeNull();
    if (!block) return;

    // Out-of-bounds slot returns null
    expect(extractScrubTelemetryFromBlock(block, -1, makeSummary())).toBeNull();
    expect(extractScrubTelemetryFromBlock(block, 2, makeSummary())).toBeNull();

    // Full untrimmed slot 0: NaN is mapped to null
    const fullSnap = extractScrubTelemetryFromBlock(block, 0, makeSummary());
    expect(fullSnap).not.toBeNull();
    expect(fullSnap?.state_series).toEqual([[1, 2, 3, 4, 5]]);
    expect(fullSnap?.action_series).toEqual([[0, -1, -2, -3, null]]);
    expect(fullSnap?.x_values).toEqual([0, 24.75, 49.5, 74.25, 99]);

    // Trimmed untrimmed-source slot 0: slices subrange [25..74]
    const trimmedSnap = extractScrubTelemetryFromBlock(
      block,
      0,
      makeSummary({
        is_trimmed: true,
        preview_start_frame: 25,
        length: 50,
      }),
    );
    expect(trimmedSnap).not.toBeNull();
    expect(trimmedSnap?.total_frames).toBe(50);
    expect(trimmedSnap?.state_series[0].length).toBeGreaterThanOrEqual(2);
    expect(trimmedSnap?.state_series[0].length).toBeLessThan(5);

    // Single-sample slot 1 produces x_values: [0]
    const singleSample = extractScrubTelemetryFromBlock(block, 1, makeSummary({ length: 50 }));
    expect(singleSample?.x_values).toEqual([0]);
    expect(singleSample?.state_series).toEqual([[10]]);
  });

  it("rejects corrupted magic header", () => {
    expect(parseTelemetryBlockBuffer(buildTlb1Buffer({ magic: 0x12345678 }))).toBeNull();
  });
});
