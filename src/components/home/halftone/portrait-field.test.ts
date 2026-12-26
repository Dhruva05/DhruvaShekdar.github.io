import { afterEach, describe, expect, it, vi } from "vitest";

import { DARK_SUBJECT_TONE } from "./halftone-field";
import { MAX_COLUMNS, MIN_COLUMNS, TARGET_DOT_PITCH } from "./halftone-grid";
import { halftoneRgb, type HalftoneAppearance } from "./halftone-scene";
import { evaluatePortraitFrame, fieldWave, PORTRAIT_LOOP_SECONDS } from "./portrait-frame";
import {
  buildPortraitField,
  buildPortraitFieldFromPixels,
  computePortraitSampling,
  paintPortraitField,
  paintPortraitTransition,
  preparePortraitBitmap,
  preparePortraitBitmapSteps,
  PORTRAIT_FIELD_TONE,
} from "./portrait-field";

const sourceWidth = 640;
const sourceHeight = 960;

const bronze: HalftoneAppearance = {
  background: [11, 10, 8],
  ink: { shadow: [184, 126, 62], highlight: [239, 207, 144] },
  showAnnotations: false,
  motion: "portrait",
};

function buildFixture(
  color: (column: number, row: number) => [number, number, number] = () => [55, 80, 160],
  panelWidth = 504,
  panelHeight = 900,
  appearance?: HalftoneAppearance,
) {
  const { grid } = computePortraitSampling(panelWidth, panelHeight, sourceWidth, sourceHeight);
  const pixels = new Uint8ClampedArray(grid.columns * grid.rows * 4);
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      pixels.set([...color(column, row), 255], (row * grid.columns + column) * 4);
    }
  }
  return {
    pixels,
    field: buildPortraitFieldFromPixels(pixels, panelWidth, panelHeight, sourceWidth, sourceHeight, appearance),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("portrait sampling", () => {
  it.each([[504, 900], [320, 568], [390, 844], [768, 1024]])(
    "samples the full source at a bounded dot resolution in a %i × %i panel",
    (width, height) => {
      const { fit, grid } = computePortraitSampling(width, height, sourceWidth, sourceHeight);
      expect(grid.crop).toEqual({ x: 0, y: 0, width: sourceWidth, height: sourceHeight });
      expect(grid.columns).toBeGreaterThanOrEqual(MIN_COLUMNS);
      expect(grid.columns).toBeLessThanOrEqual(MAX_COLUMNS);
      expect(grid.cellSize).toBeCloseTo(width <= 390 ? 2.8 : TARGET_DOT_PITCH, 1);
      expect(grid.columns * grid.rows).toBeLessThan(sourceWidth * sourceHeight / 10);
      expect(fit.rest.width / fit.rest.height).toBeCloseTo(sourceWidth / sourceHeight, 12);
      const { field } = buildFixture(undefined, width, height);
      for (const cell of field.cells) {
        expect(cell.x).toBeGreaterThan(0);
        expect(cell.x).toBeLessThan(fit.rest.width);
        expect(cell.y).toBeGreaterThan(0);
        expect(cell.y).toBeLessThan(fit.rest.height);
        expect(cell.depth).toBeGreaterThanOrEqual(0);
        expect(cell.depth).toBeLessThanOrEqual(1);
      }
    },
  );

  it("keeps minimum and maximum column budgets at extreme panel sizes", () => {
    expect(computePortraitSampling(1, 900, sourceWidth, sourceHeight).grid.columns)
      .toBe(MIN_COLUMNS);
    expect(computePortraitSampling(10000, 15000, sourceWidth, sourceHeight).grid.columns)
      .toBe(MAX_COLUMNS);
  });

  it("rejects buffers that were not downscaled to the dot lattice", () => {
    expect(() => buildPortraitFieldFromPixels(
      new Uint8ClampedArray(sourceWidth * sourceHeight * 4),
      504,
      900,
      sourceWidth,
      sourceHeight,
    )).toThrow(/downscaled dot grid/);
  });

  it("keeps paper white and preserves both cobalt and magenta source hues", () => {
    const { field, pixels } = buildFixture((column) => {
      if (column === 0) return [255, 255, 255];
      return column % 2 ? [40, 90, 190] : [180, 35, 130];
    });
    expect(field.cells.length).toBe((field.grid.columns - 1) * field.grid.rows);
    const blue = field.cells[0];
    const magenta = field.cells[1];
    expect(blue.sourceColor).toEqual([40, 90, 190]);
    expect(magenta.sourceColor).toEqual([180, 35, 130]);
    const blueChannels = blue.color.match(/\d+/g)!.map(Number);
    const magentaChannels = magenta.color.match(/\d+/g)!.map(Number);
    expect(blueChannels[2]).toBeGreaterThan(blueChannels[0]);
    expect(blueChannels[2]).toBeGreaterThan(blueChannels[1]);
    expect(magentaChannels[0]).toBeGreaterThan(magentaChannels[1]);
    expect(magentaChannels[2]).toBeGreaterThan(magentaChannels[1]);
    pixels.fill(0);
    expect(blue.sourceColor).toEqual([40, 90, 190]);
    expect(PORTRAIT_FIELD_TONE).toEqual({
      ...DARK_SUBJECT_TONE,
      desaturation: 0,
      inkFloor: 0.08,
    });
    expect(field.metadata.cellCount).toBe(field.cells.length);
  });

  it("downscales and reads once, reusing the field until source or size changes", () => {
    const canvases: { width: number; height: number }[] = [];
    const drawImage = vi.fn();
    const readImage = vi.fn();
    const getContext = vi.fn();
    vi.stubGlobal("document", {
      createElement(tag: string) {
        expect(tag).toBe("canvas");
        const canvas = { width: 0, height: 0, getContext };
        getContext.mockImplementation(() => ({
          fillRect() {},
          drawImage,
          getImageData(x: number, y: number, width: number, height: number) {
            readImage(x, y, width, height);
            return { data: new Uint8ClampedArray(width * height * 4).fill(255) };
          },
        }));
        canvases.push(canvas);
        return canvas;
      },
    });
    const source = { src: "/athena.webp", naturalWidth: sourceWidth, naturalHeight: sourceHeight };
    const image = source as HTMLImageElement;
    const first = buildPortraitField(image, 504, 900);
    expect(buildPortraitField(image, 504, 900)).toBe(first);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(readImage).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledWith("2d", { willReadFrequently: true });
    expect(canvases[0].width).toBe(first.grid.columns);
    expect(canvases[0].height).toBe(first.grid.rows);
    expect(drawImage).toHaveBeenCalledWith(
      image, 0, 0, first.grid.columns, first.grid.rows,
    );
    expect(buildPortraitField(image, 320, 568)).not.toBe(first);
    source.src = "/atlas.webp";
    buildPortraitField(image, 320, 568);
    expect(readImage).toHaveBeenCalledTimes(3);
    const bronzeField = buildPortraitField(image, 320, 568, bronze);
    expect(bronzeField.appearance.background).toEqual([11, 10, 8]);
    expect(readImage).toHaveBeenCalledTimes(4);
    expect(buildPortraitField(image, 320, 568, { ...bronze })).toBe(bronzeField);
    expect(readImage).toHaveBeenCalledTimes(4);
    expect(buildPortraitField(image, 320, 568)).not.toBe(bronzeField);
    expect(readImage).toHaveBeenCalledTimes(5);
  });

  it("changes the printed ink and ground without adding dots on white paper", () => {
    const source = (column: number): [number, number, number] => column === 0
      ? [255, 255, 255] : [55, 80, 160];
    const ordinary = buildFixture(source).field;
    const field = buildFixture(source, 504, 900, bronze).field;
    expect(field.cells.map(({ u, v, coverage, radius }) => ({ u, v, coverage, radius })))
      .toEqual(ordinary.cells.map(({ u, v, coverage, radius }) => ({ u, v, coverage, radius })));
    expect(field.cells).toHaveLength((field.grid.columns - 1) * field.grid.rows);
    expect(ordinary.appearance.background).toEqual([255, 255, 255]);
    expect(ordinary.appearance.showAnnotations).toBe(true);
    expect(ordinary.appearance.motion).toBeUndefined();
    const luminance = (channels: number[]) => channels.map((value) => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    for (const cell of field.cells) {
      const color = cell.color.match(/\d+/g)!.map(Number);
      expect(color[0]).toBeGreaterThan(color[1]);
      expect(color[1]).toBeGreaterThan(color[2]);
      expect((luminance(color) + 0.05) / (luminance([11, 10, 8]) + 0.05)).toBeGreaterThan(4.5);
    }
  });

  it("retains lightly engraved highlights without printing the white ground", () => {
    const { field } = buildFixture((column) => (
      column === 1 ? [225, 225, 225] : [255, 255, 255]
    ));
    expect(field.cells).toHaveLength(field.grid.rows);
    expect(field.cells.every((cell) => cell.coverage > 0 && cell.coverage < 0.16)).toBe(true);
  });

  it("lifts metallic highlight dot area after paper rejection without flattening source tonality", () => {
    const source = (column: number): [number, number, number] => {
      if (column === 0) return [255, 255, 255];
      return column % 2 ? [225, 225, 225] : [35, 35, 35];
    };
    const unlifted = buildFixture(source, 390, 568, bronze).field;
    const lifted = buildFixture(source, 390, 568, {
      ...bronze, ink: { ...bronze.ink!, minimumCoverage: 0.42 },
    }).field;
    expect(lifted.cells).toHaveLength(unlifted.cells.length);
    expect(lifted.cells.some((cell) => cell.u < 1 / lifted.grid.columns)).toBe(false);
    for (const [index, cell] of lifted.cells.entries()) {
      const before = unlifted.cells[index];
      expect(cell.coverage).toBe(before.coverage);
      expect(cell.color).toBe(before.color);
      expect(cell.colorKey).toBe(before.colorKey);
      expect(cell.depth).toBe(before.depth);
      expect(cell.radius).toBeLessThanOrEqual(lifted.grid.cellSize * PORTRAIT_FIELD_TONE.dotScale);
      if (cell.coverage < 0.16) {
        expect(cell.radius ** 2).toBeGreaterThan(before.radius ** 2 * 2);
      } else {
        expect(cell.radius).toBe(before.radius);
      }
    }
  });

  it.each([-1, 2, NaN, Infinity])("bounds or rejects an invalid metallic minimum %s", (minimumCoverage) => {
    const source = (): [number, number, number] => [225, 225, 225];
    const ordinary = buildFixture(source, 390, 568, bronze).field;
    const bounded = buildFixture(source, 390, 568, {
      ...bronze, ink: { ...bronze.ink!, minimumCoverage },
    }).field;
    for (const [index, cell] of bounded.cells.entries()) {
      expect(Number.isFinite(cell.radius)).toBe(true);
      expect(cell.radius).toBeLessThanOrEqual(bounded.grid.cellSize * PORTRAIT_FIELD_TONE.dotScale);
      if (minimumCoverage < 0 || !Number.isFinite(minimumCoverage)) {
        expect(cell.radius).toBe(ordinary.cells[index].radius);
      }
    }
  });
});

type PaintRecord = { color: string; alpha: number; commands: number[][] };

function paintHarness() {
  class RecordedPath {
    commands: number[][] = [];
    moveTo(...values: number[]) { this.commands.push(values); }
    bezierCurveTo(...values: number[]) { this.commands.push(values); }
    closePath() {}
  }
  vi.stubGlobal("Path2D", RecordedPath);
  const rasterRecords: PaintRecord[] = [];
  const lensRecords: PaintRecord[] = [];
  const backgrounds: string[] = [];
  const makeContext = (records: PaintRecord[]) => ({
    globalAlpha: 1,
    fillStyle: "",
    save() {},
    restore() {},
    setTransform() {},
    getTransform: () => ({ a: 1 }),
    beginPath() {},
    arc() {},
    clip() {},
    fillRect: vi.fn(function (this: { fillStyle: string }) { backgrounds.push(this.fillStyle); }),
    drawImage: vi.fn(),
    fill(path?: RecordedPath) {
      if (path) records.push({ color: this.fillStyle, alpha: this.globalAlpha, commands: path.commands });
    },
  });
  const raster = makeContext(rasterRecords);
  const context = makeContext(lensRecords);
  vi.stubGlobal("OffscreenCanvas", undefined);
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: () => raster }),
  });
  return {
    rasterRecords, lensRecords, backgrounds, raster, context,
    paintContext: context as unknown as CanvasRenderingContext2D,
  };
}

describe("portrait paint decisions", () => {
  it("builds identical ordered paths, edges, and buckets in stepped and synchronous preparation", () => {
    const source = (column: number, row: number): [number, number, number] => {
      if (column % 7 === 0) return [255, 255, 255];
      return row % 2 ? [45, 85, 160] : [175, 45, 120];
    };
    const synchronousField = buildFixture(source, 120, 252, bronze).field;
    const synchronousHarness = paintHarness();
    const synchronous = preparePortraitBitmap(synchronousField, 2);
    const steppedField = buildFixture(source, 120, 252, bronze).field;
    const steppedHarness = paintHarness();
    const steps = preparePortraitBitmapSteps(steppedField, 2, 17);
    let yielded = 0;
    let result = steps.next();
    while (!result.done) {
      yielded += 1;
      expect(steppedHarness.rasterRecords).toHaveLength(0);
      result = steps.next();
    }
    const stepped = result.value!;
    expect(yielded).toBe(Math.floor(steppedField.cells.length / 17));
    expect(steppedHarness.rasterRecords).toEqual(synchronousHarness.rasterRecords);
    expect(steppedHarness.backgrounds).toEqual(synchronousHarness.backgrounds);
    expect(stepped.batches).toBe(synchronous.batches);
    expect(stepped.ratio).toBe(synchronous.ratio);
    expect(steppedField.cells.map((cell) => stepped.edges.get(cell)))
      .toEqual(synchronousField.cells.map((cell) => synchronous.edges.get(cell)));
    const bucketPoints = (bitmap: typeof stepped) => [...bitmap.buckets].map(([key, cells]) =>
      [key, cells.map(({ u, v, radius, color }) => ({ u, v, radius, color }))]);
    expect(bucketPoints(stepped)).toEqual(bucketPoints(synchronous));
    expect(preparePortraitBitmap(steppedField, 2)).toBe(stepped);
  });

  it("abandons an unfinished screen without painting or publishing it into the cache", () => {
    const { field } = buildFixture(undefined, 120, 252, bronze);
    const h = paintHarness();
    const steps = preparePortraitBitmapSteps(field, 1, 17);
    expect(steps.next().done).toBe(false);
    expect(steps.next().done).toBe(false);
    expect(h.rasterRecords).toHaveLength(0);
    expect(steps.return(undefined)).toEqual({ value: undefined, done: true });
    expect(steps.next()).toEqual({ value: undefined, done: true });
    const completed = preparePortraitBitmap(field);
    expect(completed.diamondCanvas).toBeDefined();
    expect(h.raster.fillRect).toHaveBeenCalledTimes(3);
    expect(h.rasterRecords.reduce((count, record) => count + record.commands.length / 5, 0))
      .toBe(field.cells.length * 2);
    expect(preparePortraitBitmap(field)).toBe(completed);
  });

  it("keeps exact four-neighbor edge weights across paper gaps and artwork borders", () => {
    const { field } = buildFixture((column, row) => {
      if (column === 3 || row === 5) return [255, 255, 255];
      const tone = 30 + (column * 11 + row * 17) % 180;
      return [tone, tone, tone];
    }, 320, 568, bronze);
    paintHarness();
    const bitmap = preparePortraitBitmap(field);
    const sparse = new Map<string, number>();
    for (const cell of field.cells) {
      const column = Math.floor(cell.u * field.grid.columns);
      const row = Math.floor(cell.v * field.grid.rows);
      sparse.set(`${column},${row}`, cell.coverage);
    }
    for (const cell of field.cells) {
      const column = Math.floor(cell.u * field.grid.columns);
      const row = Math.floor(cell.v * field.grid.rows);
      const expected = Math.max(...[
        [column - 1, row], [column + 1, row], [column, row - 1], [column, row + 1],
      ].map(([x, y]) => Math.abs(cell.coverage - (sparse.get(`${x},${y}`) ?? 0))));
      expect(bitmap.edges.get(cell)).toBe(expected);
    }
    expect(bitmap.edges.size).toBe(field.cells.length);
  });

  it("keeps uniform interiors unweighted and uses zero coverage at every outer border", () => {
    const { field } = buildFixture(undefined, 320, 568);
    paintHarness();
    const bitmap = preparePortraitBitmap(field);
    for (const cell of field.cells) {
      const column = Math.floor(cell.u * field.grid.columns);
      const row = Math.floor(cell.v * field.grid.rows);
      const border = column === 0 || row === 0 ||
        column === field.grid.columns - 1 || row === field.grid.rows - 1;
      expect(bitmap.edges.get(cell)).toBe(border ? cell.coverage : 0);
    }
  });

  it("caches both bronze screens, painting the charcoal ground instead of white", () => {
    const { field } = buildFixture(undefined, 504, 900, bronze);
    const h = paintHarness();
    const bitmap = preparePortraitBitmap(field);
    expect(bitmap.diamondCanvas).toBeDefined();
    expect(preparePortraitBitmap(field)).toBe(bitmap);
    expect(h.raster.fillRect).toHaveBeenCalledTimes(2);
    for (const elapsedSeconds of [1, 3.5, 7]) {
      paintPortraitField(h.paintContext, field, { elapsedSeconds, reducedMotion: false, pointer: null });
    }
    expect(h.raster.fillRect).toHaveBeenCalledTimes(2);
    expect(h.context.fillRect).toHaveBeenCalledTimes(3);
    expect(h.context.drawImage).toHaveBeenCalledTimes(6);
    expect(h.backgrounds.every((color) => color === halftoneRgb([11, 10, 8]))).toBe(true);
    expect(h.lensRecords).toHaveLength(0);
  });

  it("uses the bounded print transform and a fixed neutral frame under reduced motion", () => {
    const { field } = buildFixture(undefined, 320, 568, bronze);
    const h = paintHarness();
    for (const time of [0, 3.5, 7, 10.5, PORTRAIT_LOOP_SECONDS]) {
      paintPortraitField(h.paintContext, field, { elapsedSeconds: time, reducedMotion: false, pointer: null });
      const frame = evaluatePortraitFrame(field.fit, time);
      const wave = fieldWave(field.fit.rest.width / 2, field.fit.rest.height / 2, time);
      const call = h.context.drawImage.mock.calls.at(-1)!;
      const scale = frame.box.width / field.fit.rest.width;
      expect(call.slice(1)).toEqual([
        frame.box.x - field.fit.rest.x * scale + wave.x,
        frame.box.y - field.fit.rest.y * scale + wave.y,
        field.panelWidth * scale,
        field.panelHeight * scale,
      ]);
      expect(frame.box.x + wave.x).toBeGreaterThanOrEqual(field.fit.safe.x);
      expect(frame.box.y + wave.y).toBeGreaterThanOrEqual(field.fit.safe.y);
      expect(frame.box.x + wave.x + frame.box.width).toBeLessThanOrEqual(field.fit.safe.width);
      expect(frame.box.y + wave.y + frame.box.height).toBeLessThanOrEqual(field.fit.safe.height);
    }
    for (const elapsedSeconds of [0, 7, 100]) {
      const previousCount = h.context.drawImage.mock.calls.length;
      paintPortraitField(h.paintContext, field, {
        elapsedSeconds, reducedMotion: true,
        pointer: { x: 160, y: 240, radius: 50, amount: 1 },
      });
      expect(h.context.drawImage.mock.calls.length).toBe(previousCount + 1);
      expect(h.context.drawImage.mock.calls.at(-1)!.slice(1)).toEqual([0, 0, 320, 568]);
    }
    expect(h.lensRecords).toHaveLength(0);
  });

  it("blends the print ground and retains bronze ink at transition endpoints", () => {
    const from = buildFixture().field;
    const to = buildFixture(undefined, 504, 900, bronze).field;
    const h = paintHarness();
    const first = paintPortraitTransition(h.paintContext, from, to, 0);
    expect(first.appearance.background).toEqual(from.appearance.background);
    expect(first.cells.map((cell) => cell.color)).toEqual(from.cells.map((cell) => cell.color));
    const middle = paintPortraitTransition(h.paintContext, from, to, 0.5);
    expect(middle.appearance.background).toEqual([133, 132.5, 131.5]);
    const last = paintPortraitTransition(h.paintContext, from, to, 1);
    expect(last.appearance.background).toEqual([11, 10, 8]);
    expect(last.cells.map((cell) => cell.color)).toEqual(to.cells.map((cell) => cell.color));
    expect(h.backgrounds.at(-1)).toBe(halftoneRgb([11, 10, 8]));
  });

  it("rasterizes once and reuses the complete settled bitmap on subsequent frames", () => {
    const { field } = buildFixture();
    const h = paintHarness();
    const bitmap = preparePortraitBitmap(field);
    expect(preparePortraitBitmap(field)).toBe(bitmap);
    for (const elapsedSeconds of [0, 6, 12]) paintPortraitField(h.paintContext, field, {
      elapsedSeconds, reducedMotion: false, pointer: null,
    });
    expect(h.raster.fillRect).toHaveBeenCalledTimes(1);
    expect(h.context.drawImage).toHaveBeenCalledTimes(3);
    expect(h.rasterRecords.reduce((count, record) => count + record.commands.length / 5, 0)).toBe(field.cells.length);
    expect(h.lensRecords).toHaveLength(0);
    expect(h.rasterRecords).toHaveLength(1);
    expect(preparePortraitBitmap(field, 2)).not.toBe(bitmap);
    expect(preparePortraitBitmap(field, 4).ratio).toBe(2);
  });

  it("disables lens path construction under reduced motion", () => {
    const { field } = buildFixture();
    const h = paintHarness();
    paintPortraitField(h.paintContext, field, {
      elapsedSeconds: 6, reducedMotion: true,
      pointer: { x: 252, y: 400, radius: 100, amount: 1 },
    });
    expect(h.lensRecords).toHaveLength(0);
    expect(h.context.drawImage).toHaveBeenCalledTimes(1);
  });

  it("repaints precisely the local lens cells without mutating the settled field", () => {
    const { field } = buildFixture();
    const h = paintHarness();
    const cached = structuredClone(field.cells);
    const pointer = { x: 252, y: 400, radius: 48, amount: 1 };
    paintPortraitField(h.paintContext, field, { elapsedSeconds: 0, reducedMotion: false, pointer });
    const expected = field.cells.filter((cell) => Math.hypot(
      field.fit.rest.x + cell.x - pointer.x,
      field.fit.rest.y + cell.y - pointer.y,
    ) <= pointer.radius + field.grid.cellSize * 2);
    const repainted = h.lensRecords.reduce((count, record) => count + record.commands.length / 5, 0);
    expect(repainted).toBe(expected.length);
    expect(repainted).toBeLessThan(field.cells.length / 10);
    expect(field.cells).toEqual(cached);
  });

  it("uses printed tone-mapped colours at both transition endpoints", () => {
    const from = buildFixture((column) => column % 2 ? [35, 70, 170] : [255, 255, 255]).field;
    const to = buildFixture((column) => column % 3 ? [160, 40, 110] : [255, 255, 255]).field;
    const h = paintHarness();
    const printable = (cells: typeof from.cells) => cells.map(({ u, v, radius, color }) =>
      ({ u, v, radius, color })).sort((a, b) => a.v - b.v || a.u - b.u);
    expect(printable(paintPortraitTransition(h.paintContext, from, to, 0).cells)).toEqual(printable(from.cells));
    expect(printable(paintPortraitTransition(h.paintContext, from, to, 1).cells)).toEqual(printable(to.cells));
  });
});
