import { describe, expect, it } from "vitest";

import {
  applyForce,
  applyPointerRepulsion,
  body,
  integrate,
  stepSpring,
} from "./physics";

describe("mythic animation physics", () => {
  it("moves bodies through acceleration and velocity", () => {
    const target = body();
    applyForce(target, { x: 12, y: -4 });
    integrate(target, 1 / 60, 1);

    expect(target.velocity.x).toBeGreaterThan(0);
    expect(target.velocity.y).toBeLessThan(0);
    expect(target.position.x).toBeGreaterThan(0);
    expect(target.acceleration).toEqual({ x: 0, y: 0 });
  });

  it("settles spring values without directly tweening position", () => {
    const spring = { value: 0, velocity: 0 };
    for (let frame = 0; frame < 240; frame += 1) {
      stepSpring(spring, 1, 18, 0.86, 1 / 60);
    }

    expect(spring.value).toBeCloseTo(1, 2);
    expect(Math.abs(spring.velocity)).toBeLessThan(0.01);
  });

  it("turns pointer proximity into a repulsive force", () => {
    const target = body(5, 0);
    applyPointerRepulsion(
      target,
      {
        active: true,
        position: { x: 0, y: 0 },
        velocity: { x: 0, y: 0 },
      },
      20,
      10,
    );

    expect(target.acceleration.x).toBeGreaterThan(0);
    expect(target.acceleration.y).toBe(0);
  });
});

