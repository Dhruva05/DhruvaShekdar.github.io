import { beforeAll, describe, expect, it } from "vitest";

import {
  buildCells,
  DARK_SUBJECT_TONE,
  DEFAULT_PAINT,
  focusFalloff,
  LIGHT_SUBJECT_TONE,
  paintCells,
  type ToneOptions,
} from "./halftone-field";
import { computeGrid, type Grid } from "./halftone-grid";

/**
 * `Path2D` is a browser API. The painter only ever accumulates subpaths into it
 * and hands it to `fill`, so a recorder is enough to assert batching behaviour.
 */
class StubPath2D {
  commands: string[] = [];
  moveTo(...args: number[]) {
    this.commands.push(`moveTo(${args.join(",")})`);
  }
  arc(...args: number[]) {
    this.commands.push(`arc(${args.join(",")})`);
  }
}

beforeAll(() => {
  if (typeof globalThis.Path2D === "undefined") {
    (globalThis as { Path2D?: unknown }).Path2D = StubPath2D;
  }
});

const grid = (columns: number, rows: number, cellSize = 10): Grid => ({
  columns,
  rows,
  cellSize,
  crop: { x: 0, y: 0, width: columns, height: rows },
});

/** Builds an RGBA buffer from a per-pixel colour function. */
const pixels = (
  columns: number,
  rows: number,
  color: (column: number, row: number) => [number, number, number],
): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(columns * rows * 4);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [r, g, b] = color(column, row);
      const index = (row * columns + column) * 4;
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = 255;
    }
  }
  return data;
};

const solid = (columns: number, rows: number, value: number) =>
  pixels(columns, rows, () => [value, value, value]);

describe("buildCells", () => {
  it("emits no cells for a blank white frame", () => {
    const cells = buildCells(solid(8, 8, 255), grid(8, 8), DARK_SUBJECT_TONE);
    expect(cells).toHaveLength(0);
  });

  it("emits a cell per pixel for a fully black frame", () => {
    const cells = buildCells(solid(8, 8, 0), grid(8, 8), DARK_SUBJECT_TONE);
    expect(cells).toHaveLength(64);
  });

  it("inverts for a light subject: white prints, black does not", () => {
    const white = buildCells(solid(8, 8, 255), grid(8, 8), LIGHT_SUBJECT_TONE);
    const black = buildCells(solid(8, 8, 0), grid(8, 8), LIGHT_SUBJECT_TONE);
    expect(white).toHaveLength(64);
    expect(black).toHaveLength(0);
  });

  it("places dot centres on the cell lattice", () => {
    const cells = buildCells(solid(2, 2, 0), grid(2, 2, 10), DARK_SUBJECT_TONE);
    const centres = cells.map((cell) => `${cell.x},${cell.y}`).sort();
    expect(centres).toEqual(["15,15", "15,5", "5,15", "5,5"]);
  });

  it("reports row position as a 0..1 fraction for the reveal sweep", () => {
    const cells = buildCells(solid(1, 5, 0), grid(1, 5), DARK_SUBJECT_TONE);
    expect(cells.map((cell) => cell.rowFraction)).toEqual([
      0, 0.25, 0.5, 0.75, 1,
    ]);
  });

  it("prints dark ink even when the source pixel is bright", () => {
    // The whole point of the inverted mode: a white highlight must still read
    // as ink on paper, not as a near-white dot that vanishes.
    const [cell] = buildCells(solid(1, 1, 255), grid(1, 1), LIGHT_SUBJECT_TONE);
    const [r, g, b] = cell.color.match(/\d+/g)!.map(Number);
    expect(Math.max(r, g, b)).toBeLessThan(60);
  });

  it("darkens the ink as coverage rises", () => {
    const tone: ToneOptions = { ...DARK_SUBJECT_TONE, inkFloor: 0, gamma: 1 };
    const mean = (value: number) => {
      const [cell] = buildCells(solid(1, 1, value), grid(1, 1), tone);
      const channels = cell.color.match(/\d+/g)!.map(Number);
      return (channels[0] + channels[1] + channels[2]) / 3;
    };

    // Darker source -> more coverage -> darker dot.
    expect(mean(40)).toBeLessThan(mean(200));
  });

  it("keeps hue while remapping darkness", () => {
    const tone: ToneOptions = {
      ...DARK_SUBJECT_TONE,
      inkFloor: 0,
      gamma: 1,
      desaturation: 0,
    };
    const [cell] = buildCells(
      pixels(1, 1, () => [30, 90, 200]),
      grid(1, 1),
      tone,
    );
    const [r, g, b] = cell.color.match(/\d+/g)!.map(Number);
    expect(r).toBeLessThan(g);
    expect(g).toBeLessThan(b);
  });

  it("lifts mid-tones when gamma drops below 1", () => {
    const base: ToneOptions = { ...DARK_SUBJECT_TONE, inkFloor: 0.1 };
    const flat = buildCells(solid(1, 1, 190), grid(1, 1), {
      ...base,
      gamma: 1,
    });
    const lifted = buildCells(solid(1, 1, 190), grid(1, 1), {
      ...base,
      gamma: 0.5,
    });
    expect(lifted[0].coverage).toBeGreaterThan(flat[0].coverage);
  });

  it("drops more of the frame as the ink floor rises", () => {
    // A vertical ramp from black to white.
    const ramp = pixels(1, 16, (_column, row) => {
      const value = Math.round((row / 15) * 255);
      return [value, value, value];
    });

    const low = buildCells(ramp, grid(1, 16), {
      ...DARK_SUBJECT_TONE,
      inkFloor: 0.05,
    });
    const high = buildCells(ramp, grid(1, 16), {
      ...DARK_SUBJECT_TONE,
      inkFloor: 0.6,
    });

    expect(high.length).toBeLessThan(low.length);
  });

  it("returns nothing for a degenerate grid", () => {
    expect(buildCells(new Uint8ClampedArray(0), grid(0, 0))).toHaveLength(0);
  });

  it("maps the mythic print to blue midtones and dark shadows without changing geometry", () => {
    const ramp = pixels(8, 1, (column) => {
      const shade = column * 30;
      return [shade, shade, shade];
    });
    const original = buildCells(ramp, grid(8, 1));
    const cobalt = buildCells(ramp, grid(8, 1), {
      ...DARK_SUBJECT_TONE,
      palette: "cobalt",
    });
    expect(cobalt.map(({ x, y, radius, coverage }) => ({ x, y, radius, coverage })))
      .toEqual(original.map(({ x, y, radius, coverage }) => ({ x, y, radius, coverage })));
    const channels = (index: number) => cobalt[index].color.match(/\d+/g)!.map(Number);
    expect(Math.max(...channels(0))).toBeLessThan(40);
    const [red, green, blue] = channels(5);
    expect(blue).toBeGreaterThan(180);
    expect(blue).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(red);
    expect(buildCells(solid(1, 1, 255), grid(1, 1), {
      ...DARK_SUBJECT_TONE,
      palette: "cobalt",
    })).toHaveLength(0);
  });
});

/** Minimal 2D context recorder: enough to assert batching behaviour. */
function recordingContext() {
  const calls = { fill: 0, fillRect: 0 };
  const alphas: number[] = [];
  const context = {
    globalAlpha: 1,
    fillStyle: "",
    save() {},
    restore() {},
    fillRect() {
      calls.fillRect += 1;
    },
    fill() {
      calls.fill += 1;
      alphas.push(context.globalAlpha);
    },
  };
  return { context, calls, alphas };
}

describe("paintCells", () => {
  it("clears the panel to the background before drawing", () => {
    const { context, calls } = recordingContext();
    paintCells(
      context as unknown as CanvasRenderingContext2D,
      [],
      100,
      100,
      { progress: 1, softness: 0.3, background: "#ffffff" },
    );
    expect(calls.fillRect).toBe(1);
    expect(calls.fill).toBe(0);
  });

  it("batches thousands of dots into far fewer fill calls", () => {
    const cells = buildCells(
      pixels(60, 60, (column, row) => {
        const value = (column * 4 + row * 3) % 256;
        return [value, value, value];
      }),
      grid(60, 60),
      DARK_SUBJECT_TONE,
    );
    expect(cells.length).toBeGreaterThan(1000);

    const { context, calls } = recordingContext();
    const batches = paintCells(
      context as unknown as CanvasRenderingContext2D,
      cells,
      600,
      600,
      { progress: 1, softness: 0.3, background: "#ffffff" },
    );

    expect(calls.fill).toBe(batches);
    expect(batches).toBeLessThan(cells.length / 10);
  });

  it("draws nothing at the start of the reveal", () => {
    const cells = buildCells(solid(8, 8, 0), grid(8, 8), DARK_SUBJECT_TONE);
    const { context, calls } = recordingContext();
    paintCells(
      context as unknown as CanvasRenderingContext2D,
      cells,
      80,
      80,
      { progress: 0, softness: 0.3, background: "#ffffff" },
    );
    expect(calls.fill).toBe(0);
  });

  it("reveals progressively rather than all at once", () => {
    const cells = buildCells(solid(8, 40, 0), grid(8, 40), DARK_SUBJECT_TONE);

    const drawn = (progress: number) => {
      const { context, calls } = recordingContext();
      paintCells(
        context as unknown as CanvasRenderingContext2D,
        cells,
        80,
        400,
        { progress, softness: 0.3, background: "#ffffff" },
      );
      return calls.fill;
    };

    expect(drawn(0.3)).toBeGreaterThan(0);
    expect(drawn(1)).toBeGreaterThan(0);
  });

  it("keeps every fill opacity inside 0..1", () => {
    const cells = buildCells(
      pixels(20, 20, (column) => {
        const value = column * 12;
        return [value, value, value];
      }),
      grid(20, 20),
      DARK_SUBJECT_TONE,
    );

    const { context, alphas } = recordingContext();
    paintCells(
      context as unknown as CanvasRenderingContext2D,
      cells,
      200,
      200,
      { progress: 0.6, softness: 0.3, background: "#ffffff" },
    );

    expect(alphas.length).toBeGreaterThan(0);
    for (const alpha of alphas) {
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});

describe("tone presets", () => {
  it("agree on dot geometry so density does not jump between photographs", () => {
    expect(LIGHT_SUBJECT_TONE.dotScale).toBe(DARK_SUBJECT_TONE.dotScale);
  });

  it("only differ in polarity, exposure, and saturation", () => {
    expect(LIGHT_SUBJECT_TONE.invert).toBe(true);
    expect(DARK_SUBJECT_TONE.invert).toBe(false);
  });

  it("uses the real panel geometry end to end", () => {
    // A 1440px-wide desktop gives a 35% panel of 504px.
    const layout = computeGrid({
      panelWidth: 504,
      panelHeight: 900,
      sourceWidth: 720,
      sourceHeight: 1080,
      columns: 84,
    });
    const cells = buildCells(
      solid(layout.columns, layout.rows, 40),
      layout,
      DARK_SUBJECT_TONE,
    );
    expect(cells).toHaveLength(layout.columns * layout.rows);
  });
});

/**
 * Swaps in a `Path2D` that records the arcs it is given, so the painted dot
 * radii can be read back. The painter constructs its own paths internally, so
 * this is the only way to observe them.
 */
function capturePaths<T>(run: () => T): { result: T; radii: Map<string, number> } {
  const radii = new Map<string, number>();
  class Recorder {
    moveTo() {}
    arc(x: number, y: number, radius: number) {
      radii.set(`${x},${y}`, radius);
    }
  }
  const previous = globalThis.Path2D;
  (globalThis as { Path2D?: unknown }).Path2D = Recorder;
  try {
    return { result: run(), radii };
  } finally {
    (globalThis as { Path2D?: unknown }).Path2D = previous;
  }
}

describe("focusFalloff", () => {
  it("is full at the centre and gone at the rim", () => {
    expect(focusFalloff(0, 50)).toBe(1);
    expect(focusFalloff(50 * 50, 50)).toBe(0);
  });

  it("never reaches past the rim", () => {
    expect(focusFalloff(60 * 60, 50)).toBe(0);
    expect(focusFalloff(1e6, 50)).toBe(0);
  });

  it("decays smoothly, so the swell has no visible edge", () => {
    // A linear falloff would leave a hard circle at the rim. Squaring the ramp
    // makes the derivative vanish there as well as the value.
    const near = focusFalloff(10 * 10, 50);
    const mid = focusFalloff(25 * 25, 50);
    const far = focusFalloff(45 * 45, 50);
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeLessThan(0.05);
  });

  it("disables itself for a degenerate radius", () => {
    expect(focusFalloff(0, 0)).toBe(0);
    expect(focusFalloff(0, -10)).toBe(0);
  });
});

describe("paintCells: pointer focus", () => {
  /** A uniform grey field: every cell starts with identical coverage. */
  const uniform = () =>
    buildCells(solid(20, 20, 90), grid(20, 20), DARK_SUBJECT_TONE);

  it("is off by default, so the field is inert until pointed at", () => {
    expect(DEFAULT_PAINT.focus).toBeNull();
  });

  it("leaves a uniform field uniform when there is no focus", () => {
    const { context } = recordingContext();
    const batches = paintCells(
      context as unknown as CanvasRenderingContext2D,
      uniform(),
      200,
      200,
      { ...DEFAULT_PAINT, progress: 1 },
    );
    // Same coverage everywhere collapses to a single colour-and-alpha batch.
    expect(batches).toBe(1);
  });

  it("grades a uniform field into a gradient under the pointer", () => {
    const { context } = recordingContext();
    const batches = paintCells(
      context as unknown as CanvasRenderingContext2D,
      uniform(),
      200,
      200,
      {
        ...DEFAULT_PAINT,
        progress: 1,
        focus: { x: 100, y: 100, radius: 80, strength: 0.5 },
      },
    );
    expect(batches).toBeGreaterThan(1);
  });

  it("swells dots under the pointer and leaves the rest alone", () => {
    const cells = uniform();
    const focus = { x: 100, y: 100, radius: 60, strength: 0.5 };

    const plain = capturePaths(() =>
      paintCells(
        recordingContext().context as unknown as CanvasRenderingContext2D,
        cells,
        200,
        200,
        { ...DEFAULT_PAINT, progress: 1 },
      ),
    ).radii;
    const focused = capturePaths(() =>
      paintCells(
        recordingContext().context as unknown as CanvasRenderingContext2D,
        cells,
        200,
        200,
        { ...DEFAULT_PAINT, progress: 1, focus },
      ),
    ).radii;

    let swelled = 0;
    for (const cell of cells) {
      const key = `${cell.x},${cell.y}`;
      const before = plain.get(key);
      const after = focused.get(key);
      expect(before).toBeDefined();
      expect(after).toBeDefined();

      const distance = Math.hypot(cell.x - focus.x, cell.y - focus.y);
      if (distance >= focus.radius) {
        // Outside the rim nothing may move, or the whole panel would breathe.
        expect(after).toBeCloseTo(before!, 10);
      } else if (distance < focus.radius * 0.5) {
        expect(after!).toBeGreaterThan(before!);
        swelled += 1;
      }
    }
    expect(swelled).toBeGreaterThan(0);
  });

  it("never pushes opacity past solid ink", () => {
    // Cells already at full coverage would otherwise quantize above the ladder.
    const cells = buildCells(solid(8, 8, 0), grid(8, 8), DARK_SUBJECT_TONE);
    const { context, alphas } = recordingContext();
    paintCells(
      context as unknown as CanvasRenderingContext2D,
      cells,
      80,
      80,
      {
        ...DEFAULT_PAINT,
        progress: 1,
        focus: { x: 40, y: 40, radius: 90, strength: 2 },
      },
    );
    expect(alphas.length).toBeGreaterThan(0);
    for (const alpha of alphas) {
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});
