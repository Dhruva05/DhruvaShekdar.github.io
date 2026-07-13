import type { PrintScene } from "./print-halftone";

type ReferenceScene = PrintScene;

export type MovingRole =
  | "sisyphus-rock"
  | "sisyphus-character"
  | "icarus-character";

export type MotionBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type RoleAnchor = {
  x: number;
  y: number;
};

export type RoleTransform = {
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  shearX: number;
};

export type ReferenceMotionState = {
  kind: ReferenceScene;
  width: number;
  height: number;
  time: number;
  /** Monotonic world distance. The camera absorbs it; it never drives a wrap. */
  distance: number;
  speed: number;
  acceleration: number;
  gait: number;
  directionX: number;
  directionY: number;
  drift: number;
  driftVelocity: number;
  tumble: number;
  angularVelocity: number;
  centerOffsetX: number;
  centerOffsetY: number;
  screenOffsetX: number;
  screenOffsetY: number;
  screenVelocityX: number;
  screenVelocityY: number;
  safeInset: number;
  heroBounds: MotionBounds;
  configured: boolean;
};

const zeroBounds: MotionBounds = {
  minX: 0,
  minY: 0,
  maxX: 1,
  maxY: 1,
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function stepTrackedAxis(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  delta: number,
) {
  const acceleration = (target - value) * stiffness;
  const nextVelocity =
    (velocity + acceleration * delta) * Math.pow(damping, delta * 60);
  return {
    value: value + nextVelocity * delta,
    velocity: nextVelocity,
  };
}

export function createReferenceMotion(
  kind: ReferenceScene,
  width: number,
  height: number,
): ReferenceMotionState {
  const directionLength = Math.hypot(0.72, -0.69);
  const directionX = kind === "sisyphus" ? 0.72 / directionLength : 0;
  const directionY = kind === "sisyphus" ? -0.69 / directionLength : 1;
  return {
    kind,
    width,
    height,
    time: 0,
    distance: 0,
    speed:
      kind === "sisyphus"
        ? Math.max(1.5, width * 0.008)
        : Math.max(1.2, height * 0.006),
    acceleration: 0,
    gait: 0,
    directionX,
    directionY,
    drift: 0,
    driftVelocity: 0,
    tumble: kind === "icarus" ? -0.055 : 0,
    angularVelocity: 0,
    centerOffsetX: 0,
    centerOffsetY: 0,
    screenOffsetX: 0,
    screenOffsetY: 0,
    screenVelocityX: 0,
    screenVelocityY: 0,
    safeInset: Math.max(4, Math.min(width, height) * 0.04),
    heroBounds: zeroBounds,
    configured: false,
  };
}

export function configureReferenceMotion(
  motion: ReferenceMotionState,
  width: number,
  height: number,
  heroBounds: MotionBounds = zeroBounds,
) {
  const previousCenterX = motion.centerOffsetX;
  const previousCenterY = motion.centerOffsetY;
  const heroCenterX = (heroBounds.minX + heroBounds.maxX) * 0.5;
  const heroCenterY = (heroBounds.minY + heroBounds.maxY) * 0.5;
  const centerOffsetX = width * 0.5 - heroCenterX;
  const centerOffsetY = height * 0.5 - heroCenterY;

  motion.width = width;
  motion.height = height;
  motion.heroBounds = { ...heroBounds };
  motion.safeInset = Math.max(4, Math.min(width, height) * 0.04);
  motion.centerOffsetX = centerOffsetX;
  motion.centerOffsetY = centerOffsetY;

  if (!motion.configured) {
    motion.screenOffsetX = centerOffsetX;
    motion.screenOffsetY = centerOffsetY;
    motion.screenVelocityX = 0;
    motion.screenVelocityY = 0;
    motion.configured = true;
    return;
  }

  // Preserve the current camera lag when a responsive resize moves the center.
  motion.screenOffsetX += centerOffsetX - previousCenterX;
  motion.screenOffsetY += centerOffsetY - previousCenterY;
}

/**
 * Advances monotonic world motion while a damped camera keeps the flattened
 * engraving composed near the viewport center. Returning zero preserves the
 * old call signature without introducing any wrap or teleport event.
 */
export function stepReferenceMotion(
  motion: ReferenceMotionState,
  delta: number,
) {
  if (delta <= 0) return 0;
  motion.time += delta;

  let targetX = motion.centerOffsetX;
  let targetY = motion.centerOffsetY;

  if (motion.kind === "sisyphus") {
    const stride = Math.sin(motion.gait);
    const traction = Math.max(0, Math.sin(motion.gait - 0.35));
    const baseSpeed = Math.max(1.4, motion.width * 0.007);
    const targetSpeed = baseSpeed * (0.74 + traction * 0.46);
    motion.acceleration = (targetSpeed - motion.speed) * 1.7;
    motion.speed += motion.acceleration * delta;
    motion.speed *= Math.pow(0.998, delta * 60);
    motion.distance += Math.max(0, motion.speed) * delta;
    motion.gait += delta * (0.72 + traction * 0.2);

    const normalX = -motion.directionY;
    const normalY = motion.directionX;
    const effortTravel = (traction - 0.36) * Math.min(3.2, motion.width * 0.018);
    const bodyWeight = stride * Math.min(0.8, motion.width * 0.004);
    targetX += motion.directionX * effortTravel + normalX * bodyWeight;
    targetY += motion.directionY * effortTravel + normalY * bodyWeight;
  } else {
    const gravity = Math.max(2.2, motion.height * 0.018);
    const drag = 0.028 * motion.speed * Math.abs(motion.speed);
    motion.acceleration = gravity - drag;
    motion.speed = Math.max(0, motion.speed + motion.acceleration * delta);
    motion.distance += motion.speed * delta;

    const driftTarget =
      Math.sin(motion.time * 0.28) * motion.width * 0.018 +
      Math.sin(motion.time * 0.13 + 1.7) * motion.width * 0.008;
    motion.driftVelocity += (driftTarget - motion.drift) * 1.6 * delta;
    motion.driftVelocity *= Math.pow(0.94, delta * 60);
    motion.drift += motion.driftVelocity * delta;

    const terminalRatio = clamp(
      motion.speed / Math.max(1, motion.height * 0.045),
      0,
      1,
    );
    const tumbleTarget =
      0.035 + Math.sin(motion.time * 0.34) * 0.065 + terminalRatio * 0.035;
    motion.angularVelocity += (tumbleTarget - motion.tumble) * 1.25 * delta;
    motion.angularVelocity *= Math.pow(0.945, delta * 60);
    motion.tumble = clamp(
      motion.tumble + motion.angularVelocity * delta,
      -0.13,
      0.16,
    );

    targetX += motion.drift;
    targetY +=
      terminalRatio * Math.min(3.2, motion.height * 0.018) +
      Math.sin(motion.time * 0.46) * Math.min(1.1, motion.height * 0.006);
  }

  const horizontal = stepTrackedAxis(
    motion.screenOffsetX,
    motion.screenVelocityX,
    targetX,
    motion.kind === "sisyphus" ? 8 : 5,
    0.88,
    delta,
  );
  const vertical = stepTrackedAxis(
    motion.screenOffsetY,
    motion.screenVelocityY,
    targetY,
    motion.kind === "sisyphus" ? 8 : 5,
    0.88,
    delta,
  );
  motion.screenOffsetX = horizontal.value;
  motion.screenVelocityX = horizontal.velocity;
  motion.screenOffsetY = vertical.value;
  motion.screenVelocityY = vertical.velocity;
  return 0;
}

export function transformForRole(
  motion: ReferenceMotionState,
  role: MovingRole,
  rockRadius = 1,
): RoleTransform {
  if (role === "sisyphus-rock") {
    return {
      offsetX: motion.screenOffsetX,
      offsetY: motion.screenOffsetY,
      rotation: motion.distance / Math.max(rockRadius, 1),
      scaleX: 1,
      scaleY: 1,
      shearX: 0,
    };
  }

  if (role === "sisyphus-character") {
    const stride = Math.sin(motion.gait);
    const effort = Math.max(0, Math.sin(motion.gait - 0.35));
    return {
      offsetX: motion.screenOffsetX,
      offsetY: motion.screenOffsetY,
      rotation: -0.007 - effort * 0.003 + stride * 0.002,
      scaleX: 1,
      scaleY: 1,
      shearX: 0,
    };
  }

  return {
    offsetX: motion.screenOffsetX,
    offsetY: motion.screenOffsetY,
    rotation: motion.tumble,
    scaleX: 1,
    scaleY: 1,
    shearX: 0,
  };
}

export function transformMotionPoint(
  pointX: number,
  pointY: number,
  anchor: RoleAnchor,
  transform: RoleTransform,
) {
  const localX = (pointX - anchor.x) * transform.scaleX;
  const localY = (pointY - anchor.y) * transform.scaleY;
  const shearedX = localX + localY * transform.shearX;
  const cosine = Math.cos(transform.rotation);
  const sine = Math.sin(transform.rotation);
  return {
    x:
      anchor.x +
      transform.offsetX +
      shearedX * cosine -
      localY * sine,
    y:
      anchor.y +
      transform.offsetY +
      shearedX * sine +
      localY * cosine,
  };
}

export function transformedMotionBounds(
  bounds: MotionBounds,
  anchor: RoleAnchor,
  transform: RoleTransform,
): MotionBounds {
  const corners = [
    transformMotionPoint(bounds.minX, bounds.minY, anchor, transform),
    transformMotionPoint(bounds.maxX, bounds.minY, anchor, transform),
    transformMotionPoint(bounds.minX, bounds.maxY, anchor, transform),
    transformMotionPoint(bounds.maxX, bounds.maxY, anchor, transform),
  ];
  return {
    minX: Math.min(...corners.map((point) => point.x)),
    minY: Math.min(...corners.map((point) => point.y)),
    maxX: Math.max(...corners.map((point) => point.x)),
    maxY: Math.max(...corners.map((point) => point.y)),
  };
}

export function constrainTransformToViewport(
  transform: RoleTransform,
  anchor: RoleAnchor,
  bounds: MotionBounds,
  width: number,
  height: number,
  requestedInset: number,
): RoleTransform {
  const inset = clamp(
    requestedInset,
    0,
    Math.max(0, Math.min(width, height) * 0.25),
  );
  const transformed = transformedMotionBounds(bounds, anchor, transform);
  const availableWidth = Math.max(1, width - inset * 2);
  const availableHeight = Math.max(1, height - inset * 2);
  const transformedWidth = transformed.maxX - transformed.minX;
  const transformedHeight = transformed.maxY - transformed.minY;
  let shiftX = 0;
  let shiftY = 0;

  if (transformedWidth > availableWidth) {
    shiftX = width * 0.5 - (transformed.minX + transformed.maxX) * 0.5;
  } else if (transformed.minX < inset) {
    shiftX = inset - transformed.minX;
  } else if (transformed.maxX > width - inset) {
    shiftX = width - inset - transformed.maxX;
  }

  if (transformedHeight > availableHeight) {
    shiftY = height * 0.5 - (transformed.minY + transformed.maxY) * 0.5;
  } else if (transformed.minY < inset) {
    shiftY = inset - transformed.minY;
  } else if (transformed.maxY > height - inset) {
    shiftY = height - inset - transformed.maxY;
  }

  return {
    ...transform,
    offsetX: transform.offsetX + shiftX,
    offsetY: transform.offsetY + shiftY,
  };
}
