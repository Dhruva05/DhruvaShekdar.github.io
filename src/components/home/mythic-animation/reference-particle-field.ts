import { MYTHIC_CONFIG, type MythicPalette } from "./config";
import {
  PRINT_CELL_SIZE,
  PRINT_PALETTES,
  PRINT_PAPER,
  calculateReferencePlacement,
  clampByte,
  quantizeOpacity,
  quantizePrintColor,
  rgbLuminance,
  type PrintScene,
  type Rgb,
} from "./print-halftone";
import { clamp, stepSpring, type ForcePointer, type SpringNumber } from "./physics";
import {
  configureReferenceMotion,
  constrainTransformToViewport,
  createReferenceMotion,
  stepReferenceMotion,
  transformForRole,
  type MotionBounds,
  type MovingRole,
  type ReferenceMotionState,
  type RoleAnchor,
  type RoleTransform,
} from "./reference-motion";

export type ReferenceScene = PrintScene;

type PrintCell = {
  index: number;
  x: number;
  y: number;
  radius: number;
  paletteIndex: number;
  color: string;
  backgroundColor: string;
  opacity: number;
  backgroundRadius: number;
  backgroundOpacity: number;
  detailScore: number;
  seed: number;
  role: MovingRole | null;
  drawInLayer: boolean;
};

type ParticleRole = MovingRole | "ambient";

type CachedLayerTransform = RoleTransform & {
  cosine: number;
  sine: number;
};

type ReferenceParticle = {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  paletteIndex: number;
  color: string;
  radius: number;
  seed: number;
  role: ParticleRole;
  targetX: number;
  targetY: number;
};

type MovingLayer = {
  role: MovingRole;
  raster: HTMLCanvasElement;
  anchor: RoleAnchor;
  bounds: MotionBounds;
  radius: number;
  transform: CachedLayerTransform;
};

export type ReferenceParticleField = {
  kind: ReferenceScene;
  image: HTMLImageElement;
  raster: HTMLCanvasElement;
  width: number;
  height: number;
  particles: ReferenceParticle[];
  particleGroups: ReferenceParticle[][];
  layers: MovingLayer[];
  layerMap: Map<MovingRole, MovingLayer>;
  motion: ReferenceMotionState;
  breatheX: SpringNumber;
  breatheY: SpringNumber;
  pointer: ForcePointer;
  time: number;
};

type Placement = ReturnType<typeof calculateReferencePlacement>;
type SourcePoint = { u: number; v: number };

export type ReferenceMaskClassification = {
  role: MovingRole;
  drawInLayer: boolean;
};

const MAX_PARTICLES = 220;

const SISYPHUS_ROCK_VISIBLE = [
  [0.57, 0.065],
  [0.74, 0.06],
  [0.83, 0.12],
  [0.88, 0.23],
  [0.865, 0.39],
  [0.79, 0.51],
  [0.69, 0.545],
  [0.57, 0.525],
  [0.47, 0.46],
  [0.415, 0.36],
  [0.42, 0.25],
  [0.47, 0.15],
] as const;

const SISYPHUS_ROCK_REMOVAL = [
  [0.54, 0.035],
  [0.77, 0.035],
  [0.87, 0.1],
  [0.91, 0.22],
  [0.9, 0.43],
  [0.82, 0.56],
  [0.69, 0.59],
  [0.54, 0.56],
  [0.43, 0.49],
  [0.38, 0.39],
  [0.38, 0.22],
  [0.44, 0.1],
] as const;

const SISYPHUS_FIGURE = [
  [0.48, 0.477],
  [0.566, 0.498],
  [0.548, 0.585],
  [0.579, 0.626],
  [0.561, 0.758],
  [0.528, 0.755],
  [0.51, 0.69],
  [0.48, 0.79],
  [0.455, 0.782],
  [0.48, 0.657],
  [0.476, 0.575],
] as const;

const SISYPHUS_HILL = [
  [1, 0.21],
  [0.914, 0.286],
  [0.86, 0.37],
  [0.82, 0.45],
  [0.76, 0.525],
  [0.675, 0.59],
  [0.59, 0.69],
  [0.49, 0.795],
  [0.405, 0.865],
  [0.32, 0.935],
  [0.22, 1],
  [1, 1],
] as const;

const ICARUS_BODY = [
  [0.455, 0.345],
  [0.535, 0.355],
  [0.555, 0.415],
  [0.62, 0.455],
  [0.7, 0.52],
  [0.74, 0.615],
  [0.69, 0.65],
  [0.66, 0.72],
  [0.675, 0.79],
  [0.61, 0.815],
  [0.565, 0.69],
  [0.575, 0.805],
  [0.53, 0.82],
  [0.49, 0.7],
  [0.415, 0.655],
  [0.37, 0.555],
  [0.4, 0.445],
  [0.43, 0.395],
] as const;

const ICARUS_TORSO = [
  [0.445, 0.36],
  [0.535, 0.35],
  [0.59, 0.43],
  [0.63, 0.52],
  [0.61, 0.63],
  [0.555, 0.68],
  [0.47, 0.66],
  [0.395, 0.56],
  [0.405, 0.445],
] as const;

const ICARUS_LEFT_ARM = [
  [0.355, 0.39],
  [0.405, 0.365],
  [0.465, 0.39],
  [0.505, 0.455],
  [0.48, 0.515],
  [0.425, 0.505],
  [0.385, 0.455],
] as const;

const ICARUS_RIGHT_ARM = [
  [0.535, 0.43],
  [0.595, 0.445],
  [0.655, 0.49],
  [0.72, 0.535],
  [0.755, 0.605],
  [0.73, 0.645],
  [0.675, 0.625],
  [0.62, 0.565],
  [0.555, 0.525],
] as const;

const ICARUS_LEFT_LEG = [
  [0.455, 0.61],
  [0.535, 0.605],
  [0.57, 0.69],
  [0.555, 0.785],
  [0.525, 0.83],
  [0.485, 0.795],
  [0.47, 0.705],
] as const;

const ICARUS_RIGHT_LEG = [
  [0.535, 0.605],
  [0.62, 0.61],
  [0.665, 0.68],
  [0.69, 0.775],
  [0.645, 0.825],
  [0.595, 0.785],
  [0.565, 0.69],
] as const;

const ICARUS_LEFT_WING = [
  [0.045, 0.17],
  [0.155, 0.02],
  [0.225, 0],
  [0.3, 0.17],
  [0.4, 0.19],
  [0.445, 0.27],
  [0.435, 0.35],
  [0.51, 0.41],
  [0.42, 0.485],
  [0.3, 0.435],
  [0.215, 0.505],
  [0.1, 0.405],
  [0.055, 0.225],
] as const;

const ICARUS_RIGHT_WING = [
  [0.535, 0.475],
  [0.63, 0.5],
  [0.72, 0.535],
  [0.79, 0.6],
  [0.825, 0.71],
  [0.89, 0.86],
  [0.865, 0.934],
  [0.78, 0.845],
  [0.68, 0.785],
  [0.62, 0.69],
  [0.55, 0.62],
] as const;

function deterministicUnit(x: number, y: number, seed: number) {
  const raw = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return raw - Math.floor(raw);
}

function drawDiamondPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
) {
  context.moveTo(x, y - radius);
  context.lineTo(x + radius, y);
  context.lineTo(x, y + radius);
  context.lineTo(x - radius, y);
  context.closePath();
}

function pixelAt(data: Uint8ClampedArray, width: number, x: number, y: number): Rgb {
  const index = (y * width + x) * 4;
  return [data[index], data[index + 1], data[index + 2]];
}

function contrastAt(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
) {
  const center = rgbLuminance(pixelAt(data, width, x, y));
  const right = rgbLuminance(pixelAt(data, width, Math.min(width - 1, x + 2), y));
  const below = rgbLuminance(pixelAt(data, width, x, Math.min(height - 1, y + 2)));
  const left = rgbLuminance(pixelAt(data, width, Math.max(0, x - 2), y));
  return Math.abs(center - right) + Math.abs(center - below) + Math.abs(center - left);
}

function createBlurredLuminance(
  imageData: ImageData,
  width: number,
  height: number,
) {
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    for (let x = 1; x <= width; x += 1) {
      rowSum += rgbLuminance(pixelAt(imageData.data, width, x - 1, y - 1));
      integral[y * stride + x] = integral[(y - 1) * stride + x] + rowSum;
    }
  }

  const radius = Math.max(3, Math.round(Math.min(width, height) * 0.018));
  const blurred = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width - 1, x + radius);
      const sum =
        integral[(bottom + 1) * stride + right + 1] -
        integral[top * stride + right + 1] -
        integral[(bottom + 1) * stride + left] +
        integral[top * stride + left];
      blurred[y * width + x] =
        sum / ((right - left + 1) * (bottom - top + 1));
    }
  }
  return blurred;
}

function pointInPolygon(
  point: SourcePoint,
  polygon: readonly (readonly [number, number])[],
) {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current, current += 1) {
    const [currentX, currentY] = polygon[current];
    const [previousX, previousY] = polygon[previous];
    const crosses =
      currentY > point.v !== previousY > point.v &&
      point.u <
        ((previousX - currentX) * (point.v - currentY)) /
          (previousY - currentY || Number.EPSILON) +
          currentX;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInCapsule(
  point: SourcePoint,
  start: SourcePoint,
  end: SourcePoint,
  radius: number,
) {
  const segmentX = end.u - start.u;
  const segmentY = end.v - start.v;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  const projection = clamp(
    ((point.u - start.u) * segmentX + (point.v - start.v) * segmentY) /
      Math.max(lengthSquared, Number.EPSILON),
    0,
    1,
  );
  const closestX = start.u + segmentX * projection;
  const closestY = start.v + segmentY * projection;
  return Math.hypot(point.u - closestX, point.v - closestY) <= radius;
}

function sourcePoint(x: number, y: number, placement: Placement): SourcePoint {
  return {
    u: (x - placement.x) / placement.width,
    v: (y - placement.y) / placement.height,
  };
}

export function classifyReferenceCell(
  scene: ReferenceScene,
  point: SourcePoint,
  luminance: number,
  contrast: number,
  residual = 0,
  chroma = 0,
): ReferenceMaskClassification | null {
  if (point.u < 0 || point.u > 1 || point.v < 0 || point.v > 1) return null;

  if (scene === "sisyphus") {
    if (
      pointInCapsule(
        point,
        { u: 0.498, v: 0.581 },
        { u: 0.486, v: 0.493 },
        0.024,
      )
    ) {
      return {
        role: "sisyphus-character",
        drawInLayer: luminance < 145 || contrast > 18 || residual > 16,
      };
    }
    if (
      pointInCapsule(
        point,
        { u: 0.525, v: 0.582 },
        { u: 0.563, v: 0.505 },
        0.024,
      )
    ) {
      return {
        role: "sisyphus-character",
        drawInLayer: luminance < 145 || contrast > 18 || residual > 16,
      };
    }
    if (pointInPolygon(point, SISYPHUS_FIGURE)) {
      return {
        role: "sisyphus-character",
        drawInLayer: luminance < 152 || contrast > 17 || residual > 15,
      };
    }
    if (pointInPolygon(point, SISYPHUS_ROCK_REMOVAL)) {
      return {
        role: "sisyphus-rock",
        drawInLayer:
          pointInPolygon(point, SISYPHUS_ROCK_VISIBLE) &&
          ((luminance < 175 && chroma < 52) ||
            contrast > 22 ||
            residual > 18),
      };
    }
    return null;
  }

  const estimatedBackground = clampByte(226 - point.u * 72 - point.v * 42);
  const belongsToDrawing =
    contrast > 9 ||
    residual > 14 ||
    Math.abs(luminance - estimatedBackground) > 23 ||
    luminance < 112;
  if (pointInPolygon(point, ICARUS_LEFT_ARM)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_RIGHT_ARM)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_LEFT_LEG)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_RIGHT_LEG)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_TORSO)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_BODY)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_LEFT_WING)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  if (pointInPolygon(point, ICARUS_RIGHT_WING)) {
    return { role: "icarus-character", drawInLayer: belongsToDrawing };
  }
  return null;
}

function cleanBackgroundColor(
  field: ReferenceParticleField,
  point: SourcePoint,
  x: number,
  y: number,
): Rgb {
  const canvasU = x / Math.max(1, field.width);
  const canvasV = y / Math.max(1, field.height);
  const grain = deterministicUnit(x, y, field.kind === "icarus" ? 31 : 27) - 0.5;

  if (field.kind === "icarus") {
    const gray = clampByte(221 - canvasU * 68 - canvasV * 22 + grain * 9);
    return [gray, gray, gray];
  }

  if (pointInPolygon(point, SISYPHUS_HILL)) {
    const strata =
      Math.sin(point.u * 82 + point.v * 31) * 0.5 +
      Math.cos(point.v * 97 - point.u * 19) * 0.5;
    const stone = clamp(0.3 + grain * 0.55 + strata * 0.18, 0, 1);
    return [
      clampByte(11 + stone * 55),
      clampByte(15 + stone * 58),
      clampByte(30 + stone * 62),
    ];
  }

  const distance = Math.hypot((canvasU - 0.82) * 0.88, canvasV - 0.7);
  const glow = clamp(1 - distance / 0.9, 0, 1);
  return [
    clampByte(17 + glow * 218 + grain * 5),
    clampByte(23 + glow * 207 + grain * 5),
    clampByte(48 + glow * 32 + grain * 4),
  ];
}

function roleAnchor(role: MovingRole, placement: Placement): RoleAnchor {
  const anchors: Record<MovingRole, readonly [number, number]> = {
    "sisyphus-rock": [0.644, 0.303],
    "sisyphus-character": [0.51, 0.635],
    "icarus-character": [0.48, 0.5],
  };
  const [u, v] = anchors[role];
  return {
    x: placement.x + placement.width * u,
    y: placement.y + placement.height * v,
  };
}

function createPrintCells(
  field: ReferenceParticleField,
  imageData: ImageData,
  placement: Placement,
) {
  const cells: PrintCell[] = [];
  const step = PRINT_CELL_SIZE;
  const blurredLuminance = createBlurredLuminance(
    imageData,
    field.width,
    field.height,
  );
  let index = 0;

  for (let y = 1; y < field.height; y += step) {
    for (let x = 1; x < field.width; x += step) {
      const source = pixelAt(imageData.data, field.width, x, y);
      const luminance = rgbLuminance(source);
      const residual = Math.abs(
        luminance - blurredLuminance[y * field.width + x],
      );
      const chroma = Math.max(...source) - Math.min(...source);
      const darkness = 1 - luminance / 255;
      const contrast = contrastAt(imageData.data, field.width, field.height, x, y);
      const contrastWeight = clamp(contrast / 150, 0, 1);
      const gridX = Math.floor(x / step);
      const gridY = Math.floor(y / step);
      const quantized = quantizePrintColor(field.kind, source, gridX, gridY);
      const point = sourcePoint(x, y, placement);
      const classification = classifyReferenceCell(
        field.kind,
        point,
        luminance,
        contrast,
        residual,
        chroma,
      );
      const backgroundSource = cleanBackgroundColor(field, point, x, y);
      const background = quantizePrintColor(
        field.kind,
        backgroundSource,
        gridX,
        gridY,
      );
      const backgroundDarkness = 1 - rgbLuminance(backgroundSource) / 255;
      const backgroundSeed = deterministicUnit(x, y, field.kind === "icarus" ? 41 : 37);
      const radius =
        field.kind === "sisyphus"
          ? step * (0.68 + contrastWeight * 0.13)
          : step * (0.48 + darkness * 0.19 + contrastWeight * 0.16);
      const opacity = quantizeOpacity(
        field.kind === "sisyphus"
          ? 0.9 + contrastWeight * 0.1
          : 0.76 + darkness * 0.18 + contrastWeight * 0.1,
      );
      const seed = deterministicUnit(x, y, field.kind === "icarus" ? 17 : 9);

      cells.push({
        index,
        x,
        y,
        radius,
        paletteIndex: quantized.paletteIndex,
        color: quantized.css,
        backgroundColor: background.css,
        opacity,
        backgroundRadius:
          step *
          (0.48 + backgroundDarkness * 0.22 + backgroundSeed * 0.045),
        backgroundOpacity: quantizeOpacity(
          0.76 + backgroundDarkness * 0.18 + backgroundSeed * 0.04,
        ),
        detailScore: contrast * 1.5 + darkness * 72 + seed * 8,
        seed,
        role: classification?.role ?? null,
        drawInLayer: classification?.drawInLayer ?? false,
      });
      index += 1;
    }
  }
  return cells;
}

function bridgeMovingMatte(cells: PrintCell[]) {
  const cellByPosition = new Map(
    cells.map((cell) => [`${cell.x}:${cell.y}`, cell] as const),
  );
  const additions: PrintCell[] = [];

  for (const cell of cells) {
    if (!cell.role || cell.drawInLayer) continue;
    const isRoleInk = (offsetX: number, offsetY: number) => {
      const neighbor = cellByPosition.get(`${cell.x + offsetX}:${cell.y + offsetY}`);
      return neighbor?.role === cell.role && neighbor.drawInLayer;
    };
    const horizontalBridge =
      isRoleInk(-PRINT_CELL_SIZE, 0) &&
      isRoleInk(PRINT_CELL_SIZE, 0);
    const verticalBridge =
      isRoleInk(0, -PRINT_CELL_SIZE) &&
      isRoleInk(0, PRINT_CELL_SIZE);

    // Only close a one-cell interruption between two confident line samples.
    // Growing from a single neighbor copied background pixels into the subject.
    if ((horizontalBridge || verticalBridge) && cell.detailScore > 12) {
      additions.push(cell);
    }
  }
  for (const cell of additions) cell.drawInLayer = true;
}

function selectDynamicCells(cells: PrintCell[]) {
  const subjectCells = cells
    .filter((cell) => cell.role && cell.drawInLayer)
    .sort((left, right) => right.detailScore - left.detailScore)
    .slice(0, MAX_PARTICLES);
  return subjectCells;
}

function renderCellGroups(
  context: CanvasRenderingContext2D,
  cells: PrintCell[],
  colorForCell: (cell: PrintCell) => string,
  radiusForCell: (cell: PrintCell) => number = (cell) => cell.radius,
  opacityForCell: (cell: PrintCell) => number = (cell) => cell.opacity,
) {
  const groups = new Map<string, PrintCell[]>();
  for (const cell of cells) {
    const key = `${colorForCell(cell)}:${opacityForCell(cell)}`;
    const group = groups.get(key);
    if (group) group.push(cell);
    else groups.set(key, [cell]);
  }

  for (const group of groups.values()) {
    const first = group[0];
    context.beginPath();
    for (const cell of group) {
      drawDiamondPath(context, cell.x, cell.y, radiusForCell(cell));
    }
    context.fillStyle = colorForCell(first);
    context.globalAlpha = opacityForCell(first);
    context.fill();
  }
  context.globalAlpha = 1;
}

function renderStaticPlate(
  field: ReferenceParticleField,
  context: CanvasRenderingContext2D,
  cells: PrintCell[],
) {
  context.globalAlpha = 1;
  context.fillStyle = PRINT_PAPER[field.kind];
  context.fillRect(0, 0, field.width, field.height);
  renderCellGroups(
    context,
    cells,
    (cell) => cell.backgroundColor,
    (cell) => cell.backgroundRadius,
    (cell) => cell.backgroundOpacity,
  );
}

function boundsForCells(cells: PrintCell[]): MotionBounds {
  return {
    minX: Math.min(...cells.map((cell) => cell.x - cell.radius)),
    minY: Math.min(...cells.map((cell) => cell.y - cell.radius)),
    maxX: Math.max(...cells.map((cell) => cell.x + cell.radius)),
    maxY: Math.max(...cells.map((cell) => cell.y + cell.radius)),
  };
}

function createMovingLayers(
  field: ReferenceParticleField,
  cells: PrintCell[],
  placement: Placement,
) {
  const roles = Array.from(
    new Set(
      cells.flatMap((cell) =>
        cell.role && cell.drawInLayer ? [cell.role] : [],
      ),
    ),
  );
  return roles.map((role): MovingLayer => {
    const roleCells = cells.filter(
      (cell) => cell.role === role && cell.drawInLayer,
    );
    const allRoleCells = cells.filter(
      (cell) => cell.role === role && cell.drawInLayer,
    );
    const raster = document.createElement("canvas");
    raster.width = field.width;
    raster.height = field.height;
    const context = raster.getContext("2d", { alpha: true });
    if (context) renderCellGroups(context, roleCells, (cell) => cell.color);
    const bounds = boundsForCells(allRoleCells);
    return {
      role,
      raster,
      anchor: roleAnchor(role, placement),
      bounds,
      radius: Math.max(1, (bounds.maxX - bounds.minX) * 0.5),
      transform: {
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        shearX: 0,
        cosine: 1,
        sine: 0,
      },
    };
  });
}

function unionLayerBounds(layers: MovingLayer[]): MotionBounds {
  return {
    minX: Math.min(...layers.map((layer) => layer.bounds.minX)),
    minY: Math.min(...layers.map((layer) => layer.bounds.minY)),
    maxX: Math.max(...layers.map((layer) => layer.bounds.maxX)),
    maxY: Math.max(...layers.map((layer) => layer.bounds.maxY)),
  };
}

function refreshLayerTransform(
  field: ReferenceParticleField,
  layer: MovingLayer,
) {
  const next = constrainTransformToViewport(
    transformForRole(field.motion, layer.role, layer.radius),
    layer.anchor,
    layer.bounds,
    field.width,
    field.height,
    field.motion.safeInset,
  );
  const cached = layer.transform;
  cached.offsetX = next.offsetX;
  cached.offsetY = next.offsetY;
  cached.rotation = next.rotation;
  cached.scaleX = next.scaleX;
  cached.scaleY = next.scaleY;
  cached.shearX = next.shearX;
  cached.cosine = Math.cos(next.rotation);
  cached.sine = Math.sin(next.rotation);
}

function refreshLayerTransforms(field: ReferenceParticleField) {
  for (const layer of field.layers) refreshLayerTransform(field, layer);
}

function updateParticleTarget(
  field: ReferenceParticleField,
  particle: ReferenceParticle,
) {
  if (particle.role === "ambient") {
    particle.targetX = particle.homeX + field.breatheX.value;
    particle.targetY = particle.homeY + field.breatheY.value;
    return;
  }
  const layer = field.layerMap.get(particle.role);
  if (!layer) {
    particle.targetX = particle.homeX;
    particle.targetY = particle.homeY;
    return;
  }

  const { anchor, transform } = layer;
  const localX = (particle.homeX - anchor.x) * transform.scaleX;
  const localY = (particle.homeY - anchor.y) * transform.scaleY;
  const shearedX = localX + localY * transform.shearX;
  particle.targetX =
    anchor.x +
    transform.offsetX +
    shearedX * transform.cosine -
    localY * transform.sine;
  particle.targetY =
    anchor.y +
    transform.offsetY +
    shearedX * transform.sine +
    localY * transform.cosine;
}

function rebuildField(
  field: ReferenceParticleField,
  width: number,
  height: number,
) {
  field.width = width;
  field.height = height;
  field.raster.width = width;
  field.raster.height = height;
  const context = field.raster.getContext("2d", { alpha: false });
  if (!context) return;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceContext = sourceCanvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  if (!sourceContext) return;

  sourceContext.fillStyle = PRINT_PAPER[field.kind];
  sourceContext.fillRect(0, 0, width, height);
  sourceContext.imageSmoothingEnabled = true;
  sourceContext.imageSmoothingQuality = "high";
  const placement = calculateReferencePlacement(
    field.kind,
    field.image.naturalWidth,
    field.image.naturalHeight,
    width,
    height,
  );
  sourceContext.drawImage(
    field.image,
    placement.x,
    placement.y,
    placement.width,
    placement.height,
  );

  const imageData = sourceContext.getImageData(0, 0, width, height);
  const cells = createPrintCells(field, imageData, placement);
  bridgeMovingMatte(cells);
  const dynamic = selectDynamicCells(cells);
  renderStaticPlate(field, context, cells);
  field.layers = createMovingLayers(field, cells, placement);
  field.layerMap = new Map(field.layers.map((layer) => [layer.role, layer]));
  if (field.layers.length > 0) {
    configureReferenceMotion(field.motion, width, height, unionLayerBounds(field.layers));
  }
  refreshLayerTransforms(field);

  field.particles = dynamic.map((cell) => ({
    homeX: cell.x,
    homeY: cell.y,
    x: cell.x,
    y: cell.y,
    velocityX: 0,
    velocityY: 0,
    paletteIndex: cell.paletteIndex,
    color: cell.color,
    radius: cell.radius,
    seed: cell.seed,
    role: cell.role ?? "ambient",
    targetX: cell.x,
    targetY: cell.y,
  }));
  field.particleGroups = PRINT_PALETTES[field.kind].map((_, paletteIndex) =>
    field.particles.filter((particle) => particle.paletteIndex === paletteIndex),
  );
  for (const particle of field.particles) {
    updateParticleTarget(field, particle);
    particle.x = particle.targetX;
    particle.y = particle.targetY;
  }
}

export function createReferenceParticleField(
  kind: ReferenceScene,
  image: HTMLImageElement,
  width: number,
  height: number,
): ReferenceParticleField {
  const field: ReferenceParticleField = {
    kind,
    image,
    raster: document.createElement("canvas"),
    width,
    height,
    particles: [],
    particleGroups: [],
    layers: [],
    layerMap: new Map(),
    motion: createReferenceMotion(kind, width, height),
    breatheX: { value: 0, velocity: 0 },
    breatheY: { value: 0, velocity: 0 },
    pointer: {
      active: false,
      position: { x: -100, y: -100 },
      velocity: { x: 0, y: 0 },
    },
    time: 0,
  };
  rebuildField(field, width, height);
  return field;
}

export function resizeReferenceParticleField(
  field: ReferenceParticleField,
  width: number,
  height: number,
) {
  if (field.width === width && field.height === height) return;
  rebuildField(field, width, height);
}

export function updateReferenceParticleField(
  field: ReferenceParticleField,
  pointer: ForcePointer,
  delta: number,
) {
  field.time += delta;
  field.pointer = pointer;
  stepReferenceMotion(field.motion, delta);
  refreshLayerTransforms(field);

  stepSpring(field.breatheX, Math.sin(field.time * 0.34) * 0.08, 4.2, 0.9, delta);
  stepSpring(field.breatheY, Math.cos(field.time * 0.29) * 0.06, 3.8, 0.91, delta);

  const pointerRadius = MYTHIC_CONFIG.pointerRadius * 1.75;
  const pointerRadiusSquared = pointerRadius * pointerRadius;
  const damping = Math.pow(0.845, delta * 60);

  for (const particle of field.particles) {
    const previousTargetX = particle.targetX;
    const previousTargetY = particle.targetY;
    updateParticleTarget(field, particle);
    particle.x += particle.targetX - previousTargetX;
    particle.y += particle.targetY - previousTargetY;
    const idleX = Math.sin(field.time * 0.42 + particle.seed * 19) * 0.025;
    const idleY = Math.cos(field.time * 0.37 + particle.seed * 23) * 0.02;
    const stiffness = particle.role === "ambient" ? 24 : 19;
    let forceX = (particle.targetX + idleX - particle.x) * stiffness;
    let forceY = (particle.targetY + idleY - particle.y) * stiffness;

    if (pointer.active) {
      const dx = particle.x - pointer.position.x;
      const dy = particle.y - pointer.position.y;
      const distanceSquared = dx * dx + dy * dy;
      if (distanceSquared > 0.01 && distanceSquared < pointerRadiusSquared) {
        const distance = Math.sqrt(distanceSquared);
        const falloff = 1 - distance / pointerRadius;
        const repulsion = falloff * falloff * 245;
        forceX +=
          (dx / distance) * repulsion + pointer.velocity.x * falloff * 0.015;
        forceY +=
          (dy / distance) * repulsion + pointer.velocity.y * falloff * 0.015;
      }
    }

    particle.velocityX = (particle.velocityX + forceX * delta) * damping;
    particle.velocityY = (particle.velocityY + forceY * delta) * damping;
    particle.x += particle.velocityX * delta;
    particle.y += particle.velocityY * delta;
  }
}

function renderMovingLayer(
  context: CanvasRenderingContext2D,
  layer: MovingLayer,
) {
  const { transform } = layer;
  context.save();
  context.transform(
    transform.cosine * transform.scaleX,
    transform.sine * transform.scaleX,
    transform.scaleY * (transform.cosine * transform.shearX - transform.sine),
    transform.scaleY * (transform.sine * transform.shearX + transform.cosine),
    layer.anchor.x + transform.offsetX,
    layer.anchor.y + transform.offsetY,
  );
  context.drawImage(layer.raster, -layer.anchor.x, -layer.anchor.y);
  context.restore();
}

export function renderReferenceParticleField(
  context: CanvasRenderingContext2D,
  field: ReferenceParticleField,
  _palette: MythicPalette,
) {
  context.globalAlpha = 1;
  context.fillStyle = PRINT_PAPER[field.kind];
  context.fillRect(0, 0, field.width, field.height);
  context.drawImage(field.raster, 0, 0);

  const roleOrder: MovingRole[] =
    field.kind === "sisyphus"
      ? ["sisyphus-rock", "sisyphus-character"]
      : ["icarus-character"];
  for (const role of roleOrder) {
    const layer = field.layerMap.get(role);
    if (layer) renderMovingLayer(context, layer);
  }

  const particleRadiusScale = field.pointer.active ? 0.62 : 0.38;
  context.globalAlpha = field.pointer.active ? 0.28 : 0.065;
  for (const group of field.particleGroups) {
    if (group.length === 0) continue;
    context.beginPath();
    for (const particle of group) {
      drawDiamondPath(
        context,
        particle.x,
        particle.y,
        particle.radius * particleRadiusScale,
      );
    }
    context.fillStyle = group[0].color;
    context.fill();
  }
  context.globalAlpha = 1;
}
