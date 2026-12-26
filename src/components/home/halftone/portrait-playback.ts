const FRAME_INTERVAL_MS = 1000 / 30;
const FRAME_TIMESTAMP_EPSILON_MS = 0.5;
const MAX_FRAME_DELTA_MS = 250;

type PlaybackGates = {
  failed: boolean;
  documentVisible: boolean;
  inViewport: boolean;
  reducedMotion: boolean;
  paused: boolean;
  ready: boolean;
};

/** Keep independent gates: foregrounding cannot override an offscreen panel. */
export function portraitPlaybackState(gates: PlaybackGates): string {
  if (gates.failed) return "error";
  if (!gates.documentVisible) return "hidden";
  if (!gates.inViewport) return "offscreen";
  if (gates.reducedMotion) return "reduced";
  if (gates.paused) return "paused";
  return gates.ready ? "running" : "loading";
}

/** Carry fractional deadlines without ever advancing beyond the actual RAF. */
export function portraitFrameDeadline(timestamp: number, previous: number): number {
  if (!Number.isFinite(previous)) return timestamp;
  const elapsed = timestamp - previous;
  if (elapsed + FRAME_TIMESTAMP_EPSILON_MS < FRAME_INTERVAL_MS) return previous;
  const deadline = previous + Math.floor(
    (elapsed + FRAME_TIMESTAMP_EPSILON_MS) / FRAME_INTERVAL_MS,
  ) * FRAME_INTERVAL_MS;
  // A slightly fast/rounded 30Hz clock can drift ahead by the whole epsilon.
  // Rounding that early frame into the future makes adjacent callbacks toggle
  // across the threshold, producing 66ms gaps despite sub-millisecond paints.
  return Math.min(timestamp, deadline);
}

export function portraitFrameDelta(timestamp: number, previous: number | null): number {
  return previous === null ? 0 : Math.max(0, Math.min(MAX_FRAME_DELTA_MS, timestamp - previous));
}
