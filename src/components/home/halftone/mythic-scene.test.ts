import { describe, expect, it } from "vitest";

import { MYTHIC_LAYERS, STAGE, type MythicLayerId, type MythicSceneId } from "./mythic-rig";
import { SCENE_DURATION, sceneFrame } from "./mythic-scene";
import { fitStage, SUPERSAMPLE } from "./mythic-stage";
import type { Grid } from "./halftone-grid";

const ALL_SCENES: MythicSceneId[] = ["sisyphus", "icarus"];

/** Where the soaring act of `icarus` hands over to the fall. */
const ICARUS_SEAM = SCENE_DURATION.icarus * 0.46;

const layerAt = (scene: MythicSceneId, time: number, id: MythicLayerId) => {
  const found = sceneFrame(scene, time).layers.find((layer) => layer.id === id);
  if (!found) throw new Error(`${id} missing from ${scene} at t=${time}`);
  return found;
};

/**
 * Exact axis-aligned bounds of a placed layer, accounting for its pivot and
 * rotation. The pivot is not the centre — the figure turns about its hands — so
 * a naive half-width estimate would be wrong.
 */
const layerBounds = (layer: {
  id: MythicLayerId;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}) => {
  const { source, pivot } = MYTHIC_LAYERS[layer.id];
  const width = source.width * layer.scale;
  const height = source.height * layer.scale;
  const cos = Math.cos(layer.rotation);
  const sin = Math.sin(layer.rotation);

  const corners = [
    [-width * pivot.x, -height * pivot.y],
    [width * (1 - pivot.x), -height * pivot.y],
    [width * (1 - pivot.x), height * (1 - pivot.y)],
    [-width * pivot.x, height * (1 - pivot.y)],
  ].map(([lx, ly]) => ({
    x: layer.x + lx * cos - ly * sin,
    y: layer.y + lx * sin + ly * cos,
  }));

  return {
    left: Math.min(...corners.map((c) => c.x)),
    right: Math.max(...corners.map((c) => c.x)),
    top: Math.min(...corners.map((c) => c.y)),
    bottom: Math.max(...corners.map((c) => c.y)),
  };
};

/** Samples a value across one loop of a scene. */
const overLoop = <T,>(
  scene: MythicSceneId,
  samples: number,
  read: (time: number) => T,
): T[] => {
  const duration = SCENE_DURATION[scene];
  return Array.from({ length: samples }, (_, index) =>
    read((index / samples) * duration),
  );
};

describe("sceneFrame", () => {
  it("is deterministic: the same timestamp yields the same frame", () => {
    expect(sceneFrame("sisyphus", 3.25)).toEqual(sceneFrame("sisyphus", 3.25));
    expect(sceneFrame("icarus", 7.5)).toEqual(sceneFrame("icarus", 7.5));
  });

  it("loops seamlessly: the end of a cycle matches its start", () => {
    for (const scene of ALL_SCENES) {
      const start = sceneFrame(scene, 0);
      const wrapped = sceneFrame(scene, SCENE_DURATION[scene]);
      expect(wrapped).toEqual(start);
    }
  });

  it("survives a non-finite or negative clock", () => {
    for (const time of [Number.NaN, Number.POSITIVE_INFINITY, -5]) {
      const frame = sceneFrame("sisyphus", time);
      expect(frame.layers.length).toBeGreaterThan(0);
      for (const layer of frame.layers) {
        expect(Number.isFinite(layer.x)).toBe(true);
        expect(Number.isFinite(layer.y)).toBe(true);
        expect(Number.isFinite(layer.rotation)).toBe(true);
      }
    }
  });

  it("never emits a non-finite transform anywhere in any loop", () => {
    for (const scene of ALL_SCENES) {
      for (const frame of overLoop(scene, 120, (time) => sceneFrame(scene, time))) {
        for (const layer of frame.layers) {
          expect(Number.isFinite(layer.x)).toBe(true);
          expect(Number.isFinite(layer.y)).toBe(true);
          expect(Number.isFinite(layer.rotation)).toBe(true);
          expect(layer.scale).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("sisyphus", () => {
  it("carries the rock uphill: rightward and upward together", () => {
    const early = layerAt("sisyphus", 0.5, "sisyphus-rock");
    const late = layerAt("sisyphus", 7, "sisyphus-rock");
    expect(late.x).toBeGreaterThan(early.x);
    // Screen y grows downward, so climbing means y decreases.
    expect(late.y).toBeLessThan(early.y);
  });

  it("climbs monotonically until the rock breaks away", () => {
    const climb = SCENE_DURATION.sisyphus * 0.74;
    let previous = -Infinity;
    for (let time = 0; time < climb - 0.1; time += 0.25) {
      const x = layerAt("sisyphus", time, "sisyphus-rock").x;
      expect(x).toBeGreaterThanOrEqual(previous - 1e-6);
      previous = x;
    }
  });

  it("loses the rock back down the hill near the end of the loop", () => {
    const crest = layerAt("sisyphus", SCENE_DURATION.sisyphus * 0.73, "sisyphus-rock");
    const after = layerAt("sisyphus", SCENE_DURATION.sisyphus * 0.99, "sisyphus-rock");
    expect(after.x).toBeLessThan(crest.x);
    // Back down the slope means further down the screen.
    expect(after.y).toBeGreaterThan(crest.y);
  });

  it("releases the rock and straightens the figure without a jump", () => {
    const release = SCENE_DURATION.sisyphus * 0.74;
    const before = sceneFrame("sisyphus", release - 0.001);
    const after = sceneFrame("sisyphus", release + 0.001);

    for (const layer of before.layers) {
      const match = after.layers.find((other) => other.id === layer.id)!;
      expect(Math.hypot(match.x - layer.x, match.y - layer.y)).toBeLessThan(0.01);
      expect(Math.abs(match.rotation - layer.rotation)).toBeLessThan(0.00001);
      expect(match.scale).toBeCloseTo(layer.scale, 10);
    }
  });

  it("rolls continuously from the crest with rotation matching its travel", () => {
    const release = SCENE_DURATION.sisyphus * 0.74;
    const crest = layerAt("sisyphus", release, "sisyphus-rock");
    const radius = (MYTHIC_LAYERS["sisyphus-rock"].source.width * crest.scale) / 2;

    for (const offset of [0.001, 0.1, 0.5, 1, 2]) {
      const rock = layerAt("sisyphus", release + offset, "sisyphus-rock");
      const distance = Math.hypot(rock.x - crest.x, rock.y - crest.y);
      expect(crest.rotation - rock.rotation).toBeCloseTo(distance / radius, 8);
    }
  });

  it("returns the rock to its starting position before the loop wraps", () => {
    const start = layerAt("sisyphus", 0, "sisyphus-rock");
    const end = layerAt("sisyphus", SCENE_DURATION.sisyphus - 0.00001, "sisyphus-rock");
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(0.01);
    expect(end.rotation).toBeCloseTo(start.rotation, 4);
  });

  it("rolls the rock rather than sliding it", () => {
    // Rolling without slipping: the turned angle tracks distance travelled
    // divided by the radius, so a climb must produce a matching rotation.
    const a = layerAt("sisyphus", 1, "sisyphus-rock");
    const b = layerAt("sisyphus", 5, "sisyphus-rock");
    const travelled = Math.hypot(b.x - a.x, b.y - a.y);
    const radius = (MYTHIC_LAYERS["sisyphus-rock"].source.width * a.scale) / 2;
    const turned = Math.abs(b.rotation - a.rotation);
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeCloseTo(travelled / radius, 0);
  });

  it("unwinds the rotation as the rock rolls back", () => {
    const crest = layerAt("sisyphus", SCENE_DURATION.sisyphus * 0.73, "sisyphus-rock");
    const fallen = layerAt("sisyphus", SCENE_DURATION.sisyphus * 0.99, "sisyphus-rock");
    expect(fallen.rotation).toBeLessThan(crest.rotation);
  });

  it("keeps the figure's hands at the rock while it is being pushed", () => {    for (let time = 0.5; time < SCENE_DURATION.sisyphus * 0.7; time += 0.5) {
      const rock = layerAt("sisyphus", time, "sisyphus-rock");
      const figure = layerAt("sisyphus", time, "sisyphus-figure");
      // The rock is sized from the figure's reach, so read its radius from the
      // frame rather than assuming a fixed scale.
      const radius = (MYTHIC_LAYERS["sisyphus-rock"].source.width * rock.scale) / 2;
      // The figure's pivot is between its hands. They should sit just off the
      // rock's surface: near enough to read as pushing, far enough that the
      // torso is not buried inside it.
      const distance = Math.hypot(figure.x - rock.x, figure.y - rock.y);
      expect(distance).toBeGreaterThan(radius);
      expect(distance).toBeLessThan(radius * 2.1);
    }
  });

  it("sizes the rock from the figure so the two always relate", () => {
    // Both are derived from the same reach, so the ratio must hold all climb.
    const ratios: number[] = [];
    for (let time = 0.5; time < SCENE_DURATION.sisyphus * 0.7; time += 0.5) {
      const rock = layerAt("sisyphus", time, "sisyphus-rock");
      ratios.push(rock.scale);
    }
    expect(Math.max(...ratios) - Math.min(...ratios)).toBeLessThan(1e-6);
  });

  it("knocks the figure out of the rock so it stays legible", () => {
    const figure = layerAt("sisyphus", 3, "sisyphus-figure");
    expect(figure.knockout).toBe(true);
  });

  it("draws the figure in front of the rock", () => {
    const frame = sceneFrame("sisyphus", 3);
    const rock = frame.layers.find((l) => l.id === "sisyphus-rock")!;
    const figure = frame.layers.find((l) => l.id === "sisyphus-figure")!;
    expect(figure.depth).toBeGreaterThan(rock.depth);
  });

  it("gives the scene a hillside to climb", () => {
    const frame = sceneFrame("sisyphus", 2);
    expect(frame.ground.length).toBeGreaterThan(0);
    const [hill] = frame.ground;
    // Rising left to right.
    expect(hill.x2).toBeGreaterThan(hill.x1);
    expect(hill.y2).toBeLessThan(hill.y1);
  });

  it("keeps the boulder's contact point on the visible hillside all loop", () => {
    for (let time = 0; time < SCENE_DURATION.sisyphus; time += 0.1) {
      const frame = sceneFrame("sisyphus", time);
      const rock = frame.layers.find((layer) => layer.id === "sisyphus-rock")!;
      const hill = frame.ground[0];
      const dx = hill.x2 - hill.x1;
      const dy = hill.y2 - hill.y1;
      const length = Math.hypot(dx, dy);
      const radius = (MYTHIC_LAYERS[rock.id].source.width * rock.scale) / 2;
      const contactX = rock.x - (dy / length) * radius;
      const contactY = rock.y + (dx / length) * radius;
      const fromStartX = contactX - hill.x1;
      const fromStartY = contactY - hill.y1;
      const along = (fromStartX * dx + fromStartY * dy) / length;
      const offSurface = (fromStartX * dy - fromStartY * dx) / length;

      expect(offSurface).toBeCloseTo(0, 8);
      expect(along).toBeGreaterThan(0);
      expect(along).toBeLessThan(length);
    }
  });

  it("keeps both layers inside the crop the desktop panel actually shows", () => {
    // The panel is 35vw x 100vh, about 0.56 aspect against the stage's 0.667, so
    // a cover fit keeps only the middle ~84% of the stage width. Anything
    // outside that band is cropped away on a normal desktop window.
    const visibleWidth = STAGE.height * 0.56;
    const margin = (STAGE.width - visibleWidth) / 2;

    for (let time = 0; time < SCENE_DURATION.sisyphus; time += 0.2) {
      for (const layer of sceneFrame("sisyphus", time).layers) {
        const bounds = layerBounds(layer);
        expect(bounds.left).toBeGreaterThan(margin - 8);
        expect(bounds.right).toBeLessThan(STAGE.width - margin + 8);
        expect(bounds.top).toBeGreaterThan(-8);
        expect(bounds.bottom).toBeLessThan(STAGE.height + 8);
      }
    }
  });
});

describe("icarus: soaring act", () => {
  /** Wing deflection either side of the body, which is what "beating" means. */
  const spreadAt = (time: number) => {
    const body = layerAt("icarus", time, "icarus-body").rotation;
    const left = layerAt("icarus", time, "icarus-left-wing").rotation;
    const right = layerAt("icarus", time, "icarus-right-wing").rotation;
    return { left: left - body, right: right - body };
  };

  it("beats symmetrically about the body's own angle", () => {
    // Symmetry is about the body, not about the stage: he banks, and the wings
    // must bank with him rather than staying level to the frame.
    for (let time = 0; time < ICARUS_SEAM; time += 0.1) {
      const { left, right } = spreadAt(time);
      expect(left).toBeCloseTo(-right, 5);
    }
  });

  it("actually beats: the wings sweep through a wide arc", () => {
    const angles: number[] = [];
    for (let time = 0; time < ICARUS_SEAM; time += 0.05) {
      angles.push(spreadAt(time).left);
    }
    expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.6);
  });

  it("holds altitude instead of falling through the act", () => {
    // The whole point of merging the wingbeat in is that he is flying here. He
    // may settle a little as the wax softens, but he must not simply descend.
    const heights: number[] = [];
    for (let time = 0; time < ICARUS_SEAM; time += 0.1) {
      heights.push(layerAt("icarus", time, "icarus-body").y);
    }
    const drift = Math.max(...heights) - Math.min(...heights);
    expect(drift).toBeLessThan(STAGE.height * 0.14);
  });

  it("stays fully in frame while he is still flying", () => {
    for (let time = 0; time < ICARUS_SEAM; time += 0.1) {
      for (const layer of sceneFrame("icarus", time).layers) {
        const bounds = layerBounds(layer);
        expect(bounds.top, `${layer.id} at t=${time.toFixed(1)}`).toBeGreaterThan(-8);
        expect(bounds.bottom, `${layer.id} at t=${time.toFixed(1)}`).toBeLessThan(
          STAGE.height + 8,
        );
      }
    }
  });

  it("loses the beat's bite before the fall, so the fall has a cause", () => {
    const swing = (from: number, to: number) => {
      const values: number[] = [];
      for (let time = from; time < to; time += 0.05) {
        values.push(spreadAt(time).left);
      }
      return Math.max(...values) - Math.min(...values);
    };
    // Early in the act versus the last stretch before the wax gives out.
    expect(swing(0, ICARUS_SEAM * 0.4)).toBeGreaterThan(
      swing(ICARUS_SEAM * 0.75, ICARUS_SEAM),
    );
  });
});

describe("icarus: the fall", () => {
  it("joins the soaring act without a jump", () => {
    // The seam is the one place a two-act scene can visibly break. Sampling
    // either side of it is cheaper and more direct than trusting the algebra.
    const before = sceneFrame("icarus", ICARUS_SEAM - 0.001);
    const after = sceneFrame("icarus", ICARUS_SEAM + 0.001);
    for (const layer of before.layers) {
      const match = after.layers.find((other) => other.id === layer.id)!;
      expect(match.x).toBeCloseTo(layer.x, 1);
      expect(match.y).toBeCloseTo(layer.y, 1);
      expect(match.rotation).toBeCloseTo(layer.rotation, 2);
    }
  });

  it("falls: y increases across the act", () => {
    let previous = -Infinity;
    for (let time = ICARUS_SEAM; time < SCENE_DURATION.icarus; time += 0.25) {
      const y = layerAt("icarus", time, "icarus-body").y;
      expect(y).toBeGreaterThan(previous);
      previous = y;
    }
  });

  it("accelerates, rather than falling at a constant rate", () => {
    const body = (time: number) => layerAt("icarus", time, "icarus-body").y;
    const early = body(ICARUS_SEAM + 2) - body(ICARUS_SEAM + 1);
    const late = body(SCENE_DURATION.icarus - 1) - body(SCENE_DURATION.icarus - 2);
    expect(late).toBeGreaterThan(early * 1.5);
  });

  it("clears the bottom of the frame before the loop restarts", () => {
    const end = SCENE_DURATION.icarus * 0.999;
    for (const layer of sceneFrame("icarus", end).layers) {
      expect(layerBounds(layer).top).toBeGreaterThan(STAGE.height);
    }
  });

  it("tumbles as it falls", () => {
    const a = layerAt("icarus", ICARUS_SEAM + 1, "icarus-body").rotation;
    const b = layerAt("icarus", ICARUS_SEAM + 5, "icarus-body").rotation;
    expect(Math.abs(b - a)).toBeGreaterThan(0.5);
  });

  it("lets the wings go slack: they splay wider than the beat ever swung", () => {
    const splay = (time: number) => {
      const body = layerAt("icarus", time, "icarus-body").rotation;
      const left = layerAt("icarus", time, "icarus-left-wing").rotation;
      const right = layerAt("icarus", time, "icarus-right-wing").rotation;
      // Mirrored pair, so trailing shows up as the gap between them widening.
      expect(left - body).toBeCloseTo(-(right - body), 5);
      return Math.abs(left - body);
    };
    // The beat itself never exceeds 0.52 rad either side.
    expect(splay(SCENE_DURATION.icarus * 0.95)).toBeGreaterThan(0.8);
  });

  it("loses wing authority as the fall progresses", () => {
    const spread = (from: number, to: number) => {
      const values: number[] = [];
      for (let time = from; time < to; time += 0.05) {
        const left = layerAt("icarus", time, "icarus-left-wing").rotation;
        const body = layerAt("icarus", time, "icarus-body").rotation;
        values.push(left - body);
      }
      return Math.max(...values) - Math.min(...values);
    };
    expect(spread(ICARUS_SEAM, ICARUS_SEAM + 1.5)).toBeGreaterThan(
      spread(SCENE_DURATION.icarus - 1.5, SCENE_DURATION.icarus),
    );
  });
});

describe("icarus: rig", () => {
  it("keeps both wings attached to the body's pivot", () => {
    for (let time = 0; time < SCENE_DURATION.icarus; time += 0.25) {
      const body = layerAt("icarus", time, "icarus-body");
      for (const id of ["icarus-left-wing", "icarus-right-wing"] as const) {
        const wing = layerAt("icarus", time, id);
        expect(wing.x).toBeCloseTo(body.x, 5);
        expect(wing.y).toBeCloseTo(body.y, 5);
      }
    }
  });

  it("draws the body over both wings", () => {
    const frame = sceneFrame("icarus", 3);
    const body = frame.layers.find((l) => l.id === "icarus-body")!;
    for (const id of ["icarus-left-wing", "icarus-right-wing"] as const) {
      expect(body.depth).toBeGreaterThan(
        frame.layers.find((l) => l.id === id)!.depth,
      );
    }
  });

  it("knocks the body out of the wings so it stays legible", () => {
    // Body and wings are both ink, so without this the torso screens to the
    // same grey as the wing it crosses and disappears into it.
    expect(layerAt("icarus", 3, "icarus-body").knockout).toBe(true);
  });
});

describe("framing", () => {
  // The panel is 35vw x 100vh, about 0.56 aspect against the stage's 0.667, so a
  // cover fit keeps only the middle ~84% of the stage width.
  const visibleWidth = STAGE.height * 0.56;
  const margin = (STAGE.width - visibleWidth) / 2;

  it("keeps every scene inside the horizontal crop the panel shows", () => {
    for (const scene of ALL_SCENES) {
      for (let time = 0; time < SCENE_DURATION[scene]; time += 0.1) {
        for (const layer of sceneFrame(scene, time).layers) {
          const bounds = layerBounds(layer);
          // A layer that has already cleared the frame vertically cannot be
          // mis-framed horizontally: nothing of it is on screen. Guarding it
          // anyway would force the fall to stay artificially narrow long after
          // Icarus has dropped out of sight.
          if (bounds.top > STAGE.height || bounds.bottom < 0) continue;
          expect(
            bounds.left,
            `${scene} ${layer.id} at t=${time.toFixed(1)}`,
          ).toBeGreaterThan(margin - 8);
          expect(
            bounds.right,
            `${scene} ${layer.id} at t=${time.toFixed(1)}`,
          ).toBeLessThan(STAGE.width - margin + 8);
        }
      }
    }
  });
});

describe("fitStage", () => {
  const grid = (columns: number, rows: number): Grid => ({
    columns,
    rows,
    cellSize: 1,
    crop: { x: 0, y: 0, width: columns, height: rows },
  });

  it("covers the grid, leaving no empty band", () => {
    const fit = fitStage(grid(84, 150));
    expect(STAGE.width * fit.scale).toBeGreaterThanOrEqual(84 - 1e-9);
    expect(STAGE.height * fit.scale).toBeGreaterThanOrEqual(150 - 1e-9);
  });

  it("centres the overflow so the subject stays in view", () => {
    // A landscape grid overflows the stage horizontally; the offsets must be
    // symmetric so the crop takes equal bites from both sides.
    const fit = fitStage(grid(200, 100));
    const coveredWidth = STAGE.width * fit.scale;
    expect(fit.offsetX).toBeCloseTo((200 - coveredWidth) / 2, 6);
  });

  it("degrades to zero scale for an empty grid", () => {
    expect(fitStage(grid(0, 0)).scale).toBe(0);
    expect(fitStage(grid(0, 0), SUPERSAMPLE).scale).toBe(0);
  });

  it("frames identically at every supersampling factor", () => {
    // The whole point of supersampling is that it changes resolution and nothing
    // else. If the framing shifted with the sample rate, the tuned scene
    // constants and the bounds tests above would apply to a different crop than
    // the one that ships.
    const target = grid(152, 272);
    const plain = fitStage(target);
    for (const sample of [2, SUPERSAMPLE, 4]) {
      const scaled = fitStage(target, sample);
      expect(scaled.scale).toBeCloseTo(plain.scale * sample, 10);
      expect(scaled.offsetX).toBeCloseTo(plain.offsetX * sample, 10);
      expect(scaled.offsetY).toBeCloseTo(plain.offsetY * sample, 10);
    }
  });

  it("still covers the buffer once supersampled", () => {
    const fit = fitStage(grid(152, 272), SUPERSAMPLE);
    expect(STAGE.width * fit.scale).toBeGreaterThanOrEqual(
      152 * SUPERSAMPLE - 1e-9,
    );
    expect(STAGE.height * fit.scale).toBeGreaterThanOrEqual(
      272 * SUPERSAMPLE - 1e-9,
    );
  });

  it("samples enough to put aliasing below one alpha step", () => {
    // 16 alpha levels means a cell must resolve coverage to about 6%. A 3x3 box
    // gives 9 samples per cell, so the quantization error of the coverage
    // estimate is at most ~11% before filtering and well under a step after it.
    // Dropping to 1x would put every silhouette edge on a cell boundary.
    expect(SUPERSAMPLE).toBeGreaterThanOrEqual(3);
  });
});

describe("sisyphus: the boulder keeps its size", () => {
  const rockScaleAt = (time: number) =>
    layerAt("sisyphus", time, "sisyphus-rock").scale;

  it("is the same size while pushing and while rolling away", () => {
    // The rock is sized from how far the hands stand off the hill. Deriving that
    // from the live body angle tied its size to his posture, so straightening up
    // once the rock escaped shrank it by roughly a third — reading as a
    // deflating boulder rather than one rolling downhill.
    const duration = SCENE_DURATION.sisyphus;
    const samples: number[] = [];
    for (let t = 0; t < duration; t += duration / 60) {
      samples.push(rockScaleAt(t));
    }
    const min = Math.min(...samples);
    const max = Math.max(...samples);
    expect(max / min).toBeCloseTo(1, 10);
  });

  it("still meets the hands while he is pushing", () => {
    // Guards the reason the size is derived at all: a rock he could brace
    // against. Measured mid-climb, the gap between hands and rock surface must
    // be small relative to the rock.
    const t = SCENE_DURATION.sisyphus * 0.4;
    const rock = layerAt("sisyphus", t, "sisyphus-rock");
    const figure = layerAt("sisyphus", t, "sisyphus-figure");
    const rockRadius =
      (MYTHIC_LAYERS["sisyphus-rock"].source.width * rock.scale) / 2;
    const gap =
      Math.hypot(rock.x - figure.x, rock.y - figure.y) - rockRadius;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(rockRadius * 0.6);
  });
});

describe("loop dissolve", () => {
  const opacities = (scene: MythicSceneId, time: number) =>
    sceneFrame(scene, time).layers.map((layer) => layer.opacity ?? 1);

  it("starts and ends every loop on blank paper", () => {
    // Without this the wrap is a hard cut: Sisyphus teleports from the crest
    // back to the foot of the hill and Icarus pops back into frame at full ink.
    for (const scene of ALL_SCENES) {
      const duration = SCENE_DURATION[scene];
      for (const value of opacities(scene, 0)) {
        expect(value).toBeCloseTo(0, 10);
      }
      // Just short of the wrap, i.e. the frame the cut used to jump from.
      for (const value of opacities(scene, duration - 0.001)) {
        expect(value).toBeLessThan(0.02);
      }
    }
  });

  it("is fully inked through the body of the loop", () => {
    for (const scene of ALL_SCENES) {
      const duration = SCENE_DURATION[scene];
      for (let t = duration * 0.1; t < duration * 0.9; t += duration / 40) {
        for (const value of opacities(scene, t)) {
          expect(value).toBe(1);
        }
      }
    }
  });

  it("rises monotonically out of the dissolve", () => {
    for (const scene of ALL_SCENES) {
      let previous = -1;
      for (let t = 0; t <= 0.5; t += 0.05) {
        const value = Math.min(...opacities(scene, t));
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
      expect(previous).toBe(1);
    }
  });

  it("leaves faster than it arrives", () => {
    // A symmetric fade long enough to read on the way in also swallowed the last
    // third of the boulder's roll back down the hill. Measured as the time each
    // side takes to reach half ink.
    const duration = SCENE_DURATION.sisyphus;
    const half = (times: number[]) =>
      times.find((t) => Math.min(...opacities("sisyphus", t)) >= 0.5);
    const step = 0.01;
    const rising: number[] = [];
    for (let t = 0; t < 1; t += step) rising.push(t);
    const inHalf = half(rising) ?? Infinity;

    let outHalf = Infinity;
    for (let back = step; back < 1; back += step) {
      if (Math.min(...opacities("sisyphus", duration - back)) >= 0.5) {
        outHalf = back;
        break;
      }
    }
    expect(outHalf).toBeLessThan(inHalf);
  });

  it("fades the hillside with the figures", () => {
    // The ground is a stroke rather than a layer, so it needs its own tone
    // scaled or the hill would stay behind while the figures dissolved.
    const lit = sceneFrame("sisyphus", SCENE_DURATION.sisyphus * 0.5).ground;
    const fading = sceneFrame("sisyphus", 0.05).ground;
    expect(lit.length).toBeGreaterThan(0);
    expect(fading).toHaveLength(lit.length);
    for (let i = 0; i < lit.length; i += 1) {
      expect(fading[i].tone).toBeLessThan(lit[i].tone);
      expect(fading[i].tone).toBeGreaterThanOrEqual(0);
    }
  });

  it("does not dim the pose held under reduced motion", () => {
    // `stillTime` is what a visitor who prefers reduced motion sees, and it must
    // not land in a dissolve.
    for (const [scene, still] of [
      ["sisyphus", 4],
      ["icarus", 2],
    ] as const) {
      for (const value of opacities(scene, still)) {
        expect(value).toBe(1);
      }
    }
  });
});
