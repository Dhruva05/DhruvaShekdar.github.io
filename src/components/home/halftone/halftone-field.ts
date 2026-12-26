import {
  ALPHA_LEVELS,
  dotRadius,
  inkCoverage,
  quantizeAlpha,
  revealGate,
  type Grid,
} from "./halftone-grid";

/**
 * One dot in the field. Cells are built once per source-and-size pair, then
 * repainted cheaply on every animation frame.
 */
export type HalftoneCell = {
  /** Dot centre in CSS pixels. */
  x: number;
  y: number;
  /** Vertical position as a 0..1 fraction, used by the reveal sweep. */
  rowFraction: number;
  coverage: number;
  radius: number;
  /** Packed 4-bit-per-channel colour, used as a fill batching key. */
  colorKey: number;
  color: string;
};

export type ToneOptions = {
  /** Remap the supplied etchings into the reference's blue-and-black print. */
  palette?: "cobalt";
  /** Coverage below this is discarded, keeping the empty ground clean. */
  inkFloor: number;
  /**
   * Contrast curve applied after the floor. Below 1 lifts mid-tones into a
   * denser field; above 1 pushes them back toward the paper.
   */
  gamma: number;
  /** Dot radius as a fraction of the cell pitch at full coverage. */
  dotScale: number;
  /** 0 keeps source hue, 1 is fully desaturated toward ink. */
  desaturation: number;
  /**
   * Mean channel value of the lightest ink, 0-255. Dots get darker as coverage
   * rises; this caps how pale the faintest dot may be.
   */
  inkCeiling: number;
  /** True when the subject is light on a dark ground. */
  invert: boolean;
};

/** For photographs of a dark subject on a light ground. */
export const DARK_SUBJECT_TONE: ToneOptions = {
  inkFloor: 0.16,
  gamma: 0.85,
  dotScale: 0.66,
  desaturation: 0.22,
  inkCeiling: 150,
  invert: false,
};

/**
 * For photographs of a light subject on a dark ground. The floor throws the
 * dark ground away so the panel stays paper-white, and the low gamma recovers
 * the mid-tones that inversion would otherwise leave almost blank.
 */
export const LIGHT_SUBJECT_TONE: ToneOptions = {
  inkFloor: 0.1,
  gamma: 0.6,
  dotScale: 0.66,
  desaturation: 0.1,
  inkCeiling: 140,
  invert: true,
};

export const DEFAULT_TONE = DARK_SUBJECT_TONE;

const clampChannel = (value: number): number =>
  value < 0 ? 0 : value > 255 ? 255 : value;

/**
 * Samples a downscaled frame into dot cells.
 *
 * `pixels` must be RGBA data of exactly `grid.columns * grid.rows` pixels —
 * the browser's own image scaler does the averaging, so no per-source-pixel
 * work happens here.
 */
export function buildCells(
  pixels: Uint8ClampedArray,
  grid: Grid,
  tone: ToneOptions = DEFAULT_TONE,
): HalftoneCell[] {
  const { columns, rows, cellSize } = grid;
  const cells: HalftoneCell[] = [];
  if (columns <= 0 || rows <= 0) return cells;

  const half = cellSize / 2;

  for (let row = 0; row < rows; row += 1) {
    const rowOffset = row * columns;
    const y = row * cellSize + half;
    const rowFraction = rows === 1 ? 0 : row / (rows - 1);

    for (let column = 0; column < columns; column += 1) {
      const index = (rowOffset + column) * 4;
      const red = pixels[index];
      const green = pixels[index + 1];
      const blue = pixels[index + 2];

      const sampled = inkCoverage(red, green, blue, tone.inkFloor, tone.invert);
      if (sampled <= 0) continue;

      const coverage = tone.gamma === 1 ? sampled : sampled ** tone.gamma;
      if (coverage <= 0) continue;

      const radius = dotRadius(coverage, cellSize, tone.dotScale);
      if (radius <= 0) continue;

      // Keep the source hue but take darkness from coverage rather than from
      // the sampled luminance. Without this, an inverted source (bright subject
      // on a dark ground) would print its highlights as pale grey instead of
      // ink, and the panel would read as a washed-out negative.
      const mean = (red + green + blue) / 3;
      const pull = tone.desaturation;
      let r = red + (mean - red) * pull;
      let g = green + (mean - green) * pull;
      let b = blue + (mean - blue) * pull;

      const currentMean = (r + g + b) / 3;
      const targetMean = Math.min(tone.inkCeiling, (1 - coverage) * 250);
      if (currentMean > 0) {
        const rescale = targetMean / currentMean;
        r *= rescale;
        g *= rescale;
        b *= rescale;
      } else {
        r = g = b = targetMean;
      }

      if (tone.palette === "cobalt") {
        // Cyan highlights, saturated blue midtones, almost-black shadows.
        // The transfer follows coverage, so the engraving's shading survives.
        const shadow = Math.max(0, Math.min(1, (coverage - 0.7) / 0.28));
        r = 5 * shadow;
        g = 96 * (1 - shadow) + 15 * shadow;
        b = 255 * (1 - shadow) + 30 * shadow;
      }

      // 4 bits per channel is indistinguishable at this dot size and collapses
      // thousands of cells into a few dozen fill batches.
      const quantR = clampChannel(r) >> 4;
      const quantG = clampChannel(g) >> 4;
      const quantB = clampChannel(b) >> 4;

      cells.push({
        x: column * cellSize + half,
        y,
        rowFraction,
        coverage,
        radius,
        colorKey: (quantR << 8) | (quantG << 4) | quantB,
        color: `rgb(${(quantR << 4) | quantR},${(quantG << 4) | quantG},${
          (quantB << 4) | quantB
        })`,
      });
    }
  }

  return cells;
}

export type PaintOptions = {
  /** 0..1 reveal progress. 1 paints the complete field. */
  progress: number;
  /** Height of the reveal's soft leading edge, as a fraction of the panel. */
  softness: number;
  background: string;
  /**
   * Optional pointer focus, in the same CSS pixel space as the cells.
   *
   * Dots inside `radius` swell toward full coverage, as if the plate were being
   * burnished under the cursor. Only inked cells exist, so the effect is
   * confined to the subject and the paper around it stays clean.
   */
  focus?: PaintFocus | null;
};

export type PaintFocus = {
  x: number;
  y: number;
  /** CSS pixel radius of the effect. */
  radius: number;
  /** Extra dot radius at the centre, as a fraction. 0 disables the effect. */
  strength: number;
};

export const DEFAULT_PAINT: Omit<PaintOptions, "progress"> = {
  softness: 0.32,
  background: "#ffffff",
  focus: null,
};

/**
 * Falloff for the pointer focus: 1 at the centre, 0 at the rim, smooth at both.
 *
 * Takes squared distance so the caller never needs a square root. A linear
 * falloff would leave a visible hard circle at the rim.
 */
export function focusFalloff(
  distanceSquared: number,
  radius: number,
): number {
  if (radius <= 0) return 0;
  const t = 1 - distanceSquared / (radius * radius);
  if (t <= 0) return 0;
  return t * t;
}

type Batch = {
  path: Path2D;
  color: string;
};

/**
 * Paints the dot field, batching every dot that shares a quantized colour and
 * opacity level into a single `Path2D` fill.
 *
 * Cost is O(cells) path commands but only O(unique colours x 16) fill calls,
 * which is what keeps the reveal sweep smooth on a low-power GPU.
 */
export function paintCells(
  context: CanvasRenderingContext2D,
  cells: HalftoneCell[],
  panelWidth: number,
  panelHeight: number,
  options: PaintOptions,
): number {
  const { progress, softness, background, focus } = options;
  const active = focus && focus.strength > 0 && focus.radius > 0 ? focus : null;

  context.save();
  context.globalAlpha = 1;
  context.fillStyle = background;
  context.fillRect(0, 0, panelWidth, panelHeight);

  const batches = new Map<number, Batch>();

  for (const cell of cells) {
    const gate = revealGate(cell.rowFraction, progress, softness);
    if (gate <= 0) continue;

    let boost = 0;
    if (active) {
      const dx = cell.x - active.x;
      const dy = cell.y - active.y;
      boost = focusFalloff(dx * dx + dy * dy, active.radius) * active.strength;
    }

    // The swell reads as more ink, so lift opacity with it as well as radius.
    // Radius alone makes the dots look inflated rather than darker.
    const alpha = quantizeAlpha(
      Math.min(1, cell.coverage * gate * (1 + boost * 0.55)),
    );
    if (alpha <= 0) continue;

    const level = Math.round(alpha * ALPHA_LEVELS);
    const key = (cell.colorKey << 5) | level;

    let batch = batches.get(key);
    if (!batch) {
      batch = { path: new Path2D(), color: cell.color };
      batches.set(key, batch);
    }

    const radius = cell.radius * (0.55 + 0.45 * gate) * (1 + boost);
    batch.path.moveTo(cell.x + radius, cell.y);
    batch.path.arc(cell.x, cell.y, radius, 0, Math.PI * 2);
  }

  for (const [key, batch] of batches) {
    context.globalAlpha = (key & 31) / ALPHA_LEVELS;
    context.fillStyle = batch.color;
    context.fill(batch.path);
  }

  context.restore();
  return batches.size;
}
