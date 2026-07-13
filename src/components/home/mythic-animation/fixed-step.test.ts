import { describe, expect, it } from "vitest";

import { planFixedSteps } from "./fixed-step";

const STEP = 1 / 60;

function countSteps(frameSeconds: number, frames: number) {
  let remainder = 0;
  let steps = 0;

  for (let frame = 0; frame < frames; frame += 1) {
    const plan = planFixedSteps(remainder, frameSeconds, STEP, 4);
    remainder = plan.remainderSeconds;
    steps += plan.steps;
  }

  return { remainder, steps };
}

describe("fixed simulation step planning", () => {
  it("advances the same number of steps at different render rates", () => {
    expect(countSteps(1 / 120, 120).steps).toBe(60);
    expect(countSteps(1 / 144, 144).steps).toBe(60);
    expect(countSteps(1 / 75, 75).steps).toBe(60);
    expect(countSteps(1 / 60, 60).steps).toBe(60);
    expect(countSteps(1 / 30, 30).steps).toBe(60);
  });

  it("preserves fractional frame time between renders", () => {
    const first = planFixedSteps(0, STEP * 0.75, STEP, 4);
    const second = planFixedSteps(
      first.remainderSeconds,
      STEP * 0.25,
      STEP,
      4,
    );

    expect(first.steps).toBe(0);
    expect(second.steps).toBe(1);
    expect(second.remainderSeconds).toBeCloseTo(0, 12);
  });

  it("caps catch-up work and drops only overdue whole steps", () => {
    const plan = planFixedSteps(STEP * 0.5, 1, STEP, 4);

    expect(plan.steps).toBe(4);
    expect(plan.remainderSeconds).toBeLessThan(STEP);
    expect(plan.remainderSeconds).toBeCloseTo(STEP * 0.5, 12);
    expect(plan.droppedSeconds).toBeGreaterThan(0.9);
  });

  it("ignores invalid elapsed time and rejects an invalid step", () => {
    expect(planFixedSteps(0, Number.NaN, STEP, 4)).toEqual({
      steps: 0,
      remainderSeconds: 0,
      droppedSeconds: 0,
    });
    expect(() => planFixedSteps(0, 1, 0, 4)).toThrow(RangeError);
  });
});
