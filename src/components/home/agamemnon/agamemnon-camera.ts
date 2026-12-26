export type ViewerPoint = { x: number; y: number; z: number };
export type ViewerBounds = { min: ViewerPoint; max: ViewerPoint };

export type ViewerReferenceCamera = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fovDegrees: number;
};
export type ViewerOpening = { azimuth: number; polar: number; fov: number };
export type ViewerFraming = "reference" | "figure" | "detail";
export type ViewerCameraPose = ViewerOpening & { target: ViewerPoint; distance: number };
export type ViewerCameraView = { fullWidth: number; fullHeight: number; offsetX: number; offsetY: number; width: number; height: number };

/** The fitted source camera is an absolute pose, never a bounds-fit hint. */
export function referenceViewerPose(reference: ViewerReferenceCamera): ViewerCameraPose {
  const [x, y, z] = reference.position.map((value, axis) => value - reference.target[axis]);
  const distance = Math.hypot(x, y, z);
  if (!(distance > 0) || !Number.isFinite(distance)) throw new RangeError("Reference camera needs a finite, nonzero viewing direction");
  return {
    target: { x: reference.target[0], y: reference.target[1], z: reference.target[2] },
    distance, azimuth: Math.atan2(x, z), polar: Math.acos(Math.max(-1, Math.min(1, y / distance))), fov: reference.fovDegrees,
  };
}

/** Reset selects the reference crop; figure/detail inspection explicitly fits bounds. */
export function viewerCameraPose(
  bounds: ViewerBounds,
  opening: ViewerOpening,
  reference: ViewerReferenceCamera | null,
  framing: ViewerFraming,
  aspect: number,
): ViewerCameraPose {
  const source = reference ? referenceViewerPose(reference) : opening;
  if (framing === "reference" && reference) return referenceViewerPose(reference);
  return {
    ...source,
    target: viewerBoundsCenter(bounds),
    distance: framing === "detail"
      ? fitDetailViewerDistance(bounds, source.fov, aspect, source.polar)
      : fitViewerDistance(bounds, source.fov, aspect, source.azimuth, source.polar),
  };
}

/** Extend the source 2:3 frustum to the canvas, retaining the exact contained frame. */
export function referenceViewerView(
  frame: { x: number; y: number; width: number; height: number },
  canvasWidth: number,
  canvasHeight: number,
): ViewerCameraView {
  if (![frame.x, frame.y, frame.width, frame.height, canvasWidth, canvasHeight].every(Number.isFinite) ||
    Math.min(frame.width, frame.height, canvasWidth, canvasHeight) <= 0) throw new RangeError("Reference frame must have positive finite dimensions");
  return { fullWidth: frame.width, fullHeight: frame.height, offsetX: -frame.x, offsetY: -frame.y, width: canvasWidth, height: canvasHeight };
}

/** Compose a render-target crop with an existing camera view, in canvas pixels. */
export function composeViewerView(
  view: ViewerCameraView | null,
  canvasWidth: number,
  canvasHeight: number,
  rect: { x: number; y: number; width: number; height: number },
): ViewerCameraView {
  const source = view ?? { fullWidth: canvasWidth, fullHeight: canvasHeight, offsetX: 0, offsetY: 0, width: canvasWidth, height: canvasHeight };
  return {
    fullWidth: source.fullWidth, fullHeight: source.fullHeight,
    offsetX: source.offsetX + rect.x * source.width / canvasWidth,
    offsetY: source.offsetY + rect.y * source.height / canvasHeight,
    width: rect.width * source.width / canvasWidth,
    height: rect.height * source.height / canvasHeight,
  };
}

export function viewerBoundsCenter(bounds: ViewerBounds): ViewerPoint {
  return {
    x: (bounds.min.x + bounds.max.x) / 2,
    y: (bounds.min.y + bounds.max.y) / 2,
    z: (bounds.min.z + bounds.max.z) / 2,
  };
}

/** Fit all eight corners, including perspective depth and off-center props. */
export function fitViewerDistance(
  bounds: ViewerBounds,
  verticalFovDegrees: number,
  aspect: number,
  azimuth: number,
  polar: number,
  padding = 1.12,
): number {
  const values = [bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z, verticalFovDegrees, aspect, azimuth, polar, padding];
  if (!values.every(Number.isFinite) || aspect <= 0 || verticalFovDegrees <= 0 || verticalFovDegrees >= 180 || padding < 1 ||
    bounds.max.x < bounds.min.x || bounds.max.y < bounds.min.y || bounds.max.z < bounds.min.z) {
    throw new RangeError("Camera fit requires finite ordered bounds and a positive viewport");
  }
  const center = viewerBoundsCenter(bounds);
  const vertical = Math.tan(verticalFovDegrees * Math.PI / 360);
  const horizontal = vertical * aspect;
  const sin = Math.sin(azimuth);
  const cos = Math.cos(azimuth);
  const sinPolar = Math.sin(polar);
  const cosPolar = Math.cos(polar);
  let distance = 0.1;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const dx = x - center.x;
        const dy = y - center.y;
        const dz = z - center.z;
        const screenX = dx * cos - dz * sin;
        const screenY = -dx * cosPolar * sin + dy * sinPolar - dz * cosPolar * cos;
        const depth = dx * sinPolar * sin + dy * cosPolar + dz * sinPolar * cos;
        distance = Math.max(distance, depth + padding * Math.max(Math.abs(screenX) / horizontal, Math.abs(screenY) / vertical));
      }
    }
  }
  return distance;
}

export function boundViewerZoom(distance: number, fitDistance: number): number {
  return Math.max(fitDistance * 0.5, Math.min(fitDistance * 1.8, distance));
}

/** A detail stays inside its inspection frame throughout a horizontal orbit. */
export function fitDetailViewerDistance(
  bounds: ViewerBounds,
  verticalFovDegrees: number,
  aspect: number,
  polar: number,
): number {
  let distance = 0;
  for (let phase = 0; phase < 48; phase += 1) {
    distance = Math.max(distance, fitViewerDistance(bounds, verticalFovDegrees, aspect, phase * Math.PI / 24, polar, 1.35));
  }
  return distance;
}
