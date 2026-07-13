import { describe, expect, it } from "vitest";

import {
  configureReferenceMotion,
  constrainTransformToViewport,
  createReferenceMotion,
  stepReferenceMotion,
  transformForRole,
  transformMotionPoint,
  transformedMotionBounds,
  type MovingRole,
} from "./reference-motion";

const heroBounds = { minX: 60, minY: 80, maxX: 180, maxY: 300 };
const heroAnchor = { x: 120, y: 190 };

function containedTransform(
  kind: "sisyphus" | "icarus",
  role: MovingRole,
) {
  const motion = createReferenceMotion(kind, 240, 360);
  configureReferenceMotion(motion, 240, 360, heroBounds);
  const transform = constrainTransformToViewport(
    transformForRole(motion, role, 60),
    heroAnchor,
    heroBounds,
    240,
    360,
    motion.safeInset,
  );
  return { motion, transform };
}

describe("reference illustration motion", () => {
  it("starts both complete character plates centered and fully visible", () => {
    for (const [kind, role] of [
      ["sisyphus", "sisyphus-character"],
      ["icarus", "icarus-character"],
    ] as const) {
      const { motion, transform } = containedTransform(kind, role);
      const bounds = transformedMotionBounds(heroBounds, heroAnchor, transform);
      const centerX = (bounds.minX + bounds.maxX) * 0.5;
      const centerY = (bounds.minY + bounds.maxY) * 0.5;

      expect(bounds.minX).toBeGreaterThanOrEqual(motion.safeInset - 0.001);
      expect(bounds.minY).toBeGreaterThanOrEqual(motion.safeInset - 0.001);
      expect(bounds.maxX).toBeLessThanOrEqual(240 - motion.safeInset + 0.001);
      expect(bounds.maxY).toBeLessThanOrEqual(360 - motion.safeInset + 0.001);
      expect(centerX).toBeCloseTo(120, 0);
      expect(centerY).toBeCloseTo(180, 0);
    }
  });

  it("advances Sisyphus uphill in world space while the camera stays bounded", () => {
    const motion = createReferenceMotion("sisyphus", 240, 360);
    configureReferenceMotion(motion, 240, 360, heroBounds);
    const initialDistance = motion.distance;
    const speeds: number[] = [];
    let maximumFrameTravel = 0;
    let previousX = motion.screenOffsetX;
    let previousY = motion.screenOffsetY;

    for (let frame = 0; frame < 1800; frame += 1) {
      stepReferenceMotion(motion, 1 / 60);
      speeds.push(motion.speed);
      maximumFrameTravel = Math.max(
        maximumFrameTravel,
        Math.hypot(
          motion.screenOffsetX - previousX,
          motion.screenOffsetY - previousY,
        ),
      );
      previousX = motion.screenOffsetX;
      previousY = motion.screenOffsetY;
      expect(Math.abs(motion.screenOffsetX - motion.centerOffsetX)).toBeLessThan(5);
      expect(Math.abs(motion.screenOffsetY - motion.centerOffsetY)).toBeLessThan(5);
    }

    expect(motion.distance).toBeGreaterThan(initialDistance);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(0.05);
    expect(maximumFrameTravel).toBeLessThan(0.5);
  });

  it("accelerates Icarus downward without sending the plate down the screen", () => {
    const motion = createReferenceMotion("icarus", 240, 360);
    configureReferenceMotion(motion, 240, 360, heroBounds);
    const initialDistance = motion.distance;
    const initialSpeed = motion.speed;

    for (let frame = 0; frame < 600; frame += 1) {
      stepReferenceMotion(motion, 1 / 60);
      expect(Math.abs(motion.screenOffsetX - motion.centerOffsetX)).toBeLessThan(8);
      expect(Math.abs(motion.screenOffsetY - motion.centerOffsetY)).toBeLessThan(8);
    }

    expect(motion.distance).toBeGreaterThan(initialDistance);
    expect(motion.speed).toBeGreaterThan(initialSpeed);
    expect(motion.tumble).toBeGreaterThanOrEqual(-0.13);
    expect(motion.tumble).toBeLessThanOrEqual(0.16);
  });

  it("keeps every moving engraving rigid", () => {
    for (const [kind, roles] of [
      ["sisyphus", ["sisyphus-rock", "sisyphus-character"]],
      ["icarus", ["icarus-character"]],
    ] as const) {
      const motion = createReferenceMotion(kind, 240, 360);
      configureReferenceMotion(motion, 240, 360, heroBounds);
      for (let frame = 0; frame < 360; frame += 1) {
        stepReferenceMotion(motion, 1 / 60);
        for (const role of roles) {
          const transform = transformForRole(motion, role, 60);
          expect(transform.scaleX).toBe(1);
          expect(transform.scaleY).toBe(1);
          expect(transform.shearX).toBe(0);
        }
      }
    }
  });

  it("contains the rotated Icarus plate throughout a long continuous fall", () => {
    const motion = createReferenceMotion("icarus", 240, 360);
    configureReferenceMotion(motion, 240, 360, heroBounds);
    let previous = transformForRole(motion, "icarus-character");
    let maximumFrameTravel = 0;

    for (let frame = 0; frame < 3600; frame += 1) {
      stepReferenceMotion(motion, 1 / 60);
      const raw = transformForRole(motion, "icarus-character");
      maximumFrameTravel = Math.max(
        maximumFrameTravel,
        Math.hypot(raw.offsetX - previous.offsetX, raw.offsetY - previous.offsetY),
      );
      previous = raw;
      const constrained = constrainTransformToViewport(
        raw,
        heroAnchor,
        heroBounds,
        240,
        360,
        motion.safeInset,
      );
      const bounds = transformedMotionBounds(
        heroBounds,
        heroAnchor,
        constrained,
      );
      expect(bounds.minX).toBeGreaterThanOrEqual(motion.safeInset - 0.001);
      expect(bounds.minY).toBeGreaterThanOrEqual(motion.safeInset - 0.001);
      expect(bounds.maxX).toBeLessThanOrEqual(240 - motion.safeInset + 0.001);
      expect(bounds.maxY).toBeLessThanOrEqual(360 - motion.safeInset + 0.001);
    }

    expect(maximumFrameTravel).toBeLessThan(0.5);
    expect(motion.distance).toBeGreaterThan(0);
  });

  it("transforms local print cells around their physical anchor", () => {
    const point = transformMotionPoint(
      12,
      10,
      { x: 10, y: 10 },
      {
        offsetX: 4,
        offsetY: 3,
        rotation: Math.PI / 2,
        scaleX: 1,
        scaleY: 1,
        shearX: 0,
      },
    );

    expect(point.x).toBeCloseTo(14);
    expect(point.y).toBeCloseTo(15);
  });

  it("does not advance when motion is paused", () => {
    const motion = createReferenceMotion("sisyphus", 240, 360);
    const snapshot = { ...motion };
    expect(stepReferenceMotion(motion, 0)).toBe(0);
    expect(motion).toEqual(snapshot);
  });
});
