import { describe, expect, it } from "vitest";

import {
  createReferenceBitmapField,
  isDitherThresholdVisible,
  resolveIcarusArtworkPose,
  resolveSisyphusArtworkPose,
  resolveSisyphusArtworkRotation,
  updateReferenceBitmapField,
} from "./reference-bitmap-field";
import { createMythicScene, updateMythicScene } from "./scenes";

describe("reference bitmap motion", () => {
  it("moves Sisyphus visibly uphill on an approximately 24 second loop", () => {
    const state = createMythicScene("sisyphus", 720, 450);
    const field = createReferenceBitmapField("sisyphus", 720, 450);
    if (state.kind !== "sisyphus") return;
    const initialProgress = field.climbProgress;
    let elapsed = 0;

    while (field.climbProgress >= initialProgress && elapsed < 30) {
      updateMythicScene(state, 1 / 60);
      updateReferenceBitmapField(field, state, 1 / 60);
      elapsed += 1 / 60;
    }

    expect(elapsed).toBeGreaterThan(22);
    expect(elapsed).toBeLessThan(27);
    expect(field.climbProgress).toBeLessThan(initialProgress);
    expect(field.visibility).toBeGreaterThanOrEqual(0);
    expect(field.visibility).toBeLessThanOrEqual(1);
  });

  it("falls under gravity and drag on an approximately 18 second cycle", () => {
    for (const [width, height] of [
      [720, 450],
      [195, 176],
    ]) {
      const state = createMythicScene("icarus", width, height);
      const field = createReferenceBitmapField("icarus", width, height);
      if (state.kind !== "icarus") continue;
      let elapsed = 0;

      while (state.cycle === 0 && elapsed < 25) {
        updateMythicScene(state, 1 / 60);
        updateReferenceBitmapField(field, state, 1 / 60);
        elapsed += 1 / 60;
      }

      expect(elapsed).toBeGreaterThan(16);
      expect(elapsed).toBeLessThan(21);
      expect(state.figure.position.y).toBeCloseTo(state.height * 0.35, 0);
      expect(field.visibility).toBe(0);
    }
  });

  it("keeps every motion value stable when simulation delta is zero", () => {
    for (const kind of ["sisyphus", "icarus"] as const) {
      const state = createMythicScene(kind, 720, 450);
      const field = createReferenceBitmapField(kind, 720, 450);
      const snapshot = structuredClone(field);
      if (state.kind === "northstar") continue;
      updateReferenceBitmapField(field, state, 0);
      expect(field).toEqual(snapshot);
    }
  });

  it("uses a monotonic dither with a completely empty zero-visibility mask", () => {
    const thresholds = [0, 0.12, 0.49, 0.8, 0.999];
    for (const threshold of thresholds) {
      expect(isDitherThresholdVisible(threshold, 0)).toBe(false);
      expect(
        Number(isDitherThresholdVisible(threshold, 0.25)),
      ).toBeLessThanOrEqual(
        Number(isDitherThresholdVisible(threshold, 0.75)),
      );
    }
  });

  it("aligns Sisyphus with the uphill grade without introducing rotation jitter", () => {
    const state = createMythicScene("sisyphus", 720, 450);
    if (state.kind !== "sisyphus") return;
    const rotations = Array.from({ length: 12 }, (_, index) =>
      resolveSisyphusArtworkRotation(
        state,
        state.width * (0.69 + (index / 11) * 0.13),
        -0.018,
      ),
    );

    expect(Math.max(...rotations)).toBeLessThan(-0.22);
    expect(Math.min(...rotations)).toBeGreaterThanOrEqual(-0.74);
    expect(Math.max(...rotations) - Math.min(...rotations)).toBeLessThan(0.22);
  });

  it("keeps Sisyphus hands tangent to a dominant, physically rolling boulder", () => {
    const state = createMythicScene("sisyphus", 720, 450);
    const field = createReferenceBitmapField("sisyphus", 720, 450);
    if (state.kind !== "sisyphus") return;
    const start = resolveSisyphusArtworkPose(field, state, 291);
    field.climbProgress += 0.4;
    const later = resolveSisyphusArtworkPose(field, state, 291);

    expect(start.rockScale).toBeGreaterThan(start.characterScale);
    expect(
      Math.hypot(start.handX - start.rockX, start.handY - start.rockY),
    ).toBeCloseTo(start.rockRadius * 0.92, 0);
    expect(later.rockX).toBeGreaterThan(start.rockX);
    expect(later.rockY).toBeLessThan(start.rockY);
    expect(later.rockRotation).toBeGreaterThan(start.rockRotation);
  });

  it("reserves visible falling distance for Icarus at desktop and mobile sizes", () => {
    for (const [width, height] of [
      [720, 450],
      [195, 176],
    ]) {
      const state = createMythicScene("icarus", width, height);
      if (state.kind !== "icarus") continue;
      const initial = resolveIcarusArtworkPose(state);
      expect(initial).not.toBeNull();
      if (!initial) continue;

      state.figure.position.y = height * 0.82;
      const fallen = resolveIcarusArtworkPose(state);
      expect(fallen).not.toBeNull();
      if (!fallen) continue;

      expect(initial.verticalTravel).toBeGreaterThan(height * 0.12);
      expect(fallen.rootY - initial.rootY).toBeGreaterThan(height * 0.08);
    }
  });
});
