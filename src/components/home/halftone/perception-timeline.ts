/**
 * The perception pass: what a machine "sees" in each automata scene, as a pure
 * function of elapsed time.
 *
 * The figure itself holds still. Motion comes from a stylised annotation pass
 * laid over the dots, in six beats:
 *
 * | Beat    | Seconds    | What draws |
 * | ------- | ---------- | ---------- |
 * | scan    | 0.0 – 1.2  | A scanline sweeps down; dots above it print at full ink, dots below at `DIM_INK` |
 * | detect  | 1.2 – 2.0  | Box corners ease in from the panel edges and lock onto the figure |
 * | pose    | 2.0 – 3.5  | Bones draw one at a time, outward from the root |
 * | label   | 3.5 – 4.2  | The mono label types in |
 * | track   | 4.2 – 10.0 | The overlay jitters by at most `JITTER_PX`, with one re-detect flicker |
 * | release | 10.0 – 12.0| The overlay fades, then the dots dim back to `DIM_INK` for the next scan |
 *
 * Everything returned is plain data. Geometry is in normalised 0..1 asset
 * coordinates; the painter (task G3) maps it through the frame's fit box and
 * never re-derives timing. Only `jitter` is in CSS pixels, because a tracking
 * wobble should look the same size on every panel.
 *
 * This is illustration, not inference: there are no scores to show, and the
 * frame carries none.
 */

import type { Point, SceneAnnotation } from "@/content/home";

import { clamp } from "./mythic-easing";

export const PERCEPTION_LOOP_SECONDS = 12;

export type PerceptionBeat = "scan" | "detect" | "pose" | "label" | "track" | "release";

/** Beat start times in seconds. Each beat ends where the next begins. */
export const PERCEPTION_BEATS: readonly { beat: PerceptionBeat; start: number }[] = [
  { beat: "scan", start: 0 },
  { beat: "detect", start: 1.2 },
  { beat: "pose", start: 2.0 },
  { beat: "label", start: 3.5 },
  { beat: "track", start: 4.2 },
  { beat: "release", start: 10.0 },
];

/** Ink multiplier for dots the scanline has not yet reached. */
export const DIM_INK = 0.25;
/** Height of the scanline's soft edge, as a fraction of the asset. */
export const SCAN_SOFTNESS = 0.06;
/** Largest tracking wobble in CSS pixels, on either axis. */
export const JITTER_PX = 1.5;
/** Time of the single re-detect flicker during tracking. */
export const REDETECT_AT = 7.0;

const REDETECT_SECONDS = 0.24;
const REDETECT_ALPHA = 0.2;
/** Jitter fades in and out at the edges of `track` so it never jumps. */
const JITTER_RAMP = 0.4;
/** Overlay fade inside `release`; the remainder dims the dots. */
const OVERLAY_FADE_END = 11.2;

export type PerceptionBone = {
  from: Point;
  to: Point;
  /** 0..1 of the bone drawn, from `from` toward `to`. */
  progress: number;
};

export type PerceptionFrame = {
  /** Loop-local time in seconds. */
  time: number;
  beat: PerceptionBeat;
  /** True for the reduced-motion pose, which never changes. */
  still: boolean;
  scan: {
    /** Scanline position. Runs slightly past 0..1 so the soft edge clears both ends. */
    y: number;
    /** Ink for dots the scan has passed. */
    aboveInk: number;
    /** Ink for dots it has not reached. */
    belowInk: number;
    /** Opacity of the scanline stroke itself. */
    lineAlpha: number;
  };
  /** Opacity of the box, skeleton, and label together. */
  overlayAlpha: number;
  /** Normalised box, easing from the full frame to the annotation's box. */
  box: { x: number; y: number; width: number; height: number };
  bones: PerceptionBone[];
  /** Keypoints whose incoming bone has finished, plus the root once posing starts. */
  keypoints: { name: string; point: Point }[];
  /** The typed prefix of the label. */
  label: string;
  /** Tracking wobble in CSS pixels, applied to the whole overlay. */
  jitter: { x: number; y: number };
};

const smoothstep = (value: number): number => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

const easeOutCubic = (value: number): number => 1 - (1 - clamp(value, 0, 1)) ** 3;

const span = (time: number, start: number, end: number): number =>
  clamp((time - start) / (end - start), 0, 1);

const beatStart = (beat: PerceptionBeat): number =>
  PERCEPTION_BEATS.find((entry) => entry.beat === beat)!.start;

const beatAt = (time: number): PerceptionBeat => {
  let current: PerceptionBeat = "scan";
  for (const entry of PERCEPTION_BEATS) if (time >= entry.start) current = entry.beat;
  return current;
};

/** Wraps any elapsed time into the loop. Invalid input starts the loop. */
export function perceptionLoopTime(elapsedSeconds: number): number {
  if (!Number.isFinite(elapsedSeconds)) return 0;
  const wrapped = elapsedSeconds % PERCEPTION_LOOP_SECONDS;
  return wrapped < 0 ? wrapped + PERCEPTION_LOOP_SECONDS : wrapped;
}

/**
 * Ink multiplier for a dot at vertical position `v` (0..1 in the asset).
 * The painter scales each dot's radius or alpha by this.
 */
export function scanInk(scan: PerceptionFrame["scan"], v: number): number {
  const reached = smoothstep((scan.y - v) / SCAN_SOFTNESS);
  return scan.belowInk + (scan.aboveInk - scan.belowInk) * reached;
}

const FULL_FRAME = { x: 0, y: 0, width: 1, height: 1 };

const lerpBox = (
  a: PerceptionFrame["box"],
  b: PerceptionFrame["box"],
  t: number,
): PerceptionFrame["box"] => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  width: a.width + (b.width - a.width) * t,
  height: a.height + (b.height - a.height) * t,
});

/** Smoothed wobble from two incommensurate sines; bounded by `JITTER_PX`. */
const wobble = (time: number, phase: number): number =>
  JITTER_PX * (0.6 * Math.sin(time * 2.3 + phase) + 0.4 * Math.sin(time * 5.9 + phase * 1.7));

const skeleton = (annotation: SceneAnnotation, progress: (index: number) => number) => {
  const { keypoints, bones } = annotation;
  const drawn: PerceptionBone[] = bones.map(([from, to], index) => ({
    from: keypoints[from],
    to: keypoints[to],
    progress: progress(index),
  }));
  const visible: { name: string; point: Point }[] = [];
  if (bones.length > 0 && drawn[0].progress > 0) {
    visible.push({ name: bones[0][0], point: keypoints[bones[0][0]] });
  }
  bones.forEach(([, to], index) => {
    if (drawn[index].progress >= 1) visible.push({ name: to, point: keypoints[to] });
  });
  return { bones: drawn, keypoints: visible };
};

/**
 * The fully annotated pose, held still. Used under reduced motion, and for a
 * scene summoned while the visitor has paused, so a still panel still says what
 * the scene is about. Pausing a running scene freezes its current frame
 * instead: changing the picture when pause is pressed would be motion nobody
 * asked for, and resume would have to jump back.
 */
export function stillPerception(annotation: SceneAnnotation): PerceptionFrame {
  return {
    time: beatStart("track"),
    beat: "track",
    still: true,
    scan: { y: 1 + SCAN_SOFTNESS, aboveInk: 1, belowInk: DIM_INK, lineAlpha: 0 },
    overlayAlpha: 1,
    box: { ...annotation.box },
    ...skeleton(annotation, () => 1),
    label: annotation.label,
    jitter: { x: 0, y: 0 },
  };
}

export function evaluatePerception(
  annotation: SceneAnnotation,
  elapsedSeconds: number,
  options: { reducedMotion?: boolean } = {},
): PerceptionFrame {
  if (options.reducedMotion) return stillPerception(annotation);

  const time = perceptionLoopTime(elapsedSeconds);
  const beat = beatAt(time);
  const detect = beatStart("detect");
  const pose = beatStart("pose");
  const label = beatStart("label");
  const track = beatStart("track");
  const release = beatStart("release");

  // Scan: the line crosses the whole asset, then the release dims it back.
  const scanProgress = span(time, 0, detect);
  const scan = {
    y: -SCAN_SOFTNESS + (1 + 2 * SCAN_SOFTNESS) * scanProgress,
    aboveInk: 1 - (1 - DIM_INK) * smoothstep(span(time, OVERLAY_FADE_END, PERCEPTION_LOOP_SECONDS)),
    belowInk: DIM_INK,
    lineAlpha: time < detect ? Math.sin(Math.PI * scanProgress) : 0,
  };

  // Overlay: rises with detection, dips once at re-detect, fades on release.
  const rise = smoothstep(span(time, detect, pose));
  const fade = 1 - smoothstep(span(time, release, OVERLAY_FADE_END));
  const flicker = time >= REDETECT_AT && time < REDETECT_AT + REDETECT_SECONDS
    ? 1 - (1 - REDETECT_ALPHA) * Math.sin((Math.PI * (time - REDETECT_AT)) / REDETECT_SECONDS)
    : 1;
  const overlayAlpha = rise * fade * flicker;

  const box = lerpBox(FULL_FRAME, annotation.box, easeOutCubic(span(time, detect, pose)));

  const boneSeconds = annotation.bones.length > 0 ? (label - pose) / annotation.bones.length : 0;
  const { bones, keypoints } = skeleton(annotation, (index) =>
    easeOutCubic(span(time, pose + index * boneSeconds, pose + (index + 1) * boneSeconds)),
  );

  const typed = Math.floor(span(time, label, track) * annotation.label.length + 1e-9);

  const envelope =
    smoothstep(span(time, track, track + JITTER_RAMP)) *
    (1 - smoothstep(span(time, release - JITTER_RAMP, release)));

  return {
    time,
    beat,
    still: false,
    scan,
    overlayAlpha,
    box,
    bones,
    keypoints,
    label: annotation.label.slice(0, typed),
    jitter: envelope > 0
      ? { x: wobble(time, 0) * envelope, y: wobble(time, 2.1) * envelope }
      : { x: 0, y: 0 },
  };
}
