/**
 * Pure geometry and tone math for the halftone dot field.
 *
 * Nothing in this module touches the DOM, so the grid layout, tone response,
 * and reveal ramp can all be unit tested directly.
 */

export type GridInput = {
  /** CSS pixel width of the panel the dots are painted into. */
  panelWidth: number;
  /** CSS pixel height of the panel the dots are painted into. */
  panelHeight: number;
  /** Natural pixel width of the source image. */
  sourceWidth: number;
  /** Natural pixel height of the source image. */
  sourceHeight: number;
  /** Target number of dot columns across the panel. */
  columns: number;
};

export type Grid = {
  columns: number;
  rows: number;
  /** CSS pixel pitch between dot centres. Square, so dots stay circular. */
  cellSize: number;
  /** Region of the source image that fills the panel, before downsampling. */
  crop: { x: number; y: number; width: number; height: number };
};

export const MIN_COLUMNS = 8;
export const MAX_COLUMNS = 320;

/**
 * Lays out a square dot lattice across the panel and picks the source crop
 * that covers it, matching CSS `object-fit: cover` semantics.
 */
export function computeGrid(input: GridInput): Grid {
  const { panelWidth, panelHeight, sourceWidth, sourceHeight } = input;

  if (
    panelWidth <= 0 ||
    panelHeight <= 0 ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    return {
      columns: 0,
      rows: 0,
      cellSize: 0,
      crop: { x: 0, y: 0, width: 0, height: 0 },
    };
  }

  const columns = Math.max(
    MIN_COLUMNS,
    Math.min(MAX_COLUMNS, Math.floor(input.columns)),
  );
  const cellSize = panelWidth / columns;
  const rows = Math.max(1, Math.ceil(panelHeight / cellSize));

  const panelAspect = panelWidth / panelHeight;
  const sourceAspect = sourceWidth / sourceHeight;

  let crop: Grid["crop"];
  if (sourceAspect > panelAspect) {
    // Source is wider than the panel: trim the sides.
    const width = sourceHeight * panelAspect;
    crop = { x: (sourceWidth - width) / 2, y: 0, width, height: sourceHeight };
  } else {
    // Source is taller than the panel: trim top and bottom.
    const height = sourceWidth / panelAspect;
    crop = { x: 0, y: (sourceHeight - height) / 2, width: sourceWidth, height };
  }

  return { columns, rows, cellSize, crop };
}

/**
 * Target distance between dot centres, in CSS pixels.
 *
 * Above roughly 4.5px the eye resolves individual cells rather than integrating
 * them into tone: the screen stops reading as print and starts reading as
 * blocks, and every silhouette picks up a staircase edge. Below about 2px the
 * dots merge into continuous tone and the treatment loses its point.
 */
export const TARGET_DOT_PITCH = 3.4;

/**
 * Columns needed to hold {@link TARGET_DOT_PITCH} across the panel.
 *
 * Derived from the pitch rather than chosen per breakpoint, so density scales
 * with the panel automatically. Width buckets got this wrong at 768px, where the
 * panel is stacked and full-width but was still being given a desktop column
 * count meant for a 500px column.
 */
export function columnsForPanel(panelWidth: number): number {
  if (panelWidth <= 0) return MIN_COLUMNS;
  return Math.max(
    MIN_COLUMNS,
    Math.min(MAX_COLUMNS, Math.round(panelWidth / TARGET_DOT_PITCH)),
  );
}

/**
 * Converts a sampled luminance into ink coverage.
 *
 * Luminance uses the Rec. 601 weights. By default coverage is its inverse, so
 * dark pixels carry the most ink — dark subject on light paper. `invert` flips
 * that for photographs whose subject is light on a dark ground, where the dots
 * must follow the highlights instead.
 *
 * Coverage at or below `floor` is dropped entirely, which keeps the paper clean
 * instead of filling the empty ground with faint dots.
 */
export function inkCoverage(
  red: number,
  green: number,
  blue: number,
  floor: number,
  invert = false,
): number {
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  const coverage = invert ? luminance : 1 - luminance;
  if (coverage <= floor) return 0;
  return (coverage - floor) / (1 - floor);
}

export const ALPHA_LEVELS = 16;

/**
 * Snaps opacity to a fixed ladder. Batching fills by quantized colour keeps
 * the number of canvas state changes bounded regardless of dot count.
 */
export function quantizeAlpha(coverage: number): number {
  if (coverage <= 0) return 0;
  const level = Math.round(coverage * ALPHA_LEVELS);
  if (level <= 0) return 0;
  return Math.min(ALPHA_LEVELS, level) / ALPHA_LEVELS;
}

/**
 * Dot radius grows with the square root of coverage so that *area* — which is
 * what the eye integrates — stays proportional to tone.
 */
export function dotRadius(
  coverage: number,
  cellSize: number,
  scale: number,
): number {
  if (coverage <= 0) return 0;
  return Math.sqrt(Math.min(1, coverage)) * cellSize * scale;
}

/**
 * Smoothstep gate for the top-to-bottom reveal sweep.
 *
 * `progress` walks 0 -> 1 over the whole animation. A row is fully revealed
 * once the leading edge has passed it by `softness`.
 */
export function revealGate(
  rowFraction: number,
  progress: number,
  softness: number,
): number {
  if (progress >= 1) return 1;
  if (progress <= 0) return 0;
  const edge = progress * (1 + softness);
  const t = (edge - rowFraction) / softness;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}
