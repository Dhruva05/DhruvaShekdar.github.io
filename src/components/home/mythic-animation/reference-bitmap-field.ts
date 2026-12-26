import { assetPath } from "../../../lib/paths";

import type { MythicPalette } from "./config";
import { clamp, stepSpring, type SpringNumber } from "./physics";
import { renderMythicSceneBase } from "./renderer";
import {
  BITMAP_ASSETS,
  BITMAP_RIG_MANIFESTS,
  type BitmapAssetId,
  type BitmapRigScene,
  type PixelRect,
} from "./rig-manifest";
import {
  hillY,
  type IcarusState,
  type SisyphusState,
} from "./scenes";

export type BitmapAssetState = {
  status: "idle" | "loading" | "ready" | "error";
  image: HTMLImageElement | null;
};

export type ReferenceBitmapLoadResult = {
  ready: BitmapAssetId[];
  failed: BitmapAssetId[];
};

export type ReferenceBitmapField = {
  kind: BitmapRigScene;
  width: number;
  height: number;
  time: number;
  climbProgress: number;
  climbVelocity: number;
  visibility: number;
  characterLean: SpringNumber;
  breathingScale: SpringNumber;
  leftWingRotation: SpringNumber;
  rightWingRotation: SpringNumber;
  lastIcarusCycle: number;
  resetReveal: number;
};

const assetStates = new Map<BitmapAssetId, BitmapAssetState>();
const assetPromises = new Map<BitmapAssetId, Promise<boolean>>();

for (const asset of Object.values(BITMAP_ASSETS)) {
  assetStates.set(asset.id, { status: "idle", image: null });
}

export function getReferenceBitmapAssetState(id: BitmapAssetId) {
  return assetStates.get(id) ?? { status: "error" as const, image: null };
}

function requestBitmapAsset(id: BitmapAssetId) {
  const existing = assetPromises.get(id);
  if (existing) return existing;

  const state = getReferenceBitmapAssetState(id);
  state.status = "loading";
  const image = document.createElement("img");
  image.decoding = "async";
  image.loading = "eager";
  state.image = image;

  const promise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      state.status = ready ? "ready" : "error";
      if (!ready) state.image = null;
      resolve(ready);
    };
    image.addEventListener(
      "load",
      () => {
        finish(true);
      },
      { once: true },
    );
    image.addEventListener(
      "error",
      () => {
        finish(false);
      },
      { once: true },
    );
    image.src = assetPath(BITMAP_ASSETS[id].path);
    void image.decode().then(
      () => finish(image.naturalWidth > 0),
      () => {
        if (image.complete) finish(image.naturalWidth > 0);
      },
    );
  });
  assetPromises.set(id, promise);
  return promise;
}

export async function loadReferenceBitmapAssets(
  kind?: BitmapRigScene,
): Promise<ReferenceBitmapLoadResult> {
  const ids = kind
    ? [
        ...new Set(
          BITMAP_RIG_MANIFESTS[kind].layers.map((layer) => layer.asset),
        ),
      ]
    : (Object.keys(BITMAP_ASSETS) as BitmapAssetId[]);
  const settled = await Promise.all(
    ids.map(async (id) => ({ id, ready: await requestBitmapAsset(id) })),
  );
  return {
    ready: settled.filter((asset) => asset.ready).map((asset) => asset.id),
    failed: settled.filter((asset) => !asset.ready).map((asset) => asset.id),
  };
}

export function createReferenceBitmapField(
  kind: BitmapRigScene,
  width: number,
  height: number,
): ReferenceBitmapField {
  return {
    kind,
    width,
    height,
    time: 0,
    climbProgress: 0.065,
    climbVelocity: 0,
    visibility: 1,
    characterLean: { value: 0, velocity: 0 },
    breathingScale: { value: 0, velocity: 0 },
    leftWingRotation: { value: 0, velocity: 0 },
    rightWingRotation: { value: 0, velocity: 0 },
    lastIcarusCycle: 0,
    resetReveal: 1,
  };
}

export function resizeReferenceBitmapField(
  field: ReferenceBitmapField,
  width: number,
  height: number,
) {
  field.width = width;
  field.height = height;
}

function ditherVisibility(progress: number) {
  if (progress < 0.055) return clamp(progress / 0.055, 0, 1);
  if (progress > 0.84) return clamp((1 - progress) / 0.16, 0, 1);
  return 1;
}

export function updateReferenceBitmapField(
  field: ReferenceBitmapField,
  state: SisyphusState | IcarusState,
  delta: number,
) {
  if (delta <= 0 || field.kind !== state.kind) return;
  field.time += delta;

  if (state.kind === "sisyphus") {
    const traction = Math.max(0, Math.sin(state.gait - 0.35));
    const targetVelocity = (1 / 18) * (0.72 + traction * 0.48);
    field.climbVelocity +=
      (targetVelocity - field.climbVelocity) * 2.1 * delta;
    field.climbVelocity *= Math.pow(0.991, delta * 60);
    field.climbProgress += Math.max(0, field.climbVelocity) * delta;
    if (field.climbProgress >= 1) field.climbProgress -= 1;
    field.visibility = ditherVisibility(field.climbProgress);
    stepSpring(
      field.characterLean,
      -0.012 - traction * 0.036 + Math.sin(state.gait) * 0.008,
      14,
      0.82,
      delta,
    );
    stepSpring(
      field.breathingScale,
      Math.sin(field.time * 1.18) * 0.0045 - traction * 0.002,
      8,
      0.9,
      delta,
    );
    return;
  }

  if (state.cycle !== field.lastIcarusCycle) {
    field.lastIcarusCycle = state.cycle;
    field.resetReveal = 0;
  } else {
    field.resetReveal = clamp(field.resetReveal + delta / 0.72, 0, 1);
  }
  const cycleProgress = clamp(
    (state.figure.position.y - state.height * 0.35) /
      Math.max(1, state.height * 0.61),
    0,
    1,
  );
  const departureVisibility =
    cycleProgress < 0.9
      ? 1
      : clamp((1 - cycleProgress) / 0.1, 0, 1);
  const revealVisibility =
    field.resetReveal * field.resetReveal * (3 - field.resetReveal * 2);
  field.visibility = Math.min(departureVisibility, revealVisibility);
  stepSpring(
    field.leftWingRotation,
    -0.012 +
      (1 - state.wingFold.value) * 0.07 +
      Math.sin(field.time * 1.05) * 0.012,
    6.4,
    0.9,
    delta,
  );
  stepSpring(
    field.rightWingRotation,
    0.18 +
      (state.trailingWingDrag.value - 0.75) * 0.055 +
      Math.sin(field.time * 0.82 + 1.2) * 0.011,
    5.2,
    0.91,
    delta,
  );
}

function readyImage(id: BitmapAssetId) {
  const state = getReferenceBitmapAssetState(id);
  return state.status === "ready" ? state.image : null;
}

function clipDitherCells(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  visibility: number,
) {
  if (visibility >= 0.998) return;
  context.beginPath();
  const cellSize = Math.max(
    6,
    Math.ceil(Math.min(width, height) / 20),
  );
  const quantizedVisibility =
    Math.floor(clamp(visibility, 0, 1) * 24) / 24;
  for (let y = 0; y < height; y += cellSize) {
    for (let x = 0; x < width; x += cellSize) {
      const raw =
        Math.sin(
          (x / cellSize) * 12.9898 +
            (y / cellSize) * 78.233,
        ) * 43758.5453;
      const threshold = raw - Math.floor(raw);
      if (isDitherThresholdVisible(threshold, quantizedVisibility)) {
        context.rect(x, y, cellSize, cellSize);
      }
    }
  }
  context.clip();
}

export function isDitherThresholdVisible(
  threshold: number,
  visibility: number,
) {
  const quantizedVisibility =
    Math.floor(clamp(visibility, 0, 1) * 24) / 24;
  return threshold < quantizedVisibility;
}

function drawSliceAtPivot(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  source: PixelRect,
  pivotX: number,
  pivotY: number,
  worldX: number,
  worldY: number,
  scale: number,
  rotation: number,
) {
  context.save();
  context.translate(worldX, worldY);
  context.rotate(rotation);
  context.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    -source.width * pivotX * scale,
    -source.height * pivotY * scale,
    source.width * scale,
    source.height * scale,
  );
  context.restore();
}

function resolveSisyphusHillAngle(
  state: SisyphusState,
  rockX: number,
) {
  const sampleDistance = clamp(
    Math.min(state.width, state.height) * 0.04,
    8,
    18,
  );
  const uphillAngle = Math.atan2(
    hillY(state, rockX + sampleDistance) -
      hillY(state, rockX - sampleDistance),
    sampleDistance * 2,
  );
  return uphillAngle;
}

export function resolveSisyphusArtworkRotation(
  state: SisyphusState,
  rockX: number,
  effortLean = 0,
) {
  const assetFootAngle = -0.12;
  return clamp(
    resolveSisyphusHillAngle(state, rockX) -
      assetFootAngle +
      effortLean,
    -0.74,
    -0.22,
  );
}

export function resolveSisyphusArtworkPose(
  field: ReferenceBitmapField,
  state: SisyphusState,
  rockWidth: number,
) {
  const rockScale = clamp(state.width / 750, 0.2, 0.5);
  const characterScale =
    clamp(rockScale * 0.7, 0.16, 0.35) *
    (1 + field.breathingScale.value);
  const pointerOffset =
    (state.rock.position.x - state.width * 0.66) * 0.18;
  const intendedCenterX =
    state.width * (0.69 + field.climbProgress * 0.13) + pointerOffset;
  const rockRadius = (rockWidth * rockScale) / 2;
  const hillAngle = resolveSisyphusHillAngle(state, intendedCenterX);
  const tangentX = Math.cos(hillAngle);
  const tangentY = Math.sin(hillAngle);
  const skyNormalX = Math.sin(hillAngle);
  const skyNormalY = -Math.cos(hillAngle);
  const surfaceX = intendedCenterX - skyNormalX * rockRadius;
  const surfaceY = hillY(state, surfaceX);
  const rockX = surfaceX + skyNormalX * rockRadius;
  const rockY = surfaceY + skyNormalY * rockRadius;
  const handX = rockX - tangentX * rockRadius * 0.92;
  const handY =
    rockY - tangentY * rockRadius * 0.92 + state.shoulder.value * 0.08;
  const traveledDistance =
    (state.width * 0.13 * field.climbProgress) /
    Math.max(0.42, tangentX);

  return {
    rockScale,
    characterScale,
    rockRadius,
    rockX,
    rockY,
    handX,
    handY,
    hillAngle,
    characterRotation: resolveSisyphusArtworkRotation(
      state,
      intendedCenterX,
      field.characterLean.value,
    ),
    rockRotation: traveledDistance / Math.max(rockRadius, 1),
  };
}

function renderSisyphusArtwork(
  context: CanvasRenderingContext2D,
  field: ReferenceBitmapField,
  state: SisyphusState,
  image: HTMLImageElement,
) {
  const manifest = BITMAP_RIG_MANIFESTS.sisyphus;
  const character = manifest.layers.find(
    (layer) => layer.role === "sisyphus-character",
  );
  const rock = manifest.layers.find((layer) => layer.role === "sisyphus-rock");
  if (!character || !rock) return;

  const pose = resolveSisyphusArtworkPose(field, state, rock.source.width);

  context.save();
  clipDitherCells(
    context,
    state.width,
    state.height,
    field.visibility,
  );
  drawSliceAtPivot(
    context,
    image,
    rock.source,
    rock.pivot.x,
    rock.pivot.y,
    pose.rockX,
    pose.rockY,
    pose.rockScale,
    pose.rockRotation,
  );
  drawSliceAtPivot(
    context,
    image,
    character.source,
    character.pivot.x,
    character.pivot.y,
    pose.handX,
    pose.handY,
    pose.characterScale,
    pose.characterRotation,
  );
  context.restore();
}

function renderIcarusArtwork(
  context: CanvasRenderingContext2D,
  field: ReferenceBitmapField,
  state: IcarusState,
  bodyImage: HTMLImageElement,
  wingsImage: HTMLImageElement,
  palette: MythicPalette,
) {
  const pose = resolveIcarusArtworkPose(state);
  if (!pose) return;
  const {
    leftWing,
    rightWing,
    body,
    scale,
    rootX,
    rootY,
    bodyRotation,
  } = pose;

  context.save();
  clipDitherCells(
    context,
    state.width,
    state.height,
    field.visibility,
  );
  drawSliceAtPivot(
    context,
    wingsImage,
    leftWing.source,
    leftWing.pivot.x,
    leftWing.pivot.y,
    rootX,
    rootY,
    scale,
    bodyRotation + field.leftWingRotation.value,
  );
  drawSliceAtPivot(
    context,
    wingsImage,
    rightWing.source,
    rightWing.pivot.x,
    rightWing.pivot.y,
    rootX,
    rootY,
    scale,
    bodyRotation + field.rightWingRotation.value,
  );
  drawSliceAtPivot(
    context,
    bodyImage,
    body.source,
    body.pivot.x,
    body.pivot.y,
    rootX,
    rootY,
    scale,
    bodyRotation,
  );
  context.save();
  context.translate(rootX, rootY);
  context.rotate(bodyRotation);
  const shoulderX =
    (0.71 - body.pivot.x) * body.source.width * scale;
  const shoulderY =
    (0.19 - body.pivot.y) * body.source.height * scale;
  const elbowX =
    (0.86 - body.pivot.x) * body.source.width * scale;
  const elbowY =
    (0.28 - body.pivot.y) * body.source.height * scale;
  const handX =
    (0.995 - body.pivot.x) * body.source.width * scale;
  const handY =
    (0.4 - body.pivot.y) * body.source.height * scale;
  context.beginPath();
  context.moveTo(shoulderX, shoulderY);
  context.quadraticCurveTo(elbowX, elbowY, handX, handY);
  context.strokeStyle = palette.accent;
  context.lineWidth = 0.72;
  context.lineCap = "square";
  context.globalAlpha =
    0.32 + Math.sin(field.time * 0.37 + 0.8) * 0.045;
  context.stroke();
  context.fillStyle = palette.accent;
  context.fillRect(handX - 0.55, handY - 0.55, 1.1, 1.1);
  context.restore();
  context.restore();
}

export function resolveIcarusArtworkPose(state: IcarusState) {
  const manifest = BITMAP_RIG_MANIFESTS.icarus;
  const leftWing = manifest.layers.find(
    (layer) => layer.role === "icarus-left-wing",
  );
  const rightWing = manifest.layers.find(
    (layer) => layer.role === "icarus-right-wing",
  );
  const body = manifest.layers.find((layer) => layer.role === "icarus-body");
  if (!leftWing || !rightWing || !body) return null;

  const naturalLeftExtent = Math.max(
    leftWing.source.width * leftWing.pivot.x,
    rightWing.source.width * rightWing.pivot.x,
    body.source.width * body.pivot.x,
  );
  const naturalRightExtent = Math.max(
    leftWing.source.width * (1 - leftWing.pivot.x),
    rightWing.source.width * (1 - rightWing.pivot.x),
    body.source.width * (1 - body.pivot.x),
  );
  const naturalUpExtent = Math.max(
    leftWing.source.height * leftWing.pivot.y,
    rightWing.source.height * rightWing.pivot.y,
    body.source.height * body.pivot.y,
  );
  const naturalDownExtent = Math.max(
    leftWing.source.height * (1 - leftWing.pivot.y),
    rightWing.source.height * (1 - rightWing.pivot.y),
    body.source.height * (1 - body.pivot.y),
  );
  const rotationInset = Math.max(
    7,
    Math.min(state.width, state.height) * 0.055,
  );
  const controlInset = state.height < 240 ? 28 : 18;
  const verticalTravelReserve = clamp(state.height * 0.18, 24, 72);
  const targetScale = clamp(
    Math.min(state.width / 520, state.height / 730) * 0.96,
    0.12,
    0.4,
  );
  const widthFit =
    (state.width - rotationInset * 2) /
    (naturalLeftExtent + naturalRightExtent);
  const heightFit =
    (state.height -
      rotationInset * 2 -
      controlInset -
      verticalTravelReserve) /
    (naturalUpExtent + naturalDownExtent);
  const scale = clamp(Math.min(targetScale, widthFit, heightFit), 0.12, 0.4);
  const leftExtent = naturalLeftExtent * scale;
  const rightExtent = naturalRightExtent * scale;
  const upExtent = naturalUpExtent * scale;
  const downExtent = naturalDownExtent * scale;
  const cycleProgress = clamp(
    (state.figure.position.y - state.height * 0.35) /
      Math.max(1, state.height * 0.61),
    0,
    1,
  );
  const easedProgress =
    cycleProgress * cycleProgress * (3 - cycleProgress * 2);
  const rootX = clamp(
    state.figure.position.x,
    leftExtent + rotationInset,
    state.width - rightExtent - rotationInset,
  );
  const rootY =
    upExtent +
    rotationInset +
    Math.max(
      0,
      state.height -
        upExtent -
        downExtent -
        rotationInset * 2 -
        controlInset,
    ) *
      easedProgress;
  const bodyRotation = state.torsoRotation.value;

  return {
    leftWing,
    rightWing,
    body,
    scale,
    rootX,
    rootY,
    bodyRotation,
    verticalTravel:
      state.height -
      upExtent -
      downExtent -
      rotationInset * 2 -
      controlInset,
  };
}

export function renderReferenceBitmapField(
  context: CanvasRenderingContext2D,
  field: ReferenceBitmapField,
  state: SisyphusState | IcarusState,
  palette: MythicPalette,
) {
  if (field.kind !== state.kind) return false;

  if (state.kind === "sisyphus") {
    const image = readyImage("sisyphus-atlas");
    if (!image) return false;
    renderMythicSceneBase(context, state, palette, {
      includeSisyphusDust: false,
    });
    renderSisyphusArtwork(context, field, state, image);
    return true;
  }

  const body = readyImage("icarus-body");
  const wings = readyImage("icarus-wings-atlas");
  if (!body || !wings) return false;
  renderMythicSceneBase(context, state, palette);
  renderIcarusArtwork(context, field, state, body, wings, palette);
  return true;
}
