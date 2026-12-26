import type { MythicScene } from "./config";

export type BitmapRigScene = Exclude<MythicScene, "northstar">;

export type BitmapAssetId =
  | "sisyphus-atlas"
  | "icarus-body"
  | "icarus-wings-atlas";

export type AnatomyRole =
  | "head"
  | "torso"
  | "pelvis"
  | "left-upper-arm"
  | "left-forearm"
  | "left-hand"
  | "right-upper-arm"
  | "right-forearm"
  | "right-hand"
  | "left-thigh"
  | "left-calf"
  | "left-foot"
  | "right-thigh"
  | "right-calf"
  | "right-foot"
  | "left-wing"
  | "right-wing";

export type BitmapLayerRole =
  | "sisyphus-character"
  | "sisyphus-rock"
  | "icarus-body"
  | "icarus-left-wing"
  | "icarus-right-wing";

export type PixelRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type NormalizedPoint = {
  x: number;
  y: number;
};

export type BitmapAssetManifest = {
  id: BitmapAssetId;
  path: `/images/${string}.webp`;
  width: number;
  height: number;
};

export type BitmapLayerManifest = {
  role: BitmapLayerRole;
  asset: BitmapAssetId;
  source: PixelRect;
  pivot: NormalizedPoint;
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
  renderOrder: number;
};

export type RigJointManifest = {
  role: AnatomyRole;
  parent: AnatomyRole | null;
  position: NormalizedPoint;
};

export type BitmapRigManifest = {
  kind: BitmapRigScene;
  anatomy: readonly AnatomyRole[];
  commonRoot: NormalizedPoint;
  safeInset: number;
  layers: readonly BitmapLayerManifest[];
  joints: readonly RigJointManifest[];
};

export const HUMAN_ANATOMY_ROLES = [
  "head",
  "torso",
  "pelvis",
  "left-upper-arm",
  "left-forearm",
  "left-hand",
  "right-upper-arm",
  "right-forearm",
  "right-hand",
  "left-thigh",
  "left-calf",
  "left-foot",
  "right-thigh",
  "right-calf",
  "right-foot",
] as const satisfies readonly AnatomyRole[];

export const ICARUS_ANATOMY_ROLES = [
  ...HUMAN_ANATOMY_ROLES,
  "left-wing",
  "right-wing",
] as const satisfies readonly AnatomyRole[];

export const BITMAP_ASSETS = {
  "sisyphus-atlas": {
    id: "sisyphus-atlas",
    path: "/images/mythic/sisyphus-atlas.webp",
    width: 768,
    height: 768,
  },
  "icarus-body": {
    id: "icarus-body",
    path: "/images/mythic/icarus-body.webp",
    width: 512,
    height: 768,
  },
  "icarus-wings-atlas": {
    id: "icarus-wings-atlas",
    path: "/images/mythic/icarus-wings-atlas.webp",
    width: 512,
    height: 768,
  },
} as const satisfies Record<BitmapAssetId, BitmapAssetManifest>;

export const BITMAP_RIG_MANIFESTS = {
  sisyphus: {
    kind: "sisyphus",
    anatomy: HUMAN_ANATOMY_ROLES,
    commonRoot: { x: 0.53, y: 0.42 },
    safeInset: 0.035,
    layers: [
      {
        role: "sisyphus-character",
        asset: "sisyphus-atlas",
        source: { x: 20, y: 252, width: 400, height: 393 },
        pivot: { x: 0.965, y: 0.15 },
        bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        renderOrder: 2,
      },
      {
        role: "sisyphus-rock",
        asset: "sisyphus-atlas",
        source: { x: 457, y: 137, width: 291, height: 297 },
        pivot: { x: 0.5, y: 0.5 },
        bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        renderOrder: 1,
      },
    ],
    joints: [
      { role: "head", parent: "torso", position: { x: 0.66, y: 0.11 } },
      { role: "torso", parent: "pelvis", position: { x: 0.48, y: 0.32 } },
      { role: "pelvis", parent: null, position: { x: 0.36, y: 0.52 } },
      {
        role: "left-upper-arm",
        parent: "torso",
        position: { x: 0.62, y: 0.23 },
      },
      {
        role: "left-forearm",
        parent: "left-upper-arm",
        position: { x: 0.78, y: 0.24 },
      },
      {
        role: "left-hand",
        parent: "left-forearm",
        position: { x: 0.92, y: 0.2 },
      },
      {
        role: "right-upper-arm",
        parent: "torso",
        position: { x: 0.58, y: 0.28 },
      },
      {
        role: "right-forearm",
        parent: "right-upper-arm",
        position: { x: 0.76, y: 0.29 },
      },
      {
        role: "right-hand",
        parent: "right-forearm",
        position: { x: 0.97, y: 0.15 },
      },
      {
        role: "left-thigh",
        parent: "pelvis",
        position: { x: 0.49, y: 0.61 },
      },
      {
        role: "left-calf",
        parent: "left-thigh",
        position: { x: 0.58, y: 0.75 },
      },
      {
        role: "left-foot",
        parent: "left-calf",
        position: { x: 0.62, y: 0.89 },
      },
      {
        role: "right-thigh",
        parent: "pelvis",
        position: { x: 0.27, y: 0.64 },
      },
      {
        role: "right-calf",
        parent: "right-thigh",
        position: { x: 0.13, y: 0.81 },
      },
      {
        role: "right-foot",
        parent: "right-calf",
        position: { x: 0.04, y: 0.94 },
      },
    ],
  },
  icarus: {
    kind: "icarus",
    anatomy: ICARUS_ANATOMY_ROLES,
    commonRoot: { x: 0.5, y: 0.47 },
    safeInset: 0.03,
    layers: [
      {
        role: "icarus-left-wing",
        asset: "icarus-wings-atlas",
        source: { x: 24, y: 13, width: 232, height: 406 },
        pivot: { x: 0.965, y: 0.855 },
        bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        renderOrder: 1,
      },
      {
        role: "icarus-right-wing",
        asset: "icarus-wings-atlas",
        source: { x: 235, y: 327, width: 257, height: 338 },
        pivot: { x: 0.075, y: 0.085 },
        bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        renderOrder: 2,
      },
      {
        role: "icarus-body",
        asset: "icarus-body",
        source: { x: 41, y: 251, width: 407, height: 448 },
        pivot: { x: 0.53, y: 0.243 },
        bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        renderOrder: 3,
      },
    ],
    joints: [
      { role: "head", parent: "torso", position: { x: 0.63, y: 0.13 } },
      { role: "torso", parent: "pelvis", position: { x: 0.53, y: 0.33 } },
      { role: "pelvis", parent: null, position: { x: 0.44, y: 0.51 } },
      {
        role: "left-upper-arm",
        parent: "torso",
        position: { x: 0.37, y: 0.3 },
      },
      {
        role: "left-forearm",
        parent: "left-upper-arm",
        position: { x: 0.18, y: 0.25 },
      },
      {
        role: "left-hand",
        parent: "left-forearm",
        position: { x: 0.02, y: 0.2 },
      },
      {
        role: "right-upper-arm",
        parent: "torso",
        position: { x: 0.65, y: 0.34 },
      },
      {
        role: "right-forearm",
        parent: "right-upper-arm",
        position: { x: 0.82, y: 0.43 },
      },
      {
        role: "right-hand",
        parent: "right-forearm",
        position: { x: 0.98, y: 0.55 },
      },
      {
        role: "left-thigh",
        parent: "pelvis",
        position: { x: 0.38, y: 0.59 },
      },
      {
        role: "left-calf",
        parent: "left-thigh",
        position: { x: 0.29, y: 0.72 },
      },
      {
        role: "left-foot",
        parent: "left-calf",
        position: { x: 0.15, y: 0.82 },
      },
      {
        role: "right-thigh",
        parent: "pelvis",
        position: { x: 0.49, y: 0.62 },
      },
      {
        role: "right-calf",
        parent: "right-thigh",
        position: { x: 0.43, y: 0.82 },
      },
      {
        role: "right-foot",
        parent: "right-calf",
        position: { x: 0.2, y: 0.97 },
      },
      {
        role: "left-wing",
        parent: "torso",
        position: { x: 0.42, y: 0.3 },
      },
      {
        role: "right-wing",
        parent: "torso",
        position: { x: 0.63, y: 0.34 },
      },
    ],
  },
} as const satisfies Record<BitmapRigScene, BitmapRigManifest>;

export function resolveBitmapRigJoints(
  kind: BitmapRigScene,
  root: NormalizedPoint,
  scale: number,
  rotation: number,
) {
  const manifest = BITMAP_RIG_MANIFESTS[kind];
  const bodyLayer = manifest.layers.find((layer) =>
    kind === "sisyphus"
      ? layer.role === "sisyphus-character"
      : layer.role === "icarus-body",
  );
  if (!bodyLayer) return [];

  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  return manifest.joints.map((joint) => {
    const localX =
      (joint.position.x - bodyLayer.pivot.x) *
      bodyLayer.source.width *
      scale;
    const localY =
      (joint.position.y - bodyLayer.pivot.y) *
      bodyLayer.source.height *
      scale;
    return {
      role: joint.role,
      parent: joint.parent,
      x: root.x + localX * cosine - localY * sine,
      y: root.y + localX * sine + localY * cosine,
    };
  });
}
