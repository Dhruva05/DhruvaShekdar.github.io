import { PORTRAIT_TONE } from "@/content/home";
import { blendFields, type TransitionField } from "./field-transition";
import { SCAN_SOFTNESS, scanInk, type PerceptionFrame } from "./perception-timeline";

import {
  buildCells,
  DARK_SUBJECT_TONE,
  type HalftoneCell,
  type ToneOptions,
} from "./halftone-field";
import {
  columnsForPanel,
  computeGrid,
  MAX_COLUMNS,
  MIN_COLUMNS,
  type Grid,
} from "./halftone-grid";
import {
  computePortraitFit,
  evaluatePortraitFrame,
  fieldWave,
  pointerContribution,
  type PointerField,
  type PortraitFit,
} from "./portrait-frame";
import {
  halftoneRgb,
  resolveHalftoneAppearance,
  type HalftoneAppearance,
  type ResolvedHalftoneAppearance,
} from "./halftone-scene";

export const PORTRAIT_FIELD_TONE: ToneOptions = {
  ...DARK_SUBJECT_TONE,
  ...PORTRAIT_TONE,
  // Renderer calibration: retain the illustrations' cobalt/cyan and magenta
  // chroma instead of pulling their sampled colors toward neutral grey.
  desaturation: 0,
  // Keep the lightly engraved modeling on illuminated limbs and spheres.
  inkFloor: 0.08,
};

// Narrow panels need a denser screen to retain thin connections such as an
// ankle. Larger panels keep the original 3.4px treatment; both remain bounded
// by the shared grid budget rather than attempting source-pixel fidelity.
const NARROW_PANEL_MAX_WIDTH = 390;
const NARROW_TARGET_DOT_PITCH = 2.8;

export type PortraitCell = HalftoneCell & {
  /** Position in the complete source, independent of the panel's placement. */
  u: number;
  v: number;
  sourceColor: readonly [number, number, number];
  /** Smooth spatial weight, not an inferred anatomical depth map. */
  depth: number;
};

export type PortraitField = {
  panelWidth: number;
  panelHeight: number;
  fit: PortraitFit;
  grid: Grid;
  cells: PortraitCell[];
  appearance: ResolvedHalftoneAppearance;
  metadata: {
    sourceWidth: number;
    sourceHeight: number;
    sampleWidth: number;
    sampleHeight: number;
    cellCount: number;
    dotPitch: number;
    tone: ToneOptions;
  };
};

export type PortraitPaintOptions = {
  elapsedSeconds: number;
  reducedMotion: boolean;
  pointer: PointerField | null;
  scan?: PerceptionFrame["scan"];
};

/** Builds the lattice inside the contain-fitted artwork, never across a crop. */
export function computePortraitSampling(
  panelWidth: number,
  panelHeight: number,
  sourceWidth: number,
  sourceHeight: number,
): { fit: PortraitFit; grid: Grid } {
  const fit = computePortraitFit({
    panelWidth,
    panelHeight,
    sourceWidth,
    sourceHeight,
  });
  const grid = computeGrid({
    panelWidth: fit.rest.width,
    panelHeight: fit.rest.height,
    sourceWidth,
    sourceHeight,
    columns: panelWidth <= NARROW_PANEL_MAX_WIDTH
      ? Math.max(
        MIN_COLUMNS,
        Math.min(MAX_COLUMNS, Math.round(fit.rest.width / NARROW_TARGET_DOT_PITCH)),
      )
      : columnsForPanel(fit.rest.width),
  });

  // The two aspect ratios agree by construction. State the whole-source crop
  // explicitly so floating-point rounding cannot trim an edge during sampling.
  if (fit.scale > 0) {
    grid.crop = { x: 0, y: 0, width: sourceWidth, height: sourceHeight };
  }
  return { fit, grid };
}

/**
 * Pure build step for an already-downscaled, opaque RGBA buffer. Its size must
 * match the lattice exactly; original-resolution image data is a caller error.
 */
export function buildPortraitFieldFromPixels(
  pixels: Uint8ClampedArray,
  panelWidth: number,
  panelHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  appearance?: HalftoneAppearance,
): PortraitField {
  const print = resolveHalftoneAppearance(appearance);
  const requestedMinimumCoverage = print.ink?.minimumCoverage ?? 0;
  const minimumCoverage = Number.isFinite(requestedMinimumCoverage)
    ? Math.max(0, Math.min(1, requestedMinimumCoverage)) : 0;
  const { fit, grid } = computePortraitSampling(
    panelWidth,
    panelHeight,
    sourceWidth,
    sourceHeight,
  );
  if (pixels.length !== grid.columns * grid.rows * 4) {
    throw new RangeError("Portrait samples must match the downscaled dot grid");
  }

  const cells = buildCells(pixels, grid, PORTRAIT_FIELD_TONE).map((cell) => {
    const column = Math.floor(cell.x / grid.cellSize);
    const row = Math.floor(cell.y / grid.cellSize);
    const index = (row * grid.columns + column) * 4;
    const u = (column + 0.5) / grid.columns;
    const v = (row + 0.5) / grid.rows;
    // Coverage comes from the original dark-on-white engraving. A dark print
    // ground changes its delivery colors, never the source's coverage or alpha.
    let colorKey = cell.colorKey;
    let color = cell.color;
    if (print.ink) {
      const channels = print.ink.shadow.map((shadow, channel) => {
        const value = shadow * cell.coverage + print.ink!.highlight[channel] * (1 - cell.coverage);
        return Math.max(0, Math.min(255, Math.round(value))) >> 4;
      });
      colorKey = (channels[0] << 8) | (channels[1] << 4) | channels[2];
      color = halftoneRgb(channels.map((value) => value * 17) as [number, number, number]);
    }
    return {
      ...cell,
      colorKey,
      color,
      u,
      v,
      x: u * fit.rest.width,
      // Ceil-rounded row counts must not stretch the source past its fit box.
      y: v * fit.rest.height,
      // Bright metallic facets need enough printed area on a dark ground.
      // This follows paper rejection and never changes sampled coverage, hue,
      // shading, depth, or the edge weights used by the pointer treatment.
      radius: cell.radius * Math.sqrt(Math.max(cell.coverage, minimumCoverage) / cell.coverage) *
        Math.min(1, fit.rest.height / grid.rows / grid.cellSize),
      sourceColor: [pixels[index], pixels[index + 1], pixels[index + 2]] as const,
      depth: Math.sin(Math.PI * u) * Math.sin(Math.PI * v),
    };
  });

  return {
    panelWidth,
    panelHeight,
    fit,
    grid,
    cells,
    appearance: print,
    metadata: {
      sourceWidth,
      sourceHeight,
      sampleWidth: grid.columns,
      sampleHeight: grid.rows,
      cellCount: cells.length,
      dotPitch: grid.cellSize,
      tone: { ...PORTRAIT_FIELD_TONE },
    },
  };
}

type CachedField = { source: string; appearanceKey: string; field: PortraitField };

// Keep only the latest size for each decoded image. Resizing cannot accumulate
// old dot grids, and releasing the image also releases its cached field.
const fieldCache = new WeakMap<HTMLImageElement, CachedField>();

/** Browser scaling and one readback occur only when the source or size changes. */
export function buildPortraitField(
  image: HTMLImageElement,
  panelWidth: number,
  panelHeight: number,
  appearance?: HalftoneAppearance,
): PortraitField {
  const source = image.currentSrc || image.src;
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  const appearanceKey = JSON.stringify(resolveHalftoneAppearance(appearance));
  const cached = fieldCache.get(image);
  if (
    cached?.source === source &&
    cached.appearanceKey === appearanceKey &&
    cached.field.panelWidth === panelWidth &&
    cached.field.panelHeight === panelHeight &&
    cached.field.metadata.sourceWidth === sourceWidth &&
    cached.field.metadata.sourceHeight === sourceHeight
  ) {
    return cached.field;
  }

  const { grid } = computePortraitSampling(
    panelWidth,
    panelHeight,
    sourceWidth,
    sourceHeight,
  );
  if (grid.columns <= 0 || grid.rows <= 0) {
    throw new RangeError("Portrait source and panel dimensions must be positive");
  }

  const buffer = document.createElement("canvas");
  buffer.width = grid.columns;
  buffer.height = grid.rows;
  const sample = buffer.getContext("2d", { willReadFrequently: true });
  if (!sample) throw new Error("Portrait sampling context is unavailable");

  sample.fillStyle = "#ffffff";
  sample.fillRect(0, 0, buffer.width, buffer.height);
  sample.imageSmoothingEnabled = true;
  sample.imageSmoothingQuality = "high";
  // Let the browser select the complete decoded source. With responsive srcset,
  // natural dimensions can be density-corrected CSS dimensions and must not be
  // reused as a source-pixel crop rectangle.
  sample.drawImage(image, 0, 0, buffer.width, buffer.height);
  const { data } = sample.getImageData(0, 0, buffer.width, buffer.height);
  const field = buildPortraitFieldFromPixels(
    data,
    panelWidth,
    panelHeight,
    sourceWidth,
    sourceHeight,
    appearance,
  );
  fieldCache.set(image, { source, appearanceKey, field });
  return field;
}

type Batch = { path: Path2D; color: string };
type BitmapContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type FieldBitmap = {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  diamondCanvas?: HTMLCanvasElement | OffscreenCanvas;
  ratio: number;
  batches: number;
  buckets: Map<string, PortraitCell[]>;
  edges: Map<PortraitCell, number>;
};

const ROUND_HANDLES = 0.5522847498307936;
const BUCKET_SIZE = 24;
const bitmapCache = new WeakMap<PortraitField, FieldBitmap>();
const transitionCache = new WeakMap<PortraitField, TransitionField>();

function createBitmapCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  context: BitmapContext;
} {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (context) return { canvas, context };
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Portrait bitmap context is unavailable");
  return { canvas, context };
}

/** Cubic circle handles continuously collapse into the four diamond edges. */
function appendMark(
  path: Path2D,
  x: number,
  y: number,
  radius: number,
  roundness: number,
): void {
  const handle = radius * roundness;
  path.moveTo(x + radius, y);
  path.bezierCurveTo(x + radius, y + handle, x + handle, y + radius, x, y + radius);
  path.bezierCurveTo(x - handle, y + radius, x - radius, y + handle, x - radius, y);
  path.bezierCurveTo(x - radius, y - handle, x - handle, y - radius, x, y - radius);
  path.bezierCurveTo(x + handle, y - radius, x + radius, y - handle, x + radius, y);
  path.closePath();
}

function paintBatches(context: BitmapContext, batches: Map<string, Batch>): void {
  for (const batch of batches.values()) {
    context.fillStyle = batch.color;
    context.fill(batch.path);
  }
}

function addMark(
  batches: Map<string, Batch>, color: string, x: number, y: number,
  radius: number, roundness = ROUND_HANDLES,
): void {
  let batch = batches.get(color);
  if (!batch) {
    batch = { path: new Path2D(), color };
    batches.set(color, batch);
  }
  appendMark(batch.path, x, y, radius, roundness);
}

export const PORTRAIT_PREPARATION_CHUNK_CELLS = 512;

/**
 * Build identical ordered paths in bounded chunks. Nothing enters the bitmap
 * cache until both complete screens exist; closing the iterator abandons it.
 */
export function* preparePortraitBitmapSteps(
  field: PortraitField,
  devicePixelRatio = 1,
  chunkCells = PORTRAIT_PREPARATION_CHUNK_CELLS,
): Generator<void, FieldBitmap | undefined, void> {
  if (!Number.isInteger(chunkCells) || chunkCells <= 0) {
    throw new RangeError("Portrait preparation chunk size must be a positive integer");
  }
  const ratio = Math.max(1, Math.min(2, devicePixelRatio));
  const cached = bitmapCache.get(field);
  if (cached?.ratio === ratio) return cached;
  const width = Math.round(field.panelWidth * ratio);
  const height = Math.round(field.panelHeight * ratio);
  const { canvas, context } = createBitmapCanvas(width, height);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = halftoneRgb(field.appearance.background);
  context.fillRect(0, 0, field.panelWidth, field.panelHeight);
  const batches = new Map<string, Batch>();
  const diamondBatches = field.appearance.motion === "portrait" ? new Map<string, Batch>() : null;
  const buckets = new Map<string, PortraitCell[]>();
  const edges = new Map<PortraitCell, number>();
  // A zero border represents both missing paper cells and neighbors beyond
  // the artwork. Double precision preserves the former sparse-map values,
  // without allocating coordinate arrays and strings for every neighbor.
  const coverageStride = field.grid.columns + 2;
  const coverage = new Float64Array(coverageStride * (field.grid.rows + 2));
  for (const cell of field.cells) {
    const column = Math.floor(cell.u * field.grid.columns) + 1;
    const row = Math.floor(cell.v * field.grid.rows) + 1;
    coverage[row * coverageStride + column] = cell.coverage;
  }
  let preparedCells = 0;
  for (const cell of field.cells) {
    const x = field.fit.rest.x + cell.x;
    const y = field.fit.rest.y + cell.y;
    addMark(batches, cell.color, x, y, cell.radius);
    // Equal-area diamond screen, blended gently over the round cached screen.
    // Both are rasterized once; animation never reconstructs the complete grid.
    if (diamondBatches) addMark(diamondBatches, cell.color, x, y, cell.radius * Math.sqrt(Math.PI / 2), 0);
    const key = `${Math.floor(x / BUCKET_SIZE)},${Math.floor(y / BUCKET_SIZE)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(cell);
    buckets.set(key, bucket);
    const column = Math.floor(cell.u * field.grid.columns) + 1;
    const row = Math.floor(cell.v * field.grid.rows) + 1;
    const index = row * coverageStride + column;
    edges.set(cell, Math.max(
      Math.abs(cell.coverage - coverage[index - 1]),
      Math.abs(cell.coverage - coverage[index + 1]),
      Math.abs(cell.coverage - coverage[index - coverageStride]),
      Math.abs(cell.coverage - coverage[index + coverageStride]),
    ));
    preparedCells += 1;
    if (preparedCells % chunkCells === 0) yield;
  }
  paintBatches(context, batches);
  let diamondCanvas: FieldBitmap["diamondCanvas"];
  if (diamondBatches) {
    const diamond = createBitmapCanvas(width, height);
    diamondCanvas = diamond.canvas;
    diamond.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    diamond.context.fillStyle = halftoneRgb(field.appearance.background);
    diamond.context.fillRect(0, 0, field.panelWidth, field.panelHeight);
    paintBatches(diamond.context, diamondBatches);
  }
  const bitmap = { canvas, diamondCanvas, ratio, batches: batches.size, buckets, edges };
  bitmapCache.set(field, bitmap);
  return bitmap;
}

/** Default scenes drain the same builder synchronously, retaining their path. */
export function preparePortraitBitmap(field: PortraitField, devicePixelRatio = 1): FieldBitmap {
  const ratio = Math.max(1, Math.min(2, devicePixelRatio));
  const cached = bitmapCache.get(field);
  if (cached?.ratio === ratio) return cached;
  const preparation = preparePortraitBitmapSteps(field, devicePixelRatio);
  let result = preparation.next();
  while (!result.done) result = preparation.next();
  if (!result.value) throw new Error("Portrait bitmap preparation was canceled");
  return result.value;
}

/** Only buckets intersecting the lens are visited, including dot-edge padding. */
function lensCells(field: PortraitField, bitmap: FieldBitmap, pointer: PointerField): PortraitCell[] {
  const radius = pointer.radius + field.grid.cellSize * 2;
  const cells: PortraitCell[] = [];
  for (let row = Math.floor((pointer.y - radius) / BUCKET_SIZE); row <= Math.floor((pointer.y + radius) / BUCKET_SIZE); row += 1) {
    for (let column = Math.floor((pointer.x - radius) / BUCKET_SIZE); column <= Math.floor((pointer.x + radius) / BUCKET_SIZE); column += 1) {
      for (const cell of bitmap.buckets.get(`${column},${row}`) ?? []) {
        const dx = field.fit.rest.x + cell.x - pointer.x;
        const dy = field.fit.rest.y + cell.y - pointer.y;
        if (dx * dx + dy * dy <= radius * radius) cells.push(cell);
      }
    }
  }
  return cells;
}

/** The settled subject stays fixed; only the local lens rebuilds dot paths. */
export function paintPortraitField(
  context: CanvasRenderingContext2D,
  field: PortraitField,
  options: PortraitPaintOptions,
): number {
  const bitmap = preparePortraitBitmap(field, context.getTransform().a);
  if (field.appearance.motion === "portrait") {
    return paintMovingPortrait(context, field, bitmap, options);
  }
  context.save();
  context.globalAlpha = 1;
  // Also marks exactly one frame for the existing paint/lifecycle audit.
  context.fillStyle = halftoneRgb(field.appearance.background);
  context.fillRect(0, 0, field.panelWidth, field.panelHeight);
  context.drawImage(bitmap.canvas, 0, 0, field.panelWidth, field.panelHeight);
  const pointer = options.reducedMotion ? null : options.pointer;
  if (!pointer || pointer.amount <= 0 || pointer.radius <= 0) {
    if (options.scan) shadeScan(context, field, options.scan);
    context.restore();
    return bitmap.batches;
  }
  context.beginPath();
  context.arc(pointer.x, pointer.y, pointer.radius, 0, Math.PI * 2);
  context.clip();
  // Avoid a second fillRect: the audit counts that as another complete frame.
  context.fillStyle = halftoneRgb(field.appearance.background);
  context.fill();
  const batches = new Map<string, Batch>();
  for (const cell of lensCells(field, bitmap, pointer)) {
    const x = field.fit.rest.x + cell.x;
    const y = field.fit.rest.y + cell.y;
    const response = pointerContribution(x, y, pointer);
    const strength = Math.min(1, response.swell * 2);
    const roundness = ROUND_HANDLES * (1 - strength);
    const area = 2 + 2.4 * roundness - 0.6 * roundness * roundness;
    const radius = cell.radius * Math.sqrt(Math.PI / area) *
      (1 + (bitmap.edges.get(cell) ?? 0) * strength * 0.35);
    addMark(batches, cell.color, x, y, radius, roundness);
  }
  paintBatches(context, batches);
  context.restore();
  if (options.scan) shadeScan(context, field, options.scan);
  return bitmap.batches + batches.size;
}

/** Two cached screens carry the depth drift; only pointer-local paths rebuild. */
function paintMovingPortrait(
  context: CanvasRenderingContext2D,
  field: PortraitField,
  bitmap: FieldBitmap,
  options: PortraitPaintOptions,
): number {
  const frame = evaluatePortraitFrame(field.fit, options.elapsedSeconds, { reducedMotion: options.reducedMotion });
  const { rest } = field.fit;
  const scale = frame.box.width / rest.width;
  // A common wave offset moves the entire engraving, rather than deforming
  // anatomical parts. The existing fit reserves this amplitude in its gutters.
  const wave = frame.still ? { x: 0, y: 0 } : fieldWave(rest.width / 2, rest.height / 2, options.elapsedSeconds);
  const offsetX = frame.box.x - rest.x * scale + wave.x;
  const offsetY = frame.box.y - rest.y * scale + wave.y;
  const shape = frame.dotShape * 0.28;
  context.save();
  context.globalAlpha = 1;
  context.fillStyle = halftoneRgb(field.appearance.background);
  context.fillRect(0, 0, field.panelWidth, field.panelHeight);
  context.drawImage(bitmap.canvas, offsetX, offsetY, field.panelWidth * scale, field.panelHeight * scale);
  if (bitmap.diamondCanvas && shape > 0) {
    context.globalAlpha = shape;
    context.drawImage(bitmap.diamondCanvas, offsetX, offsetY, field.panelWidth * scale, field.panelHeight * scale);
    context.globalAlpha = 1;
  }
  const pointer = frame.still ? null : options.pointer;
  let lensBatches = 0;
  if (pointer && pointer.amount > 0 && pointer.radius > 0) {
    context.beginPath();
    context.arc(pointer.x, pointer.y, pointer.radius, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = halftoneRgb(field.appearance.background);
    context.fill();
    const batches = new Map<string, Batch>();
    const localPointer = {
      ...pointer,
      x: (pointer.x - offsetX) / scale,
      y: (pointer.y - offsetY) / scale,
      radius: pointer.radius / scale,
    };
    for (const cell of lensCells(field, bitmap, localPointer)) {
      const x = offsetX + (rest.x + cell.x) * scale;
      const y = offsetY + (rest.y + cell.y) * scale;
      const response = pointerContribution(x, y, pointer);
      const strength = Math.min(1, response.swell * 2);
      const roundness = ROUND_HANDLES * (1 - Math.max(shape, strength));
      const area = 2 + 2.4 * roundness - 0.6 * roundness * roundness;
      const radius = cell.radius * scale * Math.sqrt(Math.PI / area) *
        (1 + (bitmap.edges.get(cell) ?? 0) * strength * 0.35);
      addMark(batches, cell.color, x, y, radius, roundness);
    }
    paintBatches(context, batches);
    lensBatches = batches.size;
  }
  context.restore();
  if (options.scan) shadeScan(context, field, options.scan);
  return bitmap.batches + lensBatches;
}

/** Background-color masking dims cached dots without revisiting their paths. */
function shadeScan(context: CanvasRenderingContext2D, field: PortraitField, scan: PerceptionFrame["scan"]): void {
  if (scan.y >= 1 + SCAN_SOFTNESS && scan.aboveInk === 1) return;
  const { rest } = field.fit;
  context.save();
  const gradient = context.createLinearGradient(0, rest.y + (scan.y - SCAN_SOFTNESS) * rest.height,
    0, rest.y + scan.y * rest.height);
  for (let index = 0; index <= 8; index += 1) {
    const position = index / 8;
    const ink = scanInk(scan, scan.y - SCAN_SOFTNESS + position * SCAN_SOFTNESS);
    gradient.addColorStop(position, halftoneRgb(field.appearance.background, 1 - ink));
  }
  context.globalAlpha = 1;
  context.fillStyle = gradient;
  context.beginPath();
  context.rect(0, rest.y, field.panelWidth, rest.height);
  context.fill();
  context.restore();
}

function transitionField(field: PortraitField): TransitionField {
  const cached = transitionCache.get(field);
  if (cached) return cached;
  // O3 interpolates sourceColor. Supply the actual printed RGB, rather than raw
  // image samples, so both endpoints exactly match the settled tone mapping.
  const value = { grid: field.grid, cells: field.cells.map((cell) => ({
    ...cell,
    sourceColor: [
      ((cell.colorKey >> 8) & 15) * 17,
      ((cell.colorKey >> 4) & 15) * 17,
      (cell.colorKey & 15) * 17,
    ] as const,
  })) };
  transitionCache.set(field, value);
  return value;
}

/** Transient fields are drawn directly, never retained as bitmap caches. */
export function paintPortraitTransition(
  context: CanvasRenderingContext2D, from: PortraitField, to: PortraitField, progress: number,
  scan?: PerceptionFrame["scan"],
): PortraitField {
  const blended = blendFields(transitionField(from), transitionField(to), progress);
  const cells: PortraitCell[] = blended.map((cell) => ({
    ...cell, x: cell.u * to.fit.rest.width, y: cell.v * to.fit.rest.height,
    rowFraction: cell.v, coverage: 0, depth: 0,
  }));
  const background = from.appearance.background.map((value, channel) =>
    value * (1 - Math.max(0, Math.min(1, progress))) + to.appearance.background[channel] * Math.max(0, Math.min(1, progress)),
  ) as [number, number, number];
  const transitional = { ...to, cells, appearance: { ...to.appearance, background } };
  context.save();
  context.globalAlpha = 1;
  context.fillStyle = halftoneRgb(background);
  context.fillRect(0, 0, to.panelWidth, to.panelHeight);
  const batches = new Map<string, Batch>();
  for (const cell of cells) addMark(batches, cell.color,
    to.fit.rest.x + cell.x, to.fit.rest.y + cell.y, cell.radius);
  paintBatches(context, batches);
  context.restore();
  if (scan) shadeScan(context, transitional, {
    ...scan,
    aboveInk: 1 - (1 - scan.aboveInk) * progress,
    belowInk: 1 - (1 - scan.belowInk) * progress,
  });
  return transitional;
}
