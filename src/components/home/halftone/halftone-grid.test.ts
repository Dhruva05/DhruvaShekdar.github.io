import { describe, expect, it } from "vitest";

import {
  ALPHA_LEVELS,
  columnsForPanel,
  computeGrid,
  dotRadius,
  inkCoverage,
  MAX_COLUMNS,
  MIN_COLUMNS,
  quantizeAlpha,
  revealGate,
  TARGET_DOT_PITCH,
} from "./halftone-grid";

const panel = { panelWidth: 500, panelHeight: 900 };

describe("computeGrid", () => {
  it("lays a square lattice across the panel", () => {
    const grid = computeGrid({
      ...panel,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 50,
    });

    expect(grid.columns).toBe(50);
    expect(grid.cellSize).toBeCloseTo(10);
    // Square cells, so the row count follows from the panel height.
    expect(grid.rows).toBe(90);
  });

  it("covers the panel without leaving a gap at the bottom", () => {
    const grid = computeGrid({
      panelWidth: 500,
      panelHeight: 905,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 50,
    });

    expect(grid.rows * grid.cellSize).toBeGreaterThanOrEqual(905);
  });

  it("trims the sides of a source wider than the panel", () => {
    const grid = computeGrid({
      panelWidth: 500,
      panelHeight: 1000, // panel aspect 0.5
      sourceWidth: 2000,
      sourceHeight: 1000, // source aspect 2.0
      columns: 50,
    });

    expect(grid.crop.height).toBe(1000);
    expect(grid.crop.width).toBe(500);
    // Centred horizontally.
    expect(grid.crop.x).toBe(750);
    expect(grid.crop.y).toBe(0);
  });

  it("trims the top and bottom of a source taller than the panel", () => {
    const grid = computeGrid({
      panelWidth: 1000,
      panelHeight: 500, // panel aspect 2.0
      sourceWidth: 1000,
      sourceHeight: 2000, // source aspect 0.5
      columns: 50,
    });

    expect(grid.crop.width).toBe(1000);
    expect(grid.crop.height).toBe(500);
    expect(grid.crop.x).toBe(0);
    expect(grid.crop.y).toBe(750);
  });

  it("keeps the crop aspect equal to the panel aspect", () => {
    const grid = computeGrid({
      panelWidth: 504,
      panelHeight: 900,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 84,
    });

    expect(grid.crop.width / grid.crop.height).toBeCloseTo(504 / 900, 5);
  });

  it("clamps the column count into a renderable range", () => {
    const tooFew = computeGrid({
      ...panel,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 1,
    });
    const tooMany = computeGrid({
      ...panel,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 5000,
    });

    expect(tooFew.columns).toBe(MIN_COLUMNS);
    expect(tooMany.columns).toBe(MAX_COLUMNS);
  });

  it("degrades to an empty grid instead of dividing by zero", () => {
    for (const broken of [
      { panelWidth: 0, panelHeight: 900, sourceWidth: 720, sourceHeight: 1080 },
      { panelWidth: 500, panelHeight: 0, sourceWidth: 720, sourceHeight: 1080 },
      { panelWidth: 500, panelHeight: 900, sourceWidth: 0, sourceHeight: 1080 },
      { panelWidth: 500, panelHeight: 900, sourceWidth: 720, sourceHeight: 0 },
    ]) {
      const grid = computeGrid({ ...broken, columns: 50 });
      expect(grid.columns).toBe(0);
      expect(grid.rows).toBe(0);
      expect(grid.cellSize).toBe(0);
    }
  });
});

describe("columnsForPanel", () => {
  it("increases density with panel width", () => {
    const widths = [200, 300, 500, 900];
    const counts = widths.map(columnsForPanel);
    const sorted = [...counts].sort((a, b) => a - b);
    expect(counts).toEqual(sorted);
  });

  it("stays inside the renderable range", () => {
    for (const width of [0, 1, 200, 390, 768, 1440, 4000]) {
      const columns = columnsForPanel(width);
      expect(columns).toBeGreaterThanOrEqual(MIN_COLUMNS);
      expect(columns).toBeLessThanOrEqual(MAX_COLUMNS);
    }
  });
});

describe("inkCoverage", () => {
  it("gives black full coverage and white none", () => {
    expect(inkCoverage(0, 0, 0, 0)).toBeCloseTo(1);
    expect(inkCoverage(255, 255, 255, 0)).toBe(0);
  });

  it("inverts for a light subject on a dark ground", () => {
    expect(inkCoverage(255, 255, 255, 0, true)).toBeCloseTo(1);
    expect(inkCoverage(0, 0, 0, 0, true)).toBe(0);
  });

  it("discards everything at or below the floor", () => {
    // Mid grey sits near 0.5 coverage, so a 0.6 floor must reject it.
    expect(inkCoverage(128, 128, 128, 0.6)).toBe(0);
    expect(inkCoverage(128, 128, 128, 0.2)).toBeGreaterThan(0);
  });

  it("rescales the surviving range back to 0..1", () => {
    // Black must still reach full coverage no matter how high the floor is.
    expect(inkCoverage(0, 0, 0, 0.5)).toBeCloseTo(1);
  });

  it("weights green most, matching Rec. 601 luminance", () => {
    const red = inkCoverage(255, 0, 0, 0);
    const green = inkCoverage(0, 255, 0, 0);
    const blue = inkCoverage(0, 0, 255, 0);
    expect(green).toBeLessThan(red);
    expect(red).toBeLessThan(blue);
  });
});

describe("quantizeAlpha", () => {
  it("snaps to a fixed ladder of levels", () => {
    const value = quantizeAlpha(0.51);
    expect(Number.isInteger(value * ALPHA_LEVELS)).toBe(true);
  });

  it("clamps into 0..1", () => {
    expect(quantizeAlpha(0)).toBe(0);
    expect(quantizeAlpha(-1)).toBe(0);
    expect(quantizeAlpha(1)).toBe(1);
    expect(quantizeAlpha(4)).toBe(1);
  });

  it("never rounds a visible dot down to invisible", () => {
    expect(quantizeAlpha(1 / ALPHA_LEVELS)).toBeGreaterThan(0);
  });
});

describe("dotRadius", () => {
  it("scales with the square root of coverage so area tracks tone", () => {
    const quarter = dotRadius(0.25, 10, 1);
    const full = dotRadius(1, 10, 1);
    expect(quarter / full).toBeCloseTo(0.5);
  });

  it("returns zero for no coverage", () => {
    expect(dotRadius(0, 10, 1)).toBe(0);
    expect(dotRadius(-0.5, 10, 1)).toBe(0);
  });

  it("keeps dots inside their cell at the default scale", () => {
    // A radius above half the pitch would make neighbours overlap.
    expect(dotRadius(1, 10, 0.66)).toBeLessThan(10);
  });
});

describe("revealGate", () => {
  it("is closed before the sweep and open after it", () => {
    expect(revealGate(0.5, 0, 0.3)).toBe(0);
    expect(revealGate(0.5, 1, 0.3)).toBe(1);
  });

  it("opens the top of the panel before the bottom", () => {
    const top = revealGate(0, 0.4, 0.3);
    const bottom = revealGate(1, 0.4, 0.3);
    expect(top).toBeGreaterThan(bottom);
  });

  it("advances monotonically for a fixed row", () => {
    let previous = -1;
    for (let progress = 0; progress <= 1.0001; progress += 0.05) {
      const gate = revealGate(0.5, progress, 0.3);
      expect(gate).toBeGreaterThanOrEqual(previous);
      previous = gate;
    }
  });

  it("stays within 0..1 across the whole sweep", () => {
    for (let row = 0; row <= 1; row += 0.1) {
      for (let progress = 0; progress <= 1; progress += 0.1) {
        const gate = revealGate(row, progress, 0.3);
        expect(gate).toBeGreaterThanOrEqual(0);
        expect(gate).toBeLessThanOrEqual(1);
      }
    }
  });

  it("reaches every row by the time the sweep completes", () => {
    for (let row = 0; row <= 1; row += 0.05) {
      expect(revealGate(row, 1, 0.3)).toBe(1);
    }
  });
});

describe("dot pitch", () => {
  /**
   * The panel is 35vw on desktop and full width when stacked, so these are the
   * widths `columnsForPanel` actually sees at the four audited viewports.
   */
  const PANEL_WIDTHS = [320, 390, 768, 1440 * 0.35];

  it("keeps the dot pitch fine enough to read as a screen, not as blocks", () => {
    // Above roughly 4.5 CSS pixels the eye resolves individual cells instead of
    // integrating them into tone, and every silhouette gains a staircase edge.
    for (const width of PANEL_WIDTHS) {
      const pitch = width / columnsForPanel(width);
      expect(pitch, `${width}px panel`).toBeLessThan(4.5);
    }
  });

  it("keeps the dots coarse enough to still be dots", () => {
    // Below about 2px the screen collapses into continuous tone, which throws
    // away the whole reason for the treatment.
    for (const width of PANEL_WIDTHS) {
      const pitch = width / columnsForPanel(width);
      expect(pitch, `${width}px panel`).toBeGreaterThan(2);
    }
  });

  it("holds the pitch roughly constant as the panel grows", () => {
    // Density must scale with the panel. A fixed column count would make the
    // dots coarse on a wide screen and invisible on a narrow one.
    const pitches = PANEL_WIDTHS.map(
      (width) => width / columnsForPanel(width),
    );
    expect(Math.max(...pitches) / Math.min(...pitches)).toBeLessThan(1.05);
  });

  it("stays near the target pitch it is derived from", () => {
    for (const width of PANEL_WIDTHS) {
      const pitch = width / columnsForPanel(width);
      // Only rounding to a whole column separates the two.
      expect(pitch, `${width}px panel`).toBeCloseTo(TARGET_DOT_PITCH, 1);
    }
  });

  it("clamps rather than exploding on an implausibly wide panel", () => {
    expect(columnsForPanel(20000)).toBe(MAX_COLUMNS);
    expect(columnsForPanel(1)).toBe(MIN_COLUMNS);
    expect(columnsForPanel(0)).toBe(MIN_COLUMNS);
    expect(columnsForPanel(-5)).toBe(MIN_COLUMNS);
  });

  it("never asks for more columns than the grid will allocate", () => {
    for (const width of PANEL_WIDTHS) {
      expect(columnsForPanel(width)).toBeLessThanOrEqual(MAX_COLUMNS);
      expect(columnsForPanel(width)).toBeGreaterThanOrEqual(MIN_COLUMNS);
    }
  });
});
