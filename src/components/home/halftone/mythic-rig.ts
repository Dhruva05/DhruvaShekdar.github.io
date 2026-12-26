/**
 * Layer table for the animated mythic scenes.
 *
 * The illustrations in `public/images/mythic` are layer sheets: one WebP holds
 * several separately drawn parts. Animating them means cutting each part out and
 * transforming it independently, so this table records where each part sits in
 * its sheet and which point it turns about.
 *
 * Source rectangles and pivots were measured against the artwork; they match the
 * values in `mythic-animation/rig-manifest.ts`, which this replaces for the
 * halftone renderer.
 */

/**
 * The wingbeat is not a scene of its own. A pair of wings with no body reads as
 * a detail study rather than as a subject, and cycling to it after Icarus showed
 * the same two sprites a second time. It is now the first act of `icarus`: he
 * holds altitude under his own power, the wax gives out, and he falls.
 */
export type MythicSceneId = "sisyphus" | "icarus";

export type MythicAssetId =
  | "sisyphus-atlas"
  | "icarus-body"
  | "icarus-wings-atlas";

export type MythicLayerId =
  | "sisyphus-figure"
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

export const MYTHIC_ASSETS: Record<MythicAssetId, string> = {
  "sisyphus-atlas": "/images/mythic/sisyphus-atlas.webp",
  "icarus-body": "/images/mythic/icarus-body.webp",
  "icarus-wings-atlas": "/images/mythic/icarus-wings-atlas.webp",
};

export type MythicLayer = {
  id: MythicLayerId;
  asset: MythicAssetId;
  /** Region of the sheet holding this part. */
  source: PixelRect;
  /**
   * The point the part rotates and scales about, in 0..1 of its own source
   * rectangle. For a wing this is the shoulder; for the rock, its centre.
   */
  pivot: { x: number; y: number };
};

export const MYTHIC_LAYERS: Record<MythicLayerId, MythicLayer> = {
  "sisyphus-figure": {
    id: "sisyphus-figure",
    asset: "sisyphus-atlas",
    source: { x: 20, y: 252, width: 400, height: 393 },
    // Between the raised hands, where the load is carried.
    pivot: { x: 0.965, y: 0.15 },
  },
  "sisyphus-rock": {
    id: "sisyphus-rock",
    asset: "sisyphus-atlas",
    source: { x: 457, y: 137, width: 291, height: 297 },
    pivot: { x: 0.5, y: 0.5 },
  },
  "icarus-body": {
    id: "icarus-body",
    asset: "icarus-body",
    source: { x: 41, y: 251, width: 407, height: 448 },
    // The shoulders, so the wings hinge where they would be bound.
    pivot: { x: 0.53, y: 0.243 },
  },
  "icarus-left-wing": {
    id: "icarus-left-wing",
    asset: "icarus-wings-atlas",
    source: { x: 24, y: 13, width: 232, height: 406 },
    pivot: { x: 0.965, y: 0.855 },
  },
  "icarus-right-wing": {
    id: "icarus-right-wing",
    asset: "icarus-wings-atlas",
    source: { x: 235, y: 327, width: 257, height: 338 },
    pivot: { x: 0.075, y: 0.085 },
  },
};

/**
 * Scenes are composed in a fixed virtual box and then cover-fitted to the
 * panel, so the framing holds steady as the viewport changes rather than
 * reflowing with it. 2:3 matches the desktop visual panel.
 */
export const STAGE = { width: 800, height: 1200 } as const;
