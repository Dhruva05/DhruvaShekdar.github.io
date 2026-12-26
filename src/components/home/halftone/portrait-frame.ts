/**
 * Pure framing and motion maths for the portrait scenes.
 *
 * The portraits are finished 2:3 illustrations, not layer sheets: nothing in the
 * image can be articulated, so every visible change comes from where the image
 * is placed and how it is screened. This module owns all of that arithmetic and
 * touches no canvas, image, or DOM API, which is what lets the framing be proven
 * by computing bounds across a whole loop instead of by screenshot.
 *
 * Two invariants hold everything else up:
 *
 * - Every offset this module returns is bounded by the gutters that
 *   {@link computePortraitFit} reserved. A caller that adds
 *   {@link portraitDrift}, {@link fieldWave}, and {@link pointerContribution}
 *   together still lands inside the panel's safe area, for every time in the
 *   loop. `portraitFrameBounds` states that box, and the tests sample the loop
 *   to prove it.
 * - Motion is periodic in {@link PORTRAIT_LOOP_SECONDS} by construction. Every
 *   term is a sine or cosine of an integer multiple of the loop phase, so the
 *   value and slope at the seam match the start exactly and a dropped frame
 *   cannot accumulate drift.
 *
 * Displacement stays smooth and low-frequency relative to the figure. Anything
 * sharper deforms the drawing — a wing detaches, a boulder bends — which is the
 * anatomy wobble the integration plan forbids. `portrait-field.ts` owns sampling
 * and painting; it consumes this module and does not change it.
 */

/** Seconds for one full loop. Long enough to read as drift rather than motion. */
export const PORTRAIT_LOOP_SECONDS = 14;

/** Seconds for the one-time reveal on load or scene change. */
export const PORTRAIT_REVEAL_SECONDS = 0.9;

/**
 * Fraction of the safe area held back on each axis as room to move.
 *
 * 6% per side of the limiting axis. The artwork is contain-fitted into the
 * remaining 88%, so the slack is deliberate framing rather than whatever the
 * aspect mismatch happened to leave over.
 */
export const MOTION_GUTTER = 0.06;

/**
 * CSS pixels reserved at the bottom of the panel for the caption and control
 * rail. The rail's own geometry lives in `globals.css`; this is the clearance
 * the artwork keeps away from it, and callers may override it.
 */
export const RAIL_CLEARANCE = 72;

/** Peak extra scale at the top of the depth push, as a fraction. */
export const DEPTH_SCALE = 0.045;

/** Drift amplitude as a fraction of the available gutter on each axis. */
const DRIFT_X_FRACTION = 0.52;
const DRIFT_Y_FRACTION = 0.4;

/** Amplitude of the printed field's wave, in CSS pixels. */
export const FIELD_WAVE_AMPLITUDE = 1.6;

/**
 * Wavelength of that wave, in CSS pixels. Roughly a third of the panel width, so
 * the field breathes as a whole instead of rippling within a face.
 */
const FIELD_WAVE_LENGTH = 168;

/** Ceiling on the pointer's local displacement, in CSS pixels. */
export const MAX_POINTER_DISPLACEMENT = 2.4;

/** Extra dot coverage directly under the pointer, as a fraction. */
export const MAX_POINTER_SWELL = 0.5;

/**
 * Per-frame approach rate for the pointer amount, matching `FOCUS_EASE` in
 * `halftone-canvas.tsx`. Reused rather than re-tuned so the swell feels like the
 * rest of the page.
 */
export const FOCUS_EASE = 0.16;

/** Below this the eased amount is treated as rest, so it settles exactly. */
const FOCUS_EPSILON = 0.001;

export type PortraitFitInput = {
  /** CSS pixel width of the panel. */
  panelWidth: number;
  /** CSS pixel height of the panel. */
  panelHeight: number;
  /** Natural pixel width of the source illustration. */
  sourceWidth: number;
  /** Natural pixel height of the source illustration. */
  sourceHeight: number;
  /** CSS pixels reserved for the bottom rail. Defaults to {@link RAIL_CLEARANCE}. */
  railClearance?: number;
  /** Gutter fraction per side. Defaults to {@link MOTION_GUTTER}. */
  gutter?: number;
};

export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PortraitFit = {
  /** The artwork box at rest, in panel CSS pixels. */
  rest: Box;
  /**
   * The region the artwork may never leave: the panel less the rail clearance.
   * Every bound in this module is stated against it.
   */
  safe: Box;
  /** Contain-fit scale from source pixels to CSS pixels. */
  scale: number;
  /** Horizontal slack between the rest box and the safe area, per side. */
  gutterX: number;
  /** Vertical slack between the rest box and the safe area, per side. */
  gutterY: number;
};

const EMPTY_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

const EMPTY_FIT: PortraitFit = {
  rest: EMPTY_BOX,
  safe: EMPTY_BOX,
  scale: 0,
  gutterX: 0,
  gutterY: 0,
};

const clamp01 = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
};

const usable = (value: number): boolean => Number.isFinite(value) && value > 0;

/**
 * Places the complete source inside the panel with `contain` semantics.
 *
 * The layered stage cover-fits a virtual box, which is why a desktop window only
 * ever showed the middle ~84% of its width. A portrait cannot be treated that
 * way: cover-cropping a 2:3 illustration into a 35vw column removes helmet
 * crests, wing tips, and feet. So the fit is `contain`, into the safe area shrunk
 * by the gutter, and then centred in the full safe area — which makes the leftover
 * slack on the limiting axis exactly the gutter, and more on the other.
 *
 * Returns a zeroed fit for any non-positive or non-finite dimension, so a caller
 * measuring a panel before layout gets an empty frame rather than `NaN`
 * geometry propagating into the paint path.
 */
export function computePortraitFit(input: PortraitFitInput): PortraitFit {
  const { panelWidth, panelHeight, sourceWidth, sourceHeight } = input;

  if (
    !usable(panelWidth) ||
    !usable(panelHeight) ||
    !usable(sourceWidth) ||
    !usable(sourceHeight)
  ) {
    return EMPTY_FIT;
  }

  const rail = Math.max(0, input.railClearance ?? RAIL_CLEARANCE);
  // A panel shorter than its own rail would otherwise produce a negative safe
  // height. Give the artwork what is left rather than inverting the box.
  const safeHeight = rail < panelHeight ? panelHeight - rail : panelHeight;
  const safe: Box = { x: 0, y: 0, width: panelWidth, height: safeHeight };

  // 0.45 per side would leave a 10% strip for the artwork; past that the gutter
  // is no longer a gutter, so it is capped rather than allowed to invert.
  const gutter = Math.min(0.45, clamp01(input.gutter ?? MOTION_GUTTER));
  const inner = 1 - gutter * 2;
  const scale = Math.min(
    (safe.width * inner) / sourceWidth,
    (safe.height * inner) / sourceHeight,
  );

  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const rest: Box = {
    x: (safe.width - width) / 2,
    y: (safe.height - height) / 2,
    width,
    height,
  };

  return {
    rest,
    safe,
    scale,
    gutterX: (safe.width - width) / 2,
    gutterY: (safe.height - height) / 2,
  };
}

/**
 * The widest box the artwork can occupy once every offset in this module is
 * applied at once.
 *
 * This is the containment claim, expressed as data: it is what the tests compare
 * against the safe area, and what a caller can assert in a debug build.
 */
export function portraitFrameBounds(fit: PortraitFit): Box {
  if (fit.scale <= 0) return EMPTY_BOX;

  const growthX = fit.rest.width * DEPTH_SCALE;
  const growthY = fit.rest.height * DEPTH_SCALE;
  const driftX = driftLimit(fit.gutterX, growthX);
  const driftY = driftLimit(fit.gutterY, growthY);
  const local = FIELD_WAVE_AMPLITUDE + MAX_POINTER_DISPLACEMENT;

  const halfGrowthX = growthX / 2;
  const halfGrowthY = growthY / 2;

  return {
    x: fit.rest.x - halfGrowthX - driftX - local,
    y: fit.rest.y - halfGrowthY - driftY - local,
    width: fit.rest.width + growthX + (driftX + local) * 2,
    height: fit.rest.height + growthY + (driftY + local) * 2,
  };
}

/**
 * How far the composition may travel on one axis.
 *
 * The depth push spends gutter of its own — half its growth on each side — and
 * the wave and pointer spend a fixed number of pixels. Drift gets what remains,
 * never less than zero.
 */
function driftLimit(gutter: number, growth: number): number {
  const local = FIELD_WAVE_AMPLITUDE + MAX_POINTER_DISPLACEMENT;
  const remaining = gutter - growth / 2 - local;
  return remaining > 0 ? remaining : 0;
}

export type PortraitDrift = {
  /** Offset from the rest position, in CSS pixels. */
  x: number;
  y: number;
  /** Scale about the centre of the rest box. 1 is at rest. */
  scale: number;
};

/**
 * Loop phase in radians for an elapsed time in seconds.
 *
 * Negative and non-finite inputs collapse to the start of the loop; a caller
 * that hands over a clock difference before its first frame should get the first
 * frame, not a mirrored one.
 */
function loopPhase(elapsedSeconds: number): number {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  const loop =
    (elapsedSeconds % PORTRAIT_LOOP_SECONDS) / PORTRAIT_LOOP_SECONDS;
  return loop * Math.PI * 2;
}

/**
 * Slow depth and parallax movement of the whole composition.
 *
 * Both axes and the scale are built from integer harmonics of the loop phase, so
 * the loop closes on itself: at `PORTRAIT_LOOP_SECONDS` the value and its
 * derivative equal those at zero, which is what makes the seam invisible without
 * a crossfade. The horizontal term runs at the fundamental and the vertical at
 * twice it, so the composition traces a slow figure rather than sliding back and
 * forth along one line.
 */
export function portraitDrift(
  fit: PortraitFit,
  elapsedSeconds: number,
): PortraitDrift {
  if (fit.scale <= 0) return { x: 0, y: 0, scale: 1 };

  const phase = loopPhase(elapsedSeconds);
  const growth = DEPTH_SCALE;
  // (1 - cos) rather than sin: the push starts and ends at rest with zero
  // velocity, so the scene does not appear to lurch at the seam.
  const depth = (1 - Math.cos(phase)) / 2;
  const scale = 1 + growth * depth;

  const limitX = driftLimit(fit.gutterX, fit.rest.width * growth);
  const limitY = driftLimit(fit.gutterY, fit.rest.height * growth);

  return {
    x: limitX * DRIFT_X_FRACTION * Math.sin(phase),
    y: limitY * DRIFT_Y_FRACTION * Math.sin(phase * 2),
    scale,
  };
}

/**
 * Blend between rounded and diamond-like marks. 0 is round, 1 is a diamond.
 *
 * One full traversal and return per loop, eased at both ends so the marks are
 * never caught mid-transition at the seam. Round is the resting shape, so a
 * still frame reads as a printed screen rather than as a halted animation.
 */
export function dotShapeBlend(elapsedSeconds: number): number {
  const phase = loopPhase(elapsedSeconds);
  const raw = (1 - Math.cos(phase)) / 2;
  // Smoothstep on top of the cosine: the shape change is the most noticeable
  // thing in the loop, and a linear approach to each extreme draws the eye.
  return raw * raw * (3 - 2 * raw);
}

/**
 * The printed field's wave, sampled at one dot's rest position.
 *
 * A single low-frequency term across a diagonal, so neighbouring dots move
 * together and the figure keeps its shape. Bounded by
 * {@link FIELD_WAVE_AMPLITUDE} on each axis, which
 * {@link computePortraitFit} has already reserved.
 */
export function fieldWave(
  cellX: number,
  cellY: number,
  elapsedSeconds: number,
): { x: number; y: number } {
  if (!Number.isFinite(cellX) || !Number.isFinite(cellY)) {
    return { x: 0, y: 0 };
  }

  const phase = loopPhase(elapsedSeconds);
  const along = ((cellX + cellY) / FIELD_WAVE_LENGTH) * Math.PI * 2;

  return {
    x: FIELD_WAVE_AMPLITUDE * Math.sin(along + phase),
    y: FIELD_WAVE_AMPLITUDE * Math.sin(along * 0.5 + phase * 2) * 0.5,
  };
}

export type PointerField = {
  /** Pointer position in the same CSS pixel space as the cells. */
  x: number;
  y: number;
  /** Falloff radius in CSS pixels. */
  radius: number;
  /** 0..1 eased strength, from {@link easePointerAmount}. */
  amount: number;
};

export type PointerResponse = {
  /** Displacement of this cell, in CSS pixels. */
  x: number;
  y: number;
  /** Extra coverage for this cell, 0..{@link MAX_POINTER_SWELL}. */
  swell: number;
};

const NO_POINTER: PointerResponse = { x: 0, y: 0, swell: 0 };

/**
 * Eases the pointer amount toward a target, one frame at a time.
 *
 * The same rate in both directions, so the swell arrives and settles at the same
 * speed. It snaps to the target within {@link FOCUS_EPSILON}: an exponential
 * approach never actually arrives, and a residue of a thousandth is enough to
 * keep repainting a cell forever after the pointer has left.
 */
export function easePointerAmount(current: number, target: number): number {
  const from = Number.isFinite(current) ? current : 0;
  const to = clamp01(target);
  const next = from + (to - from) * FOCUS_EASE;
  return Math.abs(to - next) <= FOCUS_EPSILON ? to : clamp01(next);
}

/**
 * The pointer's local contribution at one dot.
 *
 * Displacement pushes outward from the pointer and peaks partway to the rim
 * rather than at the centre, so the field swells like a burnished plate instead
 * of tearing open a hole at the cursor. Magnitude is capped at
 * {@link MAX_POINTER_DISPLACEMENT} regardless of radius or amount, which is what
 * keeps the effect from breaking the figure's silhouette.
 *
 * Cells outside the radius, a zero radius, and a zero amount all return exactly
 * rest, so the caller can skip the rest of the work.
 */
export function pointerContribution(
  cellX: number,
  cellY: number,
  pointer: PointerField | null | undefined,
): PointerResponse {
  if (!pointer) return NO_POINTER;

  const { radius } = pointer;
  const amount = clamp01(pointer.amount);
  if (!usable(radius) || amount <= 0) return NO_POINTER;
  if (!Number.isFinite(cellX) || !Number.isFinite(cellY)) return NO_POINTER;
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) {
    return NO_POINTER;
  }

  const dx = cellX - pointer.x;
  const dy = cellY - pointer.y;
  const distanceSquared = dx * dx + dy * dy;
  if (distanceSquared >= radius * radius) return NO_POINTER;

  // Matches `focusFalloff` in halftone-field.ts: 1 at the centre, 0 at the rim,
  // smooth at both ends so no hard circle appears.
  const falloff = 1 - distanceSquared / (radius * radius);
  const swell = falloff * falloff * MAX_POINTER_SWELL * amount;

  const distance = Math.sqrt(distanceSquared);
  if (distance <= 0) {
    // Exactly under the pointer there is no outward direction, and the ripple's
    // magnitude is zero there anyway.
    return { x: 0, y: 0, swell };
  }

  // sin(pi * t) puts the crest at half the radius and returns to zero at both
  // the cursor and the rim.
  const ripple = Math.sin(Math.PI * (distance / radius));
  const magnitude = MAX_POINTER_DISPLACEMENT * ripple * amount;

  return {
    x: (dx / distance) * magnitude,
    y: (dy / distance) * magnitude,
    swell,
  };
}

/**
 * Reveal progress, 0..1, over {@link PORTRAIT_REVEAL_SECONDS}.
 *
 * Smoothstepped, and it reaches exactly 1 rather than approaching it, so the
 * renderer has a definite point at which the reveal is over and the canvas can
 * be shown.
 */
export function revealProgress(elapsedSeconds: number): number {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return 0;
  if (elapsedSeconds >= PORTRAIT_REVEAL_SECONDS) return 1;
  const t = elapsedSeconds / PORTRAIT_REVEAL_SECONDS;
  return t * t * (3 - 2 * t);
}

export type PortraitFrameState = {
  /** Where to draw the artwork this frame, in panel CSS pixels. */
  box: Box;
  /** 0..1 reveal progress. 1 is the complete field. */
  reveal: number;
  /** 0 round, 1 diamond. */
  dotShape: number;
  /** True when this state is the fixed reduced-motion composition. */
  still: boolean;
};

/**
 * Everything the renderer needs for one frame, in one call.
 *
 * Under `reducedMotion` this returns the neutral, fully revealed state: the rest
 * box, no drift or depth, round marks, and reveal complete. Neutral is
 * time-independent on purpose — unlike the layered scenes, a portrait has no
 * representative pose to hold, so there is no `stillTime` to pick and no way for
 * a reduced-motion visitor to see a different composition than another one does.
 */
export function evaluatePortraitFrame(
  fit: PortraitFit,
  elapsedSeconds: number,
  options?: { reducedMotion?: boolean },
): PortraitFrameState {
  if (fit.scale <= 0) {
    return { box: EMPTY_BOX, reveal: 1, dotShape: 0, still: true };
  }

  if (options?.reducedMotion) {
    return { box: { ...fit.rest }, reveal: 1, dotShape: 0, still: true };
  }

  const drift = portraitDrift(fit, elapsedSeconds);
  const width = fit.rest.width * drift.scale;
  const height = fit.rest.height * drift.scale;

  return {
    box: {
      // Scale about the centre of the rest box, so the depth push does not also
      // read as a slide toward one corner.
      x: fit.rest.x - (width - fit.rest.width) / 2 + drift.x,
      y: fit.rest.y - (height - fit.rest.height) / 2 + drift.y,
      width,
      height,
    },
    reveal: revealProgress(elapsedSeconds),
    dotShape: dotShapeBlend(elapsedSeconds),
    still: false,
  };
}
