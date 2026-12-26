import { describe, expect, it } from "vitest";

import {
  blendFields,
  SWEEP_SPREAD,
  transitionCellProgress,
  type TransitionCell,
  type TransitionField,
} from "./field-transition";

const COLUMNS = 4;
const ROWS = 6;

const cell = (
  column: number,
  row: number,
  radius: number,
  rgb: [number, number, number],
): TransitionCell => ({
  u: (column + 0.5) / COLUMNS,
  v: (row + 0.5) / ROWS,
  radius,
  sourceColor: rgb,
});

const field = (cells: TransitionCell[]): TransitionField => ({
  grid: { columns: COLUMNS, rows: ROWS },
  cells,
});

const BLUE: [number, number, number] = [0, 96, 255];
const NAVY: [number, number, number] = [5, 15, 30];

// Shared cell, one only in `from`, one only in `to`, spread across rows so the
// sweep delay differs between them.
const from = field([cell(0, 0, 1, BLUE), cell(1, 2, 1.2, BLUE), cell(2, 5, 0.8, NAVY)]);
const to = field([cell(0, 0, 0.4, NAVY), cell(3, 3, 1.1, NAVY), cell(2, 5, 1.4, BLUE)]);

const byPosition = (cells: { u: number; v: number }[]) =>
  cells.map((c) => `${c.u.toFixed(4)},${c.v.toFixed(4)}`).sort();

describe("transitionCellProgress", () => {
  it("starts at 0 and ends at 1 for every row", () => {
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      expect(transitionCellProgress(0, v)).toBe(0);
      expect(transitionCellProgress(1, v)).toBe(1);
    }
  });

  it("never runs backwards", () => {
    for (const v of [0, 0.3, 1]) {
      let previous = 0;
      for (let step = 0; step <= 100; step += 1) {
        const value = transitionCellProgress(step / 100, v);
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
    }
  });

  it("sweeps downward: upper rows lead lower rows", () => {
    expect(transitionCellProgress(0.3, 0)).toBeGreaterThan(transitionCellProgress(0.3, 1));
    // The bottom row has not begun until the spread has elapsed.
    expect(transitionCellProgress(SWEEP_SPREAD, 1)).toBe(0);
  });

  it("clamps out-of-range input", () => {
    expect(transitionCellProgress(-1, 0.5)).toBe(0);
    expect(transitionCellProgress(2, 0.5)).toBe(1);
    expect(transitionCellProgress(Number.NaN, 0.5)).toBe(0);
  });
});

describe("blendFields", () => {
  it("equals the outgoing field at 0 and the incoming field at 1", () => {
    for (const [progress, target] of [[0, from], [1, to]] as const) {
      const result = blendFields(from, to, progress);
      expect(byPosition(result)).toEqual(byPosition(target.cells));
      for (const expected of target.cells) {
        const actual = result.find(
          (c) => Math.abs(c.u - expected.u) < 1e-9 && Math.abs(c.v - expected.v) < 1e-9,
        );
        expect(actual?.radius).toBeCloseTo(expected.radius, 9);
        expect(actual?.sourceColor).toEqual(expected.sourceColor);
      }
    }
  });

  it("throws when the lattices differ", () => {
    const resized: TransitionField = { grid: { columns: COLUMNS + 1, rows: ROWS }, cells: [] };
    expect(() => blendFields(from, resized, 0.5)).toThrow(RangeError);
  });

  it("moves each dot's radius monotonically between its endpoints", () => {
    const samples = Array.from({ length: 41 }, (_, i) => blendFields(from, to, i / 40));
    const radiusAt = (cells: ReturnType<typeof blendFields>, u: number, v: number) =>
      cells.find((c) => Math.abs(c.u - u) < 1e-9 && Math.abs(c.v - v) < 1e-9)?.radius ?? 0;

    const positions = [...from.cells, ...to.cells].map((c) => [c.u, c.v] as const);
    for (const [u, v] of positions) {
      const series = samples.map((cells) => radiusAt(cells, u, v));
      const rising = series[series.length - 1] >= series[0];
      for (let i = 1; i < series.length; i += 1) {
        if (rising) expect(series[i]).toBeGreaterThanOrEqual(series[i - 1] - 1e-12);
        else expect(series[i]).toBeLessThanOrEqual(series[i - 1] + 1e-12);
      }
    }
  });

  it("keeps an appearing or vanishing dot in its own colour", () => {
    const midway = blendFields(from, to, 0.5);
    const leaving = midway.find((c) => Math.abs(c.v - from.cells[1].v) < 1e-9 && c.u === from.cells[1].u);
    const arriving = midway.find((c) => Math.abs(c.v - to.cells[1].v) < 1e-9 && c.u === to.cells[1].u);
    expect(leaving?.sourceColor).toEqual(BLUE);
    expect(arriving?.sourceColor).toEqual(NAVY);
  });

  it("packs colour keys the way the painter batches them", () => {
    const [first] = blendFields(field([cell(0, 0, 1, [255, 96, 0])]), field([]), 0);
    expect(first.colorKey).toBe((15 << 8) | (6 << 4) | 0);
    expect(first.color).toBe("rgb(255,102,0)");
  });

  it("returns nothing when both fields are empty", () => {
    expect(blendFields(field([]), field([]), 0.5)).toEqual([]);
  });
});
