/**
 * Re-screening between two scenes.
 *
 * When the panel changes scene, the dot lattice stays where it is and each
 * cell's dot grows, shrinks, and changes colour from the outgoing picture to
 * the incoming one. The change sweeps from top to bottom, like the perception
 * scanline, so it reads as the screen being re-exposed rather than as a
 * crossfade between two images.
 *
 * Pure: no canvas, no timers. The canvas owner decides when `progress`
 * advances (task G4); this module only says what a given progress looks like.
 */

import { clamp } from "./mythic-easing";

/** The parts of a cached dot field this module reads. */
export type TransitionCell = {
  /** Position in the complete source, 0..1. */
  u: number;
  v: number;
  radius: number;
  sourceColor: readonly [number, number, number];
};

export type TransitionField<Cell extends TransitionCell = TransitionCell> = {
  grid: { columns: number; rows: number };
  cells: Cell[];
};

export type BlendedCell = {
  u: number;
  v: number;
  radius: number;
  /** Blended source colour, unquantised. */
  sourceColor: readonly [number, number, number];
  /** 4-bit-per-channel key, packed like `HalftoneCell.colorKey`. */
  colorKey: number;
  color: string;
};

/** Transition length. The canvas owner converts elapsed time with this. */
export const FIELD_TRANSITION_SECONDS = 0.6;

/**
 * Fraction of the transition over which the sweep's start is spread from the
 * top row to the bottom. Each cell then spends `1 - SWEEP_SPREAD` of the
 * transition changing.
 */
export const SWEEP_SPREAD = 0.4;

const smoothstep = (value: number): number => value * value * (3 - 2 * value);

/**
 * Progress for one cell at vertical position `v`.
 *
 * 0 at overall progress 0 and 1 at overall progress 1 for every row, and
 * non-decreasing in between, so no dot ever reverses direction mid-change.
 */
export function transitionCellProgress(progress: number, v: number): number {
  const delay = clamp(v, 0, 1) * SWEEP_SPREAD;
  const local = (clamp(progress, 0, 1) - delay) / (1 - SWEEP_SPREAD);
  return smoothstep(clamp(local, 0, 1));
}

const cellKey = (u: number, v: number, columns: number, rows: number): number =>
  Math.round(v * rows - 0.5) * columns + Math.round(u * columns - 0.5);

const quantise = (value: number): number => clamp(Math.round(value), 0, 255) >> 4;

const toBlended = (
  u: number,
  v: number,
  radius: number,
  rgb: readonly [number, number, number],
): BlendedCell => {
  const [r, g, b] = rgb.map(quantise);
  return {
    u,
    v,
    radius,
    sourceColor: rgb,
    colorKey: (r << 8) | (g << 4) | b,
    color: `rgb(${(r << 4) | r},${(g << 4) | g},${(b << 4) | b})`,
  };
};

/**
 * Blends two fields sampled on the same lattice.
 *
 * Cells present in only one field (paper in the other) grow from or shrink to
 * zero radius, holding their own colour so a dot never flashes white or black
 * on its way in or out. Cells that end at zero radius are omitted.
 *
 * Throws when the lattices differ: blending across a resize would pair cells
 * that sit in different places.
 */
export function blendFields(
  from: TransitionField,
  to: TransitionField,
  progress: number,
): BlendedCell[] {
  const { columns, rows } = from.grid;
  if (columns !== to.grid.columns || rows !== to.grid.rows) {
    throw new RangeError("Fields must share a lattice to be blended");
  }

  const incoming = new Map<number, TransitionCell>();
  for (const cell of to.cells) incoming.set(cellKey(cell.u, cell.v, columns, rows), cell);

  const blended: BlendedCell[] = [];
  const push = (
    u: number,
    v: number,
    a: TransitionCell | undefined,
    b: TransitionCell | undefined,
  ) => {
    const t = transitionCellProgress(progress, v);
    const radius = (a?.radius ?? 0) * (1 - t) + (b?.radius ?? 0) * t;
    if (radius <= 0) return;
    const ca = a?.sourceColor ?? b!.sourceColor;
    const cb = b?.sourceColor ?? a!.sourceColor;
    const rgb = a && b
      ? [0, 1, 2].map((i) => ca[i] * (1 - t) + cb[i] * t) as [number, number, number]
      : ca;
    blended.push(toBlended(u, v, radius, rgb));
  };

  for (const cell of from.cells) {
    const key = cellKey(cell.u, cell.v, columns, rows);
    const match = incoming.get(key);
    incoming.delete(key);
    push(cell.u, cell.v, cell, match);
  }
  for (const cell of incoming.values()) push(cell.u, cell.v, undefined, cell);

  return blended;
}
