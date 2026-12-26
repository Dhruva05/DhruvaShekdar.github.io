import { clamp, seededNoise } from "./mythic-easing";
import {
  MYTHIC_LAYERS,
  STAGE,
  type MythicLayerId,
  type MythicSceneId,
} from "./mythic-rig";

/**
 * Pure scene motion.
 *
 * Every scene is a function of elapsed time, so a frame can be reproduced
 * exactly from its timestamp. That keeps the simulation testable and means a
 * dropped frame cannot accumulate drift.
 */

export type LayerPlacement = {
  id: MythicLayerId;
  /** Position of the layer's pivot, in stage coordinates. */
  x: number;
  y: number;
  scale: number;
  /** Radians, clockwise, about the pivot. */
  rotation: number;
  /** Lower draws first. */
  depth: number;
  /**
   * 0..1. Used only for the dissolve at a loop boundary; layers are opaque
   * during the body of a scene.
   */
  opacity?: number;
  /**
   * Lay a white silhouette down first, so this layer reads clearly when it
   * overlaps another. Needed wherever two ink drawings cross, because both
   * screen to the same mid grey.
   */
  knockout?: boolean;
};

/** A stroke of ink drawn directly into the scene, used for the hillside. */
export type GroundStroke = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  /** 0..1; the hillside is a lighter grey than the figures. */
  tone: number;
};

export type SceneFrame = {
  layers: LayerPlacement[];
  ground: GroundStroke[];
};

/** Seconds for one full loop of each scene. */
export const SCENE_DURATION: Record<MythicSceneId, number> = {
  sisyphus: 11,
  // Long enough that the soaring act reads as flight in its own right rather
  // than as a wind-up for the fall.
  icarus: 13,
};

// --- Sisyphus ------------------------------------------------------------

/** Slope of the hillside, as a rise over the run the climb covers. */
const HILL_RISE = 1.3;
const HILL_ANGLE = Math.atan(HILL_RISE);

/** Body angle while he is braced against the rock: leaning into the slope. */
const PUSH_ROTATION = -HILL_ANGLE;

/** Fraction of the loop spent climbing, before the rock breaks away. */
const CLIMB_FRACTION = 0.74;

const FIGURE_SCALE = 0.783;

/**
 * Where the figure's feet sit inside its own sprite, in 0..1. Its pivot is
 * between the raised hands, so this is what ties the drawing to the ground.
 */
const FIGURE_FOOT = { x: 0.36, y: 0.99 };

// A close view keeps the supplied engraving legible through the dot screen.
// Shorten the climb as the figure grows so the whole push remains within the
// desktop crop rather than letting the rock leave the panel near the crest.
const HILL_START_X = 0.469;
const HILL_END_X = 0.57525;
const HILL_BASE_Y = 0.76;

/** Uphill direction along the slope. */
const ALONG = { x: Math.cos(-HILL_ANGLE), y: Math.sin(-HILL_ANGLE) };
/**
 * Away from the hill surface. This is `ALONG` turned a quarter turn, so the two
 * are orthonormal — without that, projecting onto them mixes the axes and
 * positions computed in the slope frame land in the wrong place.
 */
const NORMAL = { x: ALONG.y, y: -ALONG.x };

/**
 * Point on the hillside at a given progress, where 0 is the bottom left and 1
 * is the crest.
 */
function hillPoint(progress: number) {
  const startX = STAGE.width * HILL_START_X;
  const run = STAGE.width * (HILL_END_X - HILL_START_X);
  return {
    x: startX + run * progress,
    y: STAGE.height * HILL_BASE_Y - run * HILL_RISE * progress,
  };
}

function sisyphusFrame(time: number): SceneFrame {
  const loop = (time % SCENE_DURATION.sisyphus) / SCENE_DURATION.sisyphus;

  const figureLayer = MYTHIC_LAYERS["sisyphus-figure"];
  const rockLayer = MYTHIC_LAYERS["sisyphus-rock"];
  const width = figureLayer.source.width * FIGURE_SCALE;
  const height = figureLayer.source.height * FIGURE_SCALE;

  let climbProgress: number;
  let rockProgress: number;
  let slipping: boolean;

  if (loop < CLIMB_FRACTION) {
    const climb = loop / CLIMB_FRACTION;
    // Ease out near the crest: the last stretch is always the slowest.
    climbProgress = climb * (2 - climb) * 0.94;
    rockProgress = climbProgress;
    slipping = false;
  } else {
    // The rock breaks away and accelerates back down under gravity, while the
    // figure is left standing near the crest.
    const fall = (loop - CLIMB_FRACTION) / (1 - CLIMB_FRACTION);
    climbProgress = 0.94;
    rockProgress = 0.94 * (1 - fall * fall);
    slipping = true;
  }

  // Effort eases away over the last fifth of the climb. Stopping the sinusoid
  // at release left the figure and rock a little short of their crest pose,
  // then snapped both to it on the next frame.
  const effort = clamp(
    (CLIMB_FRACTION - loop) / (CLIMB_FRACTION * 0.2),
    0,
    1,
  );
  const strain =
    Math.sin(loop * Math.PI * 2 * 9) *
    0.004 *
    effort * effort * (3 - 2 * effort);
  const feet = hillPoint(Math.max(0, climbProgress - strain));

  // Leaning into the slope while pushing; straightening up once the rock is gone.
  const release = slipping
    ? clamp((loop - CLIMB_FRACTION) / (1 - CLIMB_FRACTION) * 2.2, 0, 1)
    : 0;
  const abandoned = release * release * (3 - 2 * release);
  const figureRotation = PUSH_ROTATION * (1 - abandoned * 0.8);

  const footLocalX = (FIGURE_FOOT.x - figureLayer.pivot.x) * width;
  const footLocalY = (FIGURE_FOOT.y - figureLayer.pivot.y) * height;

  /** Hand position for a body at `rotation` standing with its feet at `at`. */
  const handsAt = (at: { x: number; y: number }, rotation: number) => {
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return {
      x: at.x - (footLocalX * cos - footLocalY * sin),
      y: at.y - (footLocalX * sin + footLocalY * cos),
    };
  };

  // The pivot is at the hands, so walk back from the feet to find it.
  const hands = handsAt(feet, figureRotation);

  // How far the hands stand off the hill, measured along its normal. The rock is
  // sized from this reach so the two always meet: a rock this figure could
  // actually brace against.
  //
  // Measured from the pushing pose rather than the current one, and so constant
  // for the whole loop. The rock's size is a property of the rock; deriving it
  // from the live body angle made it visibly shrink as he straightened up, which
  // read as the boulder deflating rather than rolling away. There is no
  // perspective in this flat ink treatment for a size change to stand in for.
  const pushHands = handsAt(feet, PUSH_ROTATION);
  const reach =
    (pushHands.x - feet.x) * NORMAL.x + (pushHands.y - feet.y) * NORMAL.y;
  const rockRadius = Math.max(40, reach * 0.55);
  // With the rock resting on the slope and the hands `reach` above it, this is
  // the along-slope separation at which the hands touch its surface. The extra
  // margin pushes the rock a little further uphill: the artwork draws the
  // figure with its arms raised, so exact contact would bury its torso behind
  // the rock. At this dot pitch the remaining gap reads as contact.
  const separation =
    Math.sqrt(Math.max(0, rockRadius * rockRadius - (reach - rockRadius) ** 2)) +
    rockRadius * 0.3;

  const rockScale = (rockRadius * 2) / rockLayer.source.width;

  // Keep the same contact geometry during the rollback. The hill point tracks
  // the figure's feet, not the rock's contact point; switching directly to it
  // at release teleported the boulder downhill by an entire body length.
  // A virtual pushing pose at the rock's progress carries that fixed offset
  // along the slope while the real figure remains at the crest.
  const rockHands = slipping
    ? handsAt(hillPoint(rockProgress), PUSH_ROTATION)
    : hands;
  const rockX =
    rockHands.x + ALONG.x * separation - NORMAL.x * (reach - rockRadius);
  const rockY =
    rockHands.y + ALONG.y * separation - NORMAL.y * (reach - rockRadius);

  // Rolling without slipping: turned angle is arc length over radius, so
  // travelling back down the hill unwinds it.
  const run = STAGE.width * (HILL_END_X - HILL_START_X);
  const travelled = (rockProgress * run) / Math.cos(HILL_ANGLE);
  const rockRotation = travelled / rockRadius;

  // The enlarged rock reaches farther uphill than the figure's final foot
  // position. Keep the ground fixed, but derive its end from the crest contact
  // point so the boulder always has a surface beneath it.
  const crestHands = handsAt(hillPoint(0.94), PUSH_ROTATION);
  const crestContact = {
    x: crestHands.x + ALONG.x * separation - NORMAL.x * reach,
    y: crestHands.y + ALONG.y * separation - NORMAL.y * reach,
  };

  return {
    layers: [
      {
        id: "sisyphus-rock",
        x: rockX,
        y: rockY,
        scale: rockScale,
        rotation: rockRotation,
        depth: 1,
      },
      {
        id: "sisyphus-figure",
        x: hands.x,
        y: hands.y,
        scale: FIGURE_SCALE,
        rotation: figureRotation,
        depth: 2,
        knockout: true,
      },
    ],
    ground: [
      {
        x1: hillPoint(0).x - 30,
        y1: hillPoint(0).y + 30 * HILL_RISE,
        x2: crestContact.x + ALONG.x * 24,
        y2: crestContact.y + ALONG.y * 24,
        width: 6,
        tone: 0.55,
      },
    ],
  };
}

// --- Icarus --------------------------------------------------------------

/**
 * One scene in two acts: Icarus holds altitude under his own power, the wax
 * gives out, and he falls. The wingbeat used to be a separate scene, which meant
 * the same two sprites appeared twice in the cycle and the beat had no cause.
 *
 * The seam between the acts is the only place this could go visibly wrong, so
 * the fall is defined as an offset from `soarPose(1)` rather than from fresh
 * constants. Every quantity is therefore continuous across it by construction.
 */

/** Fraction of the loop he spends aloft before the wings give out. */
const SOAR_FRACTION = 0.46;
/** Wingbeats over the soar. */
const SOAR_BEATS = 4;
const ICARUS_SCALE = 0.86;
/** Where the shoulders ride while he still has lift, in stage fractions. */
const SOAR_X = 0.515;
const SOAR_Y = 0.36;

type SoarPose = {
  x: number;
  y: number;
  rotation: number;
  /** Wing deflection either side of the body's own angle. */
  spread: number;
  /** 1 while the beat still carries him, 0 once the wax has gone. */
  holding: number;
};

/**
 * The soaring act, as a function of its own 0..1 progress.
 *
 * Factored out because the fall needs the exact pose this ends on. Reading it
 * from the same function is what makes the two acts join without a jump.
 */
function soarPose(progress: number): SoarPose {
  const s = clamp(progress, 0, 1);

  // A downstroke is quick and a recovery is slow, so the beat is asymmetric.
  const stroke = Math.sin(s * Math.PI * 2 * SOAR_BEATS);
  const shaped = Math.sign(stroke) * Math.abs(stroke) ** 0.7;

  // The wax softens over the back half of the act: the beat keeps its rhythm
  // but loses its bite, which is what motivates the fall instead of the fall
  // simply starting.
  const holding = 1 - clamp((s - 0.6) / 0.4, 0, 1);
  const breath = seededNoise(s * 3, 7) * 0.012 * holding;

  return {
    x: STAGE.width * SOAR_X + Math.sin(s * Math.PI * 2) * STAGE.width * 0.02,
    // Rises on the downstroke while he has lift, then settles as it goes.
    y:
      STAGE.height * SOAR_Y -
      shaped * STAGE.height * 0.028 * holding +
      (1 - holding) ** 2 * STAGE.height * 0.05,
    // Level while flying, tipping forward as the lift drains away.
    rotation: shaped * 0.05 * holding + (1 - holding) * 0.12,
    spread: shaped * 0.52 * (0.34 + 0.66 * holding) + breath,
    holding,
  };
}

function icarusFrame(time: number): SceneFrame {
  const duration = SCENE_DURATION.icarus;
  const loop = (time % duration) / duration;

  let x: number;
  let y: number;
  let rotation: number;
  let spread: number;

  if (loop < SOAR_FRACTION) {
    const pose = soarPose(loop / SOAR_FRACTION);
    ({ x, y, rotation, spread } = pose);
  } else {
    // Continue from wherever the soar ended, so the seam is invisible.
    const exit = soarPose(1);
    const fall = (loop - SOAR_FRACTION) / (1 - SOAR_FRACTION);
    // Gravity: distance grows with the square of time, so he accelerates out of
    // the bottom of the frame instead of drifting down it.
    const drop = fall * fall;

    x = exit.x + Math.sin(fall * Math.PI * 1.5) * STAGE.width * 0.028;
    y = exit.y + drop * STAGE.height * 0.94;
    // Tumbling: slow at first, then faster as the fall steepens.
    rotation = exit.rotation + fall * 0.95 + drop * 1.35;

    // The wings stop driving and start streaming. Because the pair is mirrored,
    // trailing cannot be a signed offset — that would sweep one wing back and
    // the other forward. It is a wider splay: the beat retires and both wings
    // are dragged out past anything the beat itself reached.
    const slack = clamp(fall * 1.4, 0, 1);
    const beating = 1 - slack;
    spread =
      exit.spread * beating +
      Math.sin(fall * Math.PI * 2 * 3.5) * 0.16 * beating +
      slack * 0.95;
  }

  return {
    layers: [
      {
        id: "icarus-left-wing",
        x,
        y,
        scale: ICARUS_SCALE,
        rotation: rotation - spread,
        depth: 1,
      },
      {
        id: "icarus-right-wing",
        x,
        y,
        scale: ICARUS_SCALE,
        rotation: rotation + spread,
        depth: 2,
      },
      {
        id: "icarus-body",
        x,
        y,
        scale: ICARUS_SCALE,
        rotation,
        depth: 3,
        knockout: true,
      },
    ],
    ground: [],
  };
}

const SCENES: Record<MythicSceneId, (time: number) => SceneFrame> = {
  sisyphus: sisyphusFrame,
  icarus: icarusFrame,
};

/**
 * Seconds of dissolve at each end of a loop.
 *
 * A loop necessarily ends somewhere other than where it starts — Sisyphus is
 * left near the crest, Icarus has fallen out of frame — so the wrap is a cut.
 * Held at full ink that cut reads as a dropped frame. Dissolving through paper
 * instead reads as one print replacing another, which is the register the rest
 * of the panel is already in.
 *
 * Asymmetric on purpose. Entering has to establish a pose, so it wants room;
 * leaving only has to clear the paper. A symmetric fade long enough to read on
 * the way in also swallowed the last third of the boulder's roll back down the
 * hill, which is the whole point of the scene.
 */
const DISSOLVE_IN = 0.42;
const DISSOLVE_OUT = 0.22;

/** 0 at a loop boundary, 1 through the body of the loop. */
function loopFade(seconds: number, duration: number): number {
  const phase = seconds % duration;
  return Math.min(
    clamp(phase / DISSOLVE_IN, 0, 1),
    clamp((duration - phase) / DISSOLVE_OUT, 0, 1),
  );
}

/**
 * Resolves a scene to layer placements at `time` seconds into its loop.
 *
 * Deterministic: the same time always yields the same frame.
 */
export function sceneFrame(scene: MythicSceneId, time: number): SceneFrame {
  const seconds = Number.isFinite(time) && time > 0 ? time : 0;
  const frame = SCENES[scene](seconds);
  const fade = loopFade(seconds, SCENE_DURATION[scene]);
  if (fade >= 1) return frame;

  return {
    layers: frame.layers.map((layer) => ({
      ...layer,
      opacity: (layer.opacity ?? 1) * fade,
    })),
    ground: frame.ground.map((stroke) => ({
      ...stroke,
      tone: stroke.tone * fade,
    })),
  };
}
