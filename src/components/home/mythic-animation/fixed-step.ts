export type FixedStepPlan = {
  steps: number;
  remainderSeconds: number;
  droppedSeconds: number;
};

/**
 * Converts wall-clock time into a bounded number of equal simulation steps.
 * Whole steps beyond the catch-up budget are discarded so a delayed frame
 * cannot trigger a spiral of death; the fractional remainder is preserved.
 */
export function planFixedSteps(
  accumulatorSeconds: number,
  elapsedSeconds: number,
  stepSeconds: number,
  maxSteps: number,
): FixedStepPlan {
  if (!Number.isFinite(stepSeconds) || stepSeconds <= 0) {
    throw new RangeError("stepSeconds must be a positive finite number");
  }

  const budget = Number.isFinite(maxSteps)
    ? Math.max(1, Math.floor(maxSteps))
    : 1;
  const accumulator = Number.isFinite(accumulatorSeconds)
    ? Math.max(0, accumulatorSeconds)
    : 0;
  const elapsed = Number.isFinite(elapsedSeconds)
    ? Math.max(0, elapsedSeconds)
    : 0;
  const total = accumulator + elapsed;
  const availableSteps = Math.floor(
    (total + stepSeconds * 1e-9) / stepSeconds,
  );
  const steps = Math.min(availableSteps, budget);
  const afterPlannedSteps = Math.max(0, total - steps * stepSeconds);

  if (availableSteps <= budget) {
    return {
      steps,
      remainderSeconds: afterPlannedSteps,
      droppedSeconds: 0,
    };
  }

  const droppedSteps = availableSteps - steps;
  const droppedSeconds = droppedSteps * stepSeconds;
  const remainderSeconds = Math.max(0, afterPlannedSteps - droppedSeconds);
  return {
    steps,
    remainderSeconds,
    droppedSeconds,
  };
}
