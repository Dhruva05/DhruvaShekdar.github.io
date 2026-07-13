import { describe, expect, it } from "vitest";

import {
  PRINT_PALETTES,
  bayerThreshold,
  calculateReferencePlacement,
  nearestPaletteIndex,
  quantizeOpacity,
  quantizePrintColor,
} from "./print-halftone";

describe("mythic print treatment", () => {
  it("uses every ordered-dither threshold exactly once per tile", () => {
    const thresholds = Array.from({ length: 4 }, (_, y) =>
      Array.from({ length: 4 }, (_, x) => bayerThreshold(x, y)),
    )
      .flat()
      .sort((left, right) => left - right);

    expect(new Set(thresholds).size).toBe(16);
    expect(thresholds[0]).toBeCloseTo(0.03125);
    expect(thresholds[15]).toBeCloseTo(0.96875);
  });

  it("always resolves source samples into the configured print palette", () => {
    const samples = [
      [15, 21, 43],
      [211, 205, 67],
      [124, 127, 128],
      [244, 242, 233],
    ] as const;

    for (const scene of ["sisyphus", "icarus"] as const) {
      for (const [index, sample] of samples.entries()) {
        const quantized = quantizePrintColor(scene, sample, index, index + 2);
        expect(PRINT_PALETTES[scene]).toContainEqual(quantized.color);
        expect(
          nearestPaletteIndex(quantized.color, PRINT_PALETTES[scene]),
        ).toBe(quantized.paletteIndex);
      }
    }
  });

  it("keeps opacity on a stable sixteen-step print scale", () => {
    expect(quantizeOpacity(-1)).toBe(0);
    expect(quantizeOpacity(2)).toBe(1);
    expect(quantizeOpacity(0.51) * 15).toBeCloseTo(
      Math.round(0.51 * 15),
    );
  });

  it("keeps the full Icarus figure inside a safe mobile tumble area", () => {
    const placement = calculateReferencePlacement(
      "icarus",
      1200,
      1800,
      195,
      135,
    );
    const figureLeft = placement.x + placement.width * 0.045;
    const figureRight = placement.x + placement.width * 0.89;
    const figureTop = placement.y;
    const figureBottom = placement.y + placement.height * 0.934;

    expect(placement.height).toBeLessThan(135);
    expect(placement.width).toBeLessThan(195);
    expect(figureLeft).toBeGreaterThan(10);
    expect(figureRight).toBeLessThan(185);
    expect(figureTop).toBeGreaterThan(10);
    expect(figureBottom).toBeLessThan(125);
  });

  it("centers the complete Sisyphus composition on a shallow mobile canvas", () => {
    const placement = calculateReferencePlacement(
      "sisyphus",
      1200,
      1200,
      195,
      135,
    );
    const subjectLeft = placement.x + placement.width * 0.38;
    const subjectRight = placement.x + placement.width * 0.91;
    const subjectTop = placement.y + placement.height * 0.035;
    const subjectBottom = placement.y + placement.height * 0.79;

    expect(subjectLeft).toBeGreaterThan(10);
    expect(subjectRight).toBeLessThan(185);
    expect(subjectTop).toBeGreaterThan(10);
    expect(subjectBottom).toBeLessThan(125);
  });
});
