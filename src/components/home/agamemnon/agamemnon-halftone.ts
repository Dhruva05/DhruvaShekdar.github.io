/**
 * The fine circular dot screen of the canonical Agamemnon poster, as pure data
 * and arithmetic. `agamemnon-halftone-pass.ts` runs the same response on the
 * GPU; this module defines it, lays out the screen-anchored grid and offers a
 * CPU reference that tests compare with the 2D painter that printed the poster.
 *
 * The poster (`public/images/odyssey/agamemnon-bronze-poster-960.webp`) is a
 * DPR-2 capture of `halftone/portrait-field.ts` at rest: the illustration is
 * contain-fitted with 6% gutters above a 72 px rail, sampled as a 106-column
 * lattice of cell averages on its white paper, and each cell prints one round
 * dot on the dark ground. Coverage comes only from encoded Rec. 601 luma; the
 * dot colour is a two-ink ramp, quantized to 4 bits per channel. That
 * quantization, not the source hue, is what prints the occasional oxblood dot.
 */

export type Rgb = readonly [number, number, number];

export const AGAMEMNON_HALFTONE = {
  /** Lattice columns across the contain-fitted 2:3 reference frame. */
  columns: 106,
  /** Dot radius at full coverage, as a fraction of the pitch. */
  dotScale: 0.66,
  /** Coverage at or below this prints no dot, keeping the paper clean. */
  inkFloor: 0.08,
  /** Contrast exponent applied after the floor. */
  gamma: 0.85,
  /** Smallest printed dot area, so narrow gold highlights stay legible. */
  minimumCoverage: 0.42,
  shadow: [20, 18, 16] as Rgb,
  highlight: [245, 215, 157] as Rgb,
  background: [11, 10, 8] as Rgb,
  /** Rec. 601 weights on encoded (not linear) sRGB values, as the 2D sampler used. */
  luma: [0.299, 0.587, 0.114] as Rgb,
  /** The poster fallback's fit inside the stage panel, mirrored from CSS. */
  frameGutter: 0.06,
  /** Room for discovery, instructions and camera controls below the image. */
  railClearance: 112,
  /** Below ~2.4 CSS px the dots merge; above ~4.5 they read as blocks. */
  minPitch: 2.4,
  maxPitch: 4.5,
} as const;

export type HalftoneParameters = typeof AGAMEMNON_HALFTONE;

/** Coverage of one cell from its averaged encoded colour on white paper. */
export function halftoneCoverage(encoded: Rgb, parameters: HalftoneParameters = AGAMEMNON_HALFTONE): number {
  const luma = (encoded[0] * parameters.luma[0] + encoded[1] * parameters.luma[1] + encoded[2] * parameters.luma[2]) / 255;
  const ink = 1 - luma;
  if (ink <= parameters.inkFloor) return 0;
  return ((ink - parameters.inkFloor) / (1 - parameters.inkFloor)) ** parameters.gamma;
}

/** The printed dot for a coverage: radius in pitch units and a 4-bit ramp colour. */
export function halftoneDot(coverage: number, parameters: HalftoneParameters = AGAMEMNON_HALFTONE): { radius: number; color: Rgb } | null {
  if (!(coverage > 0)) return null;
  const clamped = Math.min(1, coverage);
  const color = parameters.shadow.map((shadow, channel) => {
    const value = shadow * clamped + parameters.highlight[channel] * (1 - clamped);
    return (Math.max(0, Math.min(255, Math.round(value))) >> 4) * 17;
  }) as unknown as Rgb;
  return { radius: Math.sqrt(Math.max(clamped, parameters.minimumCoverage)) * parameters.dotScale, color };
}

export type Box = { x: number; y: number; width: number; height: number };

/** The canonical poster's frame inside a stage panel: 2:3, 6% gutters, rail clearance. */
export function posterFrame(panelWidth: number, panelHeight: number, parameters: HalftoneParameters = AGAMEMNON_HALFTONE): Box {
  if (!(panelWidth > 0) || !(panelHeight > 0)) return { x: 0, y: 0, width: 0, height: 0 };
  const safeHeight = parameters.railClearance < panelHeight ? panelHeight - parameters.railClearance : panelHeight;
  const inner = 1 - parameters.frameGutter * 2;
  const scale = Math.min(panelWidth * inner / 2, safeHeight * inner / 3);
  const width = 2 * scale;
  const height = 3 * scale;
  return { x: (panelWidth - width) / 2, y: (safeHeight - height) / 2, width, height };
}

export type HalftoneLayoutInput = {
  /** Canvas CSS size and its offset inside the stage panel. */
  canvasWidth: number;
  canvasHeight: number;
  canvasLeft: number;
  canvasTop: number;
  panelWidth: number;
  panelHeight: number;
  /** Renderer pixel ratio (already capped). */
  pixelRatio: number;
};

export type HalftoneLayout = {
  pixelRatio: number;
  /** Drawing-buffer size, as three.js sets it: floor(CSS × ratio). */
  deviceWidth: number;
  deviceHeight: number;
  pitchCss: number;
  pitchDevice: number;
  /** Grid origin in device pixels from the canvas top-left: the poster frame's corner. */
  origin: readonly [number, number];
  /** First cell index covered (one-cell margin for overlapping neighbours). */
  firstCell: readonly [number, number];
  columns: number;
  rows: number;
  /** Scene target texels per cell edge; the cell value is their average. */
  supersample: number;
  sceneWidth: number;
  sceneHeight: number;
  /** Device-pixel rectangle the scene target covers, for `setViewOffset`. */
  sceneRect: Box;
  /** The poster frame in canvas CSS pixels. */
  frame: Box;
};

/** Scene texels per cell edge: about 1.7 device pixels each, 2–4 per edge. */
export function sceneSupersample(pitchDevice: number): number {
  return Math.max(2, Math.min(4, Math.round(pitchDevice / 1.7)));
}

/**
 * A screen-anchored lattice with the poster's density at the current stage
 * size. Orbit and zoom move the sculpture through it; only a resize moves it.
 *
 * @param pitchMultiplier - Scale the effective column count (default 1.0).
 *   Pass values > 1.0 to produce finer dots for detail-framing close-ups.
 */
export function halftoneLayout(input: HalftoneLayoutInput, parameters: HalftoneParameters = AGAMEMNON_HALFTONE, pitchMultiplier = 1.0): HalftoneLayout {
  const values = Object.values(input);
  if (!values.every(Number.isFinite) || input.canvasWidth <= 0 || input.canvasHeight <= 0 || input.pixelRatio <= 0) {
    throw new RangeError("Halftone layout needs a positive finite canvas and pixel ratio");
  }
  const effectiveColumns = parameters.columns * Math.max(0.5, pitchMultiplier);
  // The toolbar can reserve more space than the canonical poster's rail.
  // Fit to the actual canvas so its reference camera never draws beneath it.
  const framePanelHeight = Math.min(input.panelHeight, input.canvasTop + input.canvasHeight + parameters.railClearance);
  const panelFrame = posterFrame(input.panelWidth, framePanelHeight, parameters);
  const frame = { ...panelFrame, x: panelFrame.x - input.canvasLeft, y: panelFrame.y - input.canvasTop };
  const fallbackPitch = Math.min(input.canvasWidth / 2, input.canvasHeight / 3) * 2 / effectiveColumns;
  const rawPitch = frame.width > 0 ? frame.width / effectiveColumns : fallbackPitch;
  const pitchCss = Math.max(parameters.minPitch, Math.min(parameters.maxPitch, rawPitch));
  const ratio = input.pixelRatio;
  const deviceWidth = Math.floor(input.canvasWidth * ratio);
  const deviceHeight = Math.floor(input.canvasHeight * ratio);
  const pitchDevice = pitchCss * ratio;
  const origin = [frame.x * ratio, frame.y * ratio] as const;
  const first = [Math.floor(-origin[0] / pitchDevice) - 1, Math.floor(-origin[1] / pitchDevice) - 1] as const;
  const last = [Math.floor((deviceWidth - origin[0]) / pitchDevice) + 1, Math.floor((deviceHeight - origin[1]) / pitchDevice) + 1];
  const columns = last[0] - first[0] + 1;
  const rows = last[1] - first[1] + 1;
  const supersample = sceneSupersample(pitchDevice);
  return {
    pixelRatio: ratio,
    deviceWidth,
    deviceHeight,
    pitchCss,
    pitchDevice,
    origin,
    firstCell: first,
    columns,
    rows,
    supersample,
    sceneWidth: columns * supersample,
    sceneHeight: rows * supersample,
    sceneRect: {
      x: origin[0] + first[0] * pitchDevice,
      y: origin[1] + first[1] * pitchDevice,
      width: columns * pitchDevice,
      height: rows * pitchDevice,
    },
    frame,
  };
}

/** GPU memory of the two halftone targets: RGBA16F scene with 24-bit depth, RGBA16F cells. */
export function halftoneTargetBytes(layout: Pick<HalftoneLayout, "sceneWidth" | "sceneHeight" | "columns" | "rows">): number {
  return layout.sceneWidth * layout.sceneHeight * (8 + 4) + layout.columns * layout.rows * 8;
}

/**
 * CPU reference of the screen for one device pixel, given a function that
 * returns a cell's coverage. The GPU pass evaluates the same 3 × 3 neighbourhood:
 * the most opaque overlapping dot wins, antialiased over one device pixel.
 */
export function halftonePixel(
  x: number,
  y: number,
  layout: Pick<HalftoneLayout, "origin" | "pitchDevice">,
  coverageAt: (column: number, row: number) => number,
  parameters: HalftoneParameters = AGAMEMNON_HALFTONE,
): Rgb {
  const gridX = (x + 0.5 - layout.origin[0]) / layout.pitchDevice;
  const gridY = (y + 0.5 - layout.origin[1]) / layout.pitchDevice;
  const column = Math.floor(gridX);
  const row = Math.floor(gridY);
  let alpha = 0;
  let color: Rgb = parameters.background;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const dot = halftoneDot(coverageAt(column + dx, row + dy), parameters);
      if (!dot) continue;
      const centerX = layout.origin[0] + (column + dx + 0.5) * layout.pitchDevice;
      const centerY = layout.origin[1] + (row + dy + 0.5) * layout.pitchDevice;
      const distance = Math.hypot(x + 0.5 - centerX, y + 0.5 - centerY);
      const coverage = Math.max(0, Math.min(1, dot.radius * layout.pitchDevice - distance + 0.5));
      if (coverage > alpha) {
        alpha = coverage;
        color = dot.color;
      }
    }
  }
  return parameters.background.map((value, channel) => value + (color[channel] - value) * alpha) as unknown as Rgb;
}
