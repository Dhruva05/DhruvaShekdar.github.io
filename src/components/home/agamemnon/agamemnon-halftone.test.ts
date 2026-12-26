import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agamemnonCanonical, agamemnonScene } from "@/content/agamemnon";
import { computePortraitFit } from "@/components/home/halftone/portrait-frame";
import { buildPortraitFieldFromPixels, computePortraitSampling, PORTRAIT_FIELD_TONE } from "@/components/home/halftone/portrait-field";
import {
  AGAMEMNON_HALFTONE,
  halftoneCoverage,
  halftoneDot,
  halftoneLayout,
  halftonePixel,
  halftoneTargetBytes,
  posterFrame,
  sceneSupersample,
} from "./agamemnon-halftone";

// Sharp's ESM entry lacks a declaration path here; its Node entry is enough
// for decoding the canonical poster in this calibration test.
const sharp: (input: Buffer) => { removeAlpha: () => { raw: () => { toBuffer: (options: { resolveWithObject: true }) => Promise<{ data: Buffer; info: { width: number; height: number } }> } } } = createRequire(import.meta.url)("sharp");

/** The poster was captured from a 665 × 684 desktop stage panel at DPR 2. */
const POSTER_PANEL = { width: 665, height: 684 };

describe("Agamemnon halftone parameters", () => {
  it("are the values the 2D painter used when it printed the canonical poster", () => {
    const ink = agamemnonScene.appearance!.ink!;
    expect(AGAMEMNON_HALFTONE.shadow).toEqual(ink.shadow);
    expect(AGAMEMNON_HALFTONE.highlight).toEqual(ink.highlight);
    expect(AGAMEMNON_HALFTONE.minimumCoverage).toBe(ink.minimumCoverage);
    expect(AGAMEMNON_HALFTONE.background).toEqual(agamemnonScene.appearance!.background);
    expect(AGAMEMNON_HALFTONE.inkFloor).toBe(PORTRAIT_FIELD_TONE.inkFloor);
    expect(AGAMEMNON_HALFTONE.gamma).toBe(PORTRAIT_FIELD_TONE.gamma);
    expect(AGAMEMNON_HALFTONE.dotScale).toBe(PORTRAIT_FIELD_TONE.dotScale);
    const { grid } = computePortraitSampling(POSTER_PANEL.width, POSTER_PANEL.height, 1024, 1536);
    expect(grid.columns).toBe(AGAMEMNON_HALFTONE.columns);
  });

  it("reproduces the painter's per-cell coverage, colour and radius", () => {
    const { grid, fit } = computePortraitSampling(POSTER_PANEL.width, POSTER_PANEL.height, 1024, 1536);
    const pixels = new Uint8ClampedArray(grid.columns * grid.rows * 4);
    for (let index = 0; index < grid.columns * grid.rows; index += 1) {
      // A deterministic spread of hues and values, including paper and near-black.
      pixels[index * 4] = (index * 37) % 256;
      pixels[index * 4 + 1] = (index * 61 + 17) % 256;
      pixels[index * 4 + 2] = (index * 89 + 101) % 256;
      pixels[index * 4 + 3] = 255;
    }
    const field = buildPortraitFieldFromPixels(pixels, POSTER_PANEL.width, POSTER_PANEL.height, 1024, 1536, agamemnonScene.appearance);
    const factor = Math.min(1, fit.rest.height / grid.rows / grid.cellSize);
    let compared = 0;
    for (const cell of field.cells) {
      const coverage = halftoneCoverage(cell.sourceColor);
      expect(coverage).toBeCloseTo(cell.coverage, 12);
      const dot = halftoneDot(coverage)!;
      expect(`rgb(${dot.color.join(",")})`).toBe(cell.color);
      expect(dot.radius * grid.cellSize * factor).toBeCloseTo(cell.radius, 10);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(grid.columns * grid.rows * 0.5);
    // White paper prints nothing.
    expect(halftoneCoverage([255, 255, 255])).toBe(0);
    expect(halftoneDot(0)).toBeNull();
  });

  it("frames the poster exactly where the stage's contain-fitted fallback sits", () => {
    for (const [width, height] of [[665, 684], [304, 528], [374, 658], [640, 704], [666, 684], [200, 60]]) {
      const expected = computePortraitFit({ panelWidth: width, panelHeight: height, sourceWidth: 1024, sourceHeight: 1536, railClearance: 112 }).rest;
      const frame = posterFrame(width, height);
      for (const key of ["x", "y", "width", "height"] as const) expect(frame[key]).toBeCloseTo(expected[key], 9);
    }
  });
});

describe("Agamemnon halftone layout", () => {
  const desktop = { canvasWidth: 666, canvasHeight: 612, canvasLeft: 0, canvasTop: 0, panelWidth: 666, panelHeight: 724, pixelRatio: 2 };

  it("keeps the poster's dot density at each stage width", () => {
    const layout = halftoneLayout(desktop);
    expect(layout.pitchCss).toBeCloseTo(posterFrame(666, 724).width / 106, 9);
    expect(layout.pitchCss).toBeCloseTo(3.39, 2);
    expect(layout.pitchDevice).toBeCloseTo(layout.pitchCss * 2, 9);
    // Narrow stages scale the frame and its dots together, as the poster does.
    const phone = halftoneLayout({ canvasWidth: 304, canvasHeight: 488, canvasLeft: 0, canvasTop: 0, panelWidth: 304, panelHeight: 600, pixelRatio: 2 });
    expect(phone.pitchCss).toBeCloseTo(posterFrame(304, 600).width / 106, 9);
    expect(phone.pitchCss).toBeGreaterThanOrEqual(AGAMEMNON_HALFTONE.minPitch);
    // Degenerate stages clamp instead of dissolving into tone or blocks.
    const tiny = halftoneLayout({ ...desktop, panelWidth: 120, panelHeight: 150 });
    expect(tiny.pitchCss).toBe(AGAMEMNON_HALFTONE.minPitch);
  });

  it("anchors the grid at the poster frame and covers the whole canvas with a margin", () => {
    const layout = halftoneLayout(desktop);
    expect(layout.deviceWidth).toBe(1332);
    expect(layout.deviceHeight).toBe(1224);
    expect(layout.origin[0]).toBeCloseTo(layout.frame.x * 2, 9);
    expect(layout.origin[1]).toBeCloseTo(posterFrame(666, 724).y * 2, 9);
    const { sceneRect } = layout;
    expect(sceneRect.x).toBeLessThanOrEqual(-layout.pitchDevice + 1e-9);
    expect(sceneRect.y).toBeLessThanOrEqual(-layout.pitchDevice + 1e-9);
    expect(sceneRect.x + sceneRect.width).toBeGreaterThanOrEqual(layout.deviceWidth + layout.pitchDevice - 1e-9);
    expect(sceneRect.y + sceneRect.height).toBeGreaterThanOrEqual(layout.deviceHeight + layout.pitchDevice - 1e-9);
    // Cell boundaries fall on the frame edge, so poster dots and 3D dots coincide.
    const frameColumn = (layout.origin[0] - sceneRect.x) / layout.pitchDevice;
    expect(Math.abs(frameColumn - Math.round(frameColumn))).toBeLessThan(1e-9);
    expect(layout.sceneWidth).toBe(layout.columns * layout.supersample);
    expect(layout.sceneHeight).toBe(layout.rows * layout.supersample);
  });

  it("keeps the reference frame inside the canvas when the toolbar grows", () => {
    for (const [width, height] of [[304, 600], [374, 698], [640, 744], [500, 837]]) {
      const canvasHeight = height - 176;
      const layout = halftoneLayout({ canvasWidth: width, canvasHeight, canvasLeft: 0, canvasTop: 0, panelWidth: width, panelHeight: height, pixelRatio: 1 });
      expect(layout.frame.y).toBeGreaterThanOrEqual(0);
      expect(layout.frame.y + layout.frame.height).toBeLessThan(canvasHeight);
      expect(layout.frame.width / layout.frame.height).toBeCloseTo(2 / 3, 12);
    }
  });

  it("bounds the scene target near device resolution and accounts its memory", () => {
    expect(sceneSupersample(6.8)).toBe(4);
    expect(sceneSupersample(3.4)).toBe(2);
    expect(sceneSupersample(20)).toBe(4);
    const layout = halftoneLayout(desktop);
    expect(layout.sceneWidth * layout.sceneHeight).toBeLessThan(layout.deviceWidth * layout.deviceHeight * 0.5);
    const bytes = halftoneTargetBytes(layout);
    expect(bytes).toBe(layout.sceneWidth * layout.sceneHeight * 12 + layout.columns * layout.rows * 8);
    expect(bytes).toBeLessThan(8 * 1024 * 1024);
    expect(() => halftoneLayout({ ...desktop, canvasWidth: 0 })).toThrow(RangeError);
    expect(() => halftoneLayout({ ...desktop, pixelRatio: Number.NaN })).toThrow(RangeError);
  });
});

describe("Agamemnon halftone CPU reference", () => {
  const layout = { origin: [0, 0] as const, pitchDevice: 8 };

  it("prints one antialiased round dot per inked cell on the dark ground", () => {
    const coverage = halftoneCoverage([40, 36, 30]);
    const dot = halftoneDot(coverage)!;
    const at = (column: number, row: number) => (column === 2 && row === 2 ? coverage : 0);
    expect(halftonePixel(19, 19, layout, at)).toEqual(dot.color);
    expect(halftonePixel(16, 16, layout, at)).not.toEqual(AGAMEMNON_HALFTONE.background);
    expect(halftonePixel(0, 0, layout, at)).toEqual(AGAMEMNON_HALFTONE.background);
    // The edge pixel is partially covered, so the dot is antialiased.
    const radius = dot.radius * layout.pitchDevice;
    const edge = halftonePixel(Math.floor(20 + radius - 0.5), 19, layout, at);
    expect(edge).not.toEqual(dot.color);
    expect(edge).not.toEqual(AGAMEMNON_HALFTONE.background);
  });

  it("lets a large neighbouring dot overlap into the next cell, as the painter's paths do", () => {
    const at = (column: number, row: number) => (column === 2 && row === 2 ? 1 : 0);
    // Full coverage reaches 0.66 pitch from the centre, past the 0.5-pitch cell edge.
    expect(halftonePixel(20 + 4.5, 19, layout, at)).not.toEqual(AGAMEMNON_HALFTONE.background);
  });

  it("keeps highlights legible with the minimum dot area and darkens with coverage", () => {
    const light = halftoneDot(0.05)!;
    const dark = halftoneDot(0.95)!;
    expect(light.radius).toBeCloseTo(Math.sqrt(0.42) * 0.66, 12);
    expect(dark.radius).toBeGreaterThan(light.radius);
    expect(light.color[0]).toBeGreaterThan(dark.color[0]);
    expect(light.color.every((channel) => channel % 17 === 0)).toBe(true);
  });
});

describe("canonical poster calibration", () => {
  it("contains only the ground and the quantized two-ink ramp, at 106 columns", async () => {
    const file = readFileSync(path.join(process.cwd(), "public", agamemnonCanonical.poster.url));
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([agamemnonCanonical.poster.width, agamemnonCanonical.poster.height]);
    const ramp = [AGAMEMNON_HALFTONE.background, ...Array.from({ length: 101 }, (_, step) => halftoneDot(step / 100 || 0.001)!.color)];
    const counts = new Map<string, number>();
    for (let offset = 0; offset < data.length; offset += 3) {
      const key = `${data[offset]},${data[offset + 1]},${data[offset + 2]}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const pixels = info.width * info.height;
    const background = AGAMEMNON_HALFTONE.background;
    // Every pixel is a ramp colour or an antialiased blend of one with the ground.
    const blendDistance = (color: number[], ink: readonly number[]) => {
      const direction = ink.map((value, channel) => value - background[channel]);
      const length = direction.reduce((sum, value) => sum + value * value, 0);
      const t = length ? Math.max(0, Math.min(1, direction.reduce((sum, value, channel) => sum + value * (color[channel] - background[channel]), 0) / length)) : 0;
      return Math.hypot(...color.map((value, channel) => value - (background[channel] + direction[channel] * t)));
    };
    for (const [key, count] of counts) {
      const color = key.split(",").map(Number);
      const distance = Math.min(...ramp.map((candidate) => blendDistance(color, candidate)));
      // The encoder's 32-colour palette stores cluster centroids, which can sit
      // a few levels from any single ramp colour; a source hue would sit far off.
      expect(distance, `${key} (${(count / pixels * 100).toFixed(2)}%)`).toBeLessThanOrEqual(8);
    }
    // Dot pitch from luma autocorrelation: the first peak sits at 960 / 106 px.
    const luma = (x: number, y: number) => {
      const offset = (y * info.width + x) * 3;
      return data[offset] * 0.2126 + data[offset + 1] * 0.7152 + data[offset + 2] * 0.0722;
    };
    const correlation = (shift: number) => {
      let sum = 0;
      for (let y = 300; y < 1100; y += 2) for (let x = 200; x < 760; x += 2) sum += luma(x, y) * luma(x + shift, y);
      return sum;
    };
    const shifts = Array.from({ length: 9 }, (_, index) => index + 6);
    const peak = shifts.reduce((best, shift) => (correlation(shift) > correlation(best) ? shift : best), shifts[0]);
    expect(Math.abs(peak - info.width / AGAMEMNON_HALFTONE.columns)).toBeLessThanOrEqual(0.6);
  });
});
