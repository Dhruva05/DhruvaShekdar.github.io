export type PrintScene = "sisyphus" | "icarus";

export type Rgb = readonly [red: number, green: number, blue: number];

export const PRINT_CELL_SIZE = 1;

export const PRINT_PALETTES: Record<PrintScene, readonly Rgb[]> = {
  sisyphus: [
    [14, 15, 20],
    [28, 34, 54],
    [55, 65, 84],
    [100, 107, 104],
    [163, 165, 120],
    [213, 211, 83],
    [241, 237, 137],
  ],
  icarus: [
    [20, 20, 20],
    [55, 55, 54],
    [91, 91, 89],
    [133, 132, 129],
    [177, 175, 171],
    [218, 215, 209],
  ],
};

export const PRINT_PAPER: Record<PrintScene, string> = {
  sisyphus: "#11131d",
  icarus: "#e7e3dc",
};

const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

export function clampByte(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function bayerThreshold(x: number, y: number) {
  return (BAYER_4[y & 3][x & 3] + 0.5) / 16;
}

export function rgbLuminance([red, green, blue]: Rgb) {
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function prepareSourceColor(scene: PrintScene, source: Rgb): Rgb {
  if (scene === "icarus") {
    const gray = rgbLuminance(source);
    const contrasted = (gray - 128) * 1.3 + 128;
    return [contrasted, contrasted, contrasted];
  }

  const average = (source[0] + source[1] + source[2]) / 3;
  const saturation = 1.38;
  const contrast = 1.08;
  return source.map((channel) =>
    clampByte(((average + (channel - average) * saturation) - 128) * contrast + 128),
  ) as unknown as Rgb;
}

export function nearestPaletteIndex(
  color: Rgb,
  palette: readonly Rgb[],
) {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let index = 0; index < palette.length; index += 1) {
    const candidate = palette[index];
    const red = color[0] - candidate[0];
    const green = color[1] - candidate[1];
    const blue = color[2] - candidate[2];
    const luminance = rgbLuminance(color) - rgbLuminance(candidate);
    const distance = red * red + green * green + blue * blue + luminance * luminance * 0.4;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }

  return bestIndex;
}

export function quantizePrintColor(
  scene: PrintScene,
  source: Rgb,
  cellX: number,
  cellY: number,
) {
  const palette = PRINT_PALETTES[scene];
  const prepared = prepareSourceColor(scene, source);
  const thresholdBias = (bayerThreshold(cellX, cellY) - 0.5) * 22;
  const biased = prepared.map((channel) => clampByte(channel + thresholdBias)) as unknown as Rgb;
  const paletteIndex = nearestPaletteIndex(biased, palette);
  const color = palette[paletteIndex];

  return {
    paletteIndex,
    color,
    css: `rgb(${color[0]} ${color[1]} ${color[2]})`,
  };
}

export function quantizeOpacity(value: number) {
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 15) / 15;
}

export function calculateReferencePlacement(
  scene: PrintScene,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
) {
  const sisyphusSubject = {
    minU: 0.38,
    minV: 0.035,
    maxU: 0.91,
    maxV: 0.79,
  };
  const icarusSubject = {
    minU: 0.045,
    minV: 0,
    maxU: 0.89,
    maxV: 0.934,
  };
  const subject = scene === "sisyphus" ? sisyphusSubject : icarusSubject;
  const subjectWidth = sourceWidth * (subject.maxU - subject.minU);
  const subjectHeight = sourceHeight * (subject.maxV - subject.minV);
  const safeCoverage = scene === "sisyphus" ? 0.78 : 0.72;
  const scale = Math.min(
    (width * safeCoverage) / subjectWidth,
    (height * safeCoverage) / subjectHeight,
  );
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const subjectCenterU = (subject.minU + subject.maxU) * 0.5;
  const subjectCenterV = (subject.minV + subject.maxV) * 0.5;

  return {
    x: width * 0.5 - drawWidth * subjectCenterU,
    y: height * 0.5 - drawHeight * subjectCenterV,
    width: drawWidth,
    height: drawHeight,
  };
}
