import { describe, expect, it } from "vitest";

import { automataScenes, type SceneAnnotation } from "@/content/home";

import {
  DIM_INK,
  evaluatePerception,
  JITTER_PX,
  PERCEPTION_BEATS,
  PERCEPTION_LOOP_SECONDS,
  perceptionLoopTime,
  REDETECT_AT,
  scanInk,
  stillPerception,
  type PerceptionFrame,
} from "./perception-timeline";

const annotation: SceneAnnotation = {
  box: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
  keypoints: {
    hip: { x: 0.5, y: 0.6 },
    neck: { x: 0.5, y: 0.3 },
    head: { x: 0.5, y: 0.15 },
    hand: { x: 0.3, y: 0.5 },
  },
  bones: [
    ["hip", "neck"],
    ["neck", "head"],
    ["neck", "hand"],
  ],
  label: "TALOS · PATROL",
};

const at = (seconds: number) => evaluatePerception(annotation, seconds);
const STEP = 1 / 120;
const loopSamples = Array.from(
  { length: Math.round(PERCEPTION_LOOP_SECONDS / STEP) },
  (_, i) => i * STEP,
);

const ROWS = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
const inkProfile = (frame: PerceptionFrame) => ROWS.map((v) => scanInk(frame.scan, v));

describe("beats", () => {
  it("runs the six beats in order and fills the loop", () => {
    expect(PERCEPTION_BEATS.map((entry) => entry.beat)).toEqual([
      "scan", "detect", "pose", "label", "track", "release",
    ]);
    expect(PERCEPTION_BEATS[0].start).toBe(0);
    for (let i = 1; i < PERCEPTION_BEATS.length; i += 1) {
      expect(PERCEPTION_BEATS[i].start).toBeGreaterThan(PERCEPTION_BEATS[i - 1].start);
    }
    expect(PERCEPTION_BEATS.at(-1)!.start).toBeLessThan(PERCEPTION_LOOP_SECONDS);
  });

  it.each(PERCEPTION_BEATS.map((entry, i) => [entry.beat, entry.start, PERCEPTION_BEATS[i + 1]?.start ?? PERCEPTION_LOOP_SECONDS] as const))(
    "reports %s from its start until the next beat",
    (beat, start, end) => {
      expect(at(start).beat).toBe(beat);
      expect(at((start + end) / 2).beat).toBe(beat);
      expect(at(end - 1e-6).beat).toBe(beat);
    },
  );

  it("wraps time into the loop", () => {
    expect(perceptionLoopTime(PERCEPTION_LOOP_SECONDS + 1.5)).toBeCloseTo(1.5, 9);
    expect(perceptionLoopTime(-1)).toBeCloseTo(PERCEPTION_LOOP_SECONDS - 1, 9);
    expect(perceptionLoopTime(Number.NaN)).toBe(0);
    expect(perceptionLoopTime(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("scan", () => {
  it("starts with the whole figure dimmed and ends with it fully inked", () => {
    for (const ink of inkProfile(at(0))) expect(ink).toBeCloseTo(DIM_INK, 9);
    for (const ink of inkProfile(at(1.2))) expect(ink).toBeCloseTo(1, 9);
  });

  it("inks rows top to bottom as the line passes", () => {
    const midway = inkProfile(at(0.6));
    for (let i = 1; i < midway.length; i += 1) {
      expect(midway[i]).toBeLessThanOrEqual(midway[i - 1]);
    }
    expect(midway[0]).toBeCloseTo(1, 6);
    expect(midway.at(-1)).toBeCloseTo(DIM_INK, 6);
  });

  it("shows the scanline only during the scan", () => {
    expect(at(0.6).scan.lineAlpha).toBeGreaterThan(0.9);
    expect(at(1.2).scan.lineAlpha).toBe(0);
    expect(at(6).scan.lineAlpha).toBe(0);
  });
});

describe("detect, pose, label", () => {
  it("hides the overlay until detection starts", () => {
    for (const t of [0, 0.6, 1.19]) expect(at(t).overlayAlpha).toBe(0);
  });

  it("brings the box in from the panel edges and locks it on the annotation", () => {
    expect(at(1.2).box).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    const locked = at(2.0).box;
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(locked[key]).toBeCloseTo(annotation.box[key], 9);
    }
    // The box only ever shrinks toward the figure.
    let previous = at(1.2).box.width;
    for (let t = 1.2; t <= 2.0; t += 0.05) {
      expect(at(t).box.width).toBeLessThanOrEqual(previous + 1e-12);
      previous = at(t).box.width;
    }
  });

  it("draws each bone after its parent, one at a time", () => {
    expect(at(2.0).bones.every((bone) => bone.progress === 0)).toBe(true);
    const first = at(2.25).bones;
    expect(first[0].progress).toBeGreaterThan(0);
    expect(first[1].progress).toBe(0);
    for (const t of [2.2, 2.6, 3.0, 3.4]) {
      const bones = at(t).bones;
      for (let i = 1; i < bones.length; i += 1) {
        if (bones[i].progress > 0) expect(bones[i - 1].progress).toBe(1);
      }
    }
    expect(at(3.5).bones.every((bone) => bone.progress === 1)).toBe(true);
  });

  it("reveals a keypoint only once its bone has arrived", () => {
    expect(at(2.0).keypoints).toEqual([]);
    expect(at(2.1).keypoints.map((k) => k.name)).toEqual(["hip"]);
    expect(at(3.5).keypoints.map((k) => k.name).sort()).toEqual(
      Object.keys(annotation.keypoints).sort(),
    );
  });

  it("types the label in order and completes it", () => {
    expect(at(3.5).label).toBe("");
    const partial = at(3.85).label;
    expect(annotation.label.startsWith(partial)).toBe(true);
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(annotation.label.length);
    expect(at(4.2).label).toBe(annotation.label);
    expect(at(9).label).toBe(annotation.label);
  });
});

describe("track and release", () => {
  it("keeps jitter within the bound and at rest outside tracking", () => {
    for (const t of loopSamples) {
      const { jitter, beat } = at(t);
      expect(Math.abs(jitter.x)).toBeLessThanOrEqual(JITTER_PX);
      expect(Math.abs(jitter.y)).toBeLessThanOrEqual(JITTER_PX);
      if (beat !== "track") expect(jitter).toEqual({ x: 0, y: 0 });
    }
    // It does actually wobble.
    expect(Math.abs(at(6).jitter.x) + Math.abs(at(6).jitter.y)).toBeGreaterThan(0.1);
  });

  it("moves jitter smoothly, like a tracker rather than noise", () => {
    for (let i = 1; i < loopSamples.length; i += 1) {
      const a = at(loopSamples[i - 1]).jitter;
      const b = at(loopSamples[i]).jitter;
      expect(Math.abs(b.x - a.x)).toBeLessThan(0.15);
      expect(Math.abs(b.y - a.y)).toBeLessThan(0.15);
    }
  });

  it("flickers once at re-detect and recovers", () => {
    expect(at(REDETECT_AT - 0.05).overlayAlpha).toBeCloseTo(1, 9);
    expect(at(REDETECT_AT + 0.12).overlayAlpha).toBeLessThan(0.3);
    expect(at(REDETECT_AT + 0.3).overlayAlpha).toBeCloseTo(1, 9);
    const dips = loopSamples.filter((t) => {
      const frame = at(t);
      return frame.beat === "track" && frame.overlayAlpha < 0.5;
    });
    expect(Math.max(...dips) - Math.min(...dips)).toBeLessThan(0.3);
  });

  it("fades the overlay before dimming the dots", () => {
    const late = at(11.2);
    expect(late.overlayAlpha).toBe(0);
    for (const ink of inkProfile(late)) expect(ink).toBeCloseTo(1, 9);
  });

  it("keeps every drawn bone inside the box once detection has locked", () => {
    for (const t of loopSamples.filter((t) => t >= 2)) {
      const { box, bones } = at(t);
      for (const { from, to } of bones) {
        for (const p of [from, to]) {
          expect(p.x).toBeGreaterThanOrEqual(box.x - 1e-9);
          expect(p.x).toBeLessThanOrEqual(box.x + box.width + 1e-9);
          expect(p.y).toBeGreaterThanOrEqual(box.y - 1e-9);
          expect(p.y).toBeLessThanOrEqual(box.y + box.height + 1e-9);
        }
      }
    }
  });
});

describe("loop seam", () => {
  it("is continuous in everything a visitor can see", () => {
    const end = at(PERCEPTION_LOOP_SECONDS - 1e-6);
    const start = at(0);
    expect(end.overlayAlpha).toBeCloseTo(start.overlayAlpha, 6);
    expect(end.scan.lineAlpha).toBeCloseTo(start.scan.lineAlpha, 3);
    expect(end.jitter).toEqual(start.jitter);
    inkProfile(end).forEach((ink, i) => expect(ink).toBeCloseTo(inkProfile(start)[i], 6));
  });

  it("never jumps between neighbouring frames", () => {
    for (let i = 1; i <= loopSamples.length; i += 1) {
      const a = at(loopSamples[i - 1]);
      const b = at(i === loopSamples.length ? PERCEPTION_LOOP_SECONDS : loopSamples[i]);
      // Allow the fastest beat (the 0.24s flicker) at 120fps sampling.
      expect(Math.abs(b.overlayAlpha - a.overlayAlpha), `t=${loopSamples[i - 1]}`).toBeLessThan(0.12);
      inkProfile(b).forEach((ink, row) =>
        expect(Math.abs(ink - inkProfile(a)[row])).toBeLessThan(0.15),
      );
    }
  });
});

describe("reduced motion", () => {
  it("returns the fully annotated pose regardless of time", () => {
    const still = stillPerception(annotation);
    for (const t of [0, 1, 5.5, 11.9]) {
      expect(evaluatePerception(annotation, t, { reducedMotion: true })).toEqual(still);
    }
    expect(still.still).toBe(true);
    expect(still.overlayAlpha).toBe(1);
    expect(still.label).toBe(annotation.label);
    expect(still.bones.every((bone) => bone.progress === 1)).toBe(true);
    expect(still.keypoints).toHaveLength(Object.keys(annotation.keypoints).length);
    expect(still.jitter).toEqual({ x: 0, y: 0 });
    expect(still.scan.lineAlpha).toBe(0);
    for (const ink of inkProfile(still)) expect(ink).toBeCloseTo(1, 9);
  });
});

describe("registered scenes", () => {
  it.each(automataScenes.map((scene) => [scene.id, scene.annotation] as const))(
    "%s completes its pose and label before tracking",
    (_id, sceneAnnotation) => {
      const frame = evaluatePerception(sceneAnnotation, 4.2);
      expect(frame.bones.every((bone) => bone.progress === 1)).toBe(true);
      expect(frame.label).toBe(sceneAnnotation.label);
    },
  );
});
