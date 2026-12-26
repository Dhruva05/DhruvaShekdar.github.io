import { Camera, Vector3 } from "three";
import type { AgamemnonInspectionRegion } from "./agamemnon-manifest";

export type AgamemnonBeacon = {
  readonly id: string;
  readonly label: string;
  readonly lore: string;
  readonly position: readonly [number, number, number];
  readonly region: AgamemnonInspectionRegion;
};

export const AGAMEMNON_BEACONS: readonly AgamemnonBeacon[] = [
  {
    id: "crest",
    label: "Corinthian Crest",
    lore: "Forged bronze helm with horsehair crest, shielding the king's gaze.",
    position: [0.0, 1.15, 0.08],
    region: "helmet",
  },
  {
    id: "medallion",
    label: "Lion Cuirass",
    lore: "Embossed bronze breastplate displaying the Mycenaean golden lion.",
    position: [0.02, 0.42, 0.26],
    region: "helmet",
  },
  {
    id: "sword",
    label: "Mycenaean Xiphos",
    lore: "Cast bronze double-edged leaf blade with studded pommel and gold wire binding.",
    position: [-0.48, -0.26, 0.04],
    region: "swordHand",
  },
  {
    id: "shield",
    label: "Argive Aspis",
    lore: "Convex bronze faced shield with porpax forearm band and concentric rims.",
    position: [0.55, 0.14, 0.0],
    region: "shield",
  },
];

export type ProjectedBeacon = AgamemnonBeacon & {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

/**
 * Projects 3D world-space beacon coordinates to 2D viewport coordinates.
 * Returns visible: false if the beacon is behind the camera or out of bounds.
 */
export function projectBeacons(
  beacons: readonly AgamemnonBeacon[],
  camera: Camera,
  clientWidth: number,
  clientHeight: number,
): readonly ProjectedBeacon[] {
  const v = new Vector3();
  return beacons.map((beacon) => {
    v.set(beacon.position[0], beacon.position[1], beacon.position[2]);
    v.project(camera);
    // In camera NDC, -1 <= z <= 1 indicates points inside the frustum
    const inFrustum = v.z > -1.0 && v.z < 1.0;
    const x = Math.round(((v.x + 1) * 0.5) * clientWidth);
    const y = Math.round(((1 - v.y) * 0.5) * clientHeight);
    const inBounds = x >= 10 && x <= clientWidth - 10 && y >= 10 && y <= clientHeight - 10;
    return {
      ...beacon,
      x,
      y,
      visible: inFrustum && inBounds,
    };
  });
}
