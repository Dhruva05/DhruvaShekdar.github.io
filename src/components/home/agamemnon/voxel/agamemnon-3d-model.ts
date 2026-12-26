import {
  Box3,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  type Object3D,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";

/** Original geometry, measured in sculpture units. The commander faces +Z. */
export const AGAMEMNON_MODEL_RECIPE = "Original procedural Agamemnon sculpture, version 2";

/**
 * Anatomical owner of every source mesh. The commander faces +Z, so its own
 * left (the shield side) is +X and its right (the sword side) is -X.
 */
export const AGAMEMNON_PART_IDS = [
  "helmet", "cuirass", "cape", "swordArm", "shieldArm",
  "leftLeg", "rightLeg", "skirt", "shield", "sword",
] as const;
export type AgamemnonPartId = (typeof AGAMEMNON_PART_IDS)[number];
/** Regions that a quality profile may sample with finer cells. */
export const AGAMEMNON_DETAIL_IDS = [
  "helmet", "swordHand", "shieldHand", "clasps", "swordHilt", "shieldBoss", "shieldReverse",
] as const;
export type AgamemnonDetailId = (typeof AGAMEMNON_DETAIL_IDS)[number];
/** Pixel material families; every source material declares its family explicitly. */
export const VOXEL_MATERIALS = ["armor", "gold", "cloth", "lining", "recess", "cavity", "blade"] as const;
export type VoxelMaterial = (typeof VOXEL_MATERIALS)[number];
/** Surfaces claim cells by sampling; trims are narrow ornaments along a centerline. */
export type VoxelRole = "surface" | "trim";
type Point = readonly [x: number, y: number, z: number];
export type AgamemnonPoint = Point;
export type AgamemnonMeshMetadata = {
  readonly part: AgamemnonPartId;
  readonly detail: AgamemnonDetailId | null;
  readonly voxelMaterial: VoxelMaterial;
  readonly role: VoxelRole;
  /** Trim centerline in the mesh's local coordinates; trims only. */
  readonly centerline?: readonly Point[];
};
/** Published world-space inspection regions, used for audit crops and camera framing. */
export const AGAMEMNON_REGION_IDS = ["helmet", "swordHand", "shield"] as const;
export type AgamemnonRegionId = (typeof AGAMEMNON_REGION_IDS)[number];
export type AgamemnonRegion = {
  readonly id: AgamemnonRegionId;
  readonly label: string;
  readonly min: Point;
  readonly max: Point;
};

type Profile = readonly [y: number, halfWidth: number, halfDepth: number];
type Owner = { readonly part: AgamemnonPartId; readonly detail?: AgamemnonDetailId };
const SWORD_POSITION: Point = [-0.91, 2.10, 0.20];
const SWORD_ROTATION: Point = [-0.03, 0.04, 0.285];
const SHIELD_POSITION: Point = [0.99, 2.47, 0.18];
const SHIELD_ROTATION: Point = [0.04, -0.32, -0.10];

const REGION_DEFINITIONS: readonly {
  id: AgamemnonRegionId;
  label: string;
  includes: (metadata: AgamemnonMeshMetadata) => boolean;
}[] = [
  { id: "helmet", label: "Helmet", includes: (metadata) => metadata.part === "helmet" },
  { id: "swordHand", label: "Sword hand", includes: (metadata) => metadata.detail === "swordHand" },
  { id: "shield", label: "Shield", includes: (metadata) => metadata.part === "shield" },
];

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (
  typeof value === "string" && (values as readonly string[]).includes(value)
);
const isPoint = (value: unknown): value is Point => (
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
);

/** Validated voxel metadata for a source mesh; throws rather than inferring from names. */
export function agamemnonMeshMetadata(object: Object3D): AgamemnonMeshMetadata {
  const metadata = object.userData as Partial<AgamemnonMeshMetadata>;
  const valid = isOneOf(AGAMEMNON_PART_IDS, metadata.part)
    && (metadata.detail === null || isOneOf(AGAMEMNON_DETAIL_IDS, metadata.detail))
    && isOneOf(VOXEL_MATERIALS, metadata.voxelMaterial)
    && (metadata.role === "trim"
      ? Array.isArray(metadata.centerline) && metadata.centerline.length >= 2 && metadata.centerline.every(isPoint)
      : metadata.role === "surface" && metadata.centerline === undefined);
  if (!valid) throw new Error(`Agamemnon source mesh "${object.name}" has no valid voxel metadata`);
  return metadata as AgamemnonMeshMetadata;
}

function sourceMaterial(name: string, family: VoxelMaterial, parameters: MeshStandardMaterialParameters) {
  const material = new MeshStandardMaterial(parameters);
  material.name = name;
  material.userData.voxelMaterial = family;
  return material;
}

function surface(
  columns: number,
  rows: number,
  sample: (u: number, v: number) => Point,
  reverse = false,
): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      positions.push(...sample(column / columns, row / rows));
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        if (reverse) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function loft(profile: readonly Profile[], segments = 40): BufferGeometry {
  const direction = profile[profile.length - 1][0] >= profile[0][0] ? -1 : 1;
  return surface(segments, profile.length - 1, (u, v) => {
    const row = Math.min(profile.length - 2, Math.floor(v * (profile.length - 1)));
    const t = v * (profile.length - 1) - row;
    const a = profile[row];
    const b = profile[row + 1];
    const angle = u * Math.PI * 2;
    const width = a[1] + (b[1] - a[1]) * t;
    const depth = a[2] + (b[2] - a[2]) * t;
    return [Math.sin(angle) * width * direction, a[0] + (b[0] - a[0]) * t, Math.cos(angle) * depth];
  });
}

function plate(points: readonly (readonly [number, number])[], depth: number): ExtrudeGeometry {
  const shape = new Shape();
  points.forEach(([x, y], index) => {
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: Math.min(depth * 0.35, 0.016),
    bevelThickness: Math.min(depth * 0.3, 0.012),
    curveSegments: 12,
    steps: 1,
  });
}

function materialFamily(material: MeshStandardMaterial): VoxelMaterial {
  const family: unknown = material.userData.voxelMaterial;
  if (!isOneOf(VOXEL_MATERIALS, family)) throw new Error(`Source material "${material.name}" declares no voxel family`);
  return family;
}

function mesh(
  group: Group,
  owner: Owner,
  name: string,
  geometry: BufferGeometry,
  material: MeshStandardMaterial,
  centerline?: readonly Point[],
) {
  const result = new Mesh(geometry, material);
  result.name = name;
  result.castShadow = true;
  result.receiveShadow = true;
  const metadata: AgamemnonMeshMetadata = {
    part: owner.part,
    detail: owner.detail ?? null,
    voxelMaterial: materialFamily(material),
    role: centerline ? "trim" : "surface",
    ...(centerline ? { centerline } : {}),
  };
  result.userData = metadata;
  group.add(result);
  return result;
}

function rounded(
  group: Group,
  owner: Owner,
  name: string,
  position: Point,
  scale: Point,
  material: MeshStandardMaterial,
  segments = 20,
) {
  const result = mesh(group, owner, name, new SphereGeometry(1, segments, 10), material);
  result.position.set(...position);
  result.scale.set(...scale);
  return result;
}

/**
 * A tube along a smooth curve. Ornamental trims publish the tube's own
 * arc-length spine as their centerline; structural tubes (straps, guards,
 * bound cloth edges) are ordinary surfaces.
 */
function seam(
  group: Group,
  owner: Owner,
  name: string,
  points: readonly Point[],
  material: MeshStandardMaterial,
  radius: number,
  role: VoxelRole = "trim",
) {
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const segments = Math.min(64, Math.max(12, points.length * 4));
  const centerline = role === "trim"
    ? curve.getSpacedPoints(segments).map((point): Point => [point.x, point.y, point.z])
    : undefined;
  return mesh(group, owner, name, new TubeGeometry(curve, segments, radius, 5, false), material, centerline);
}

function part(parent: Group, name: string) {
  const group = new Group();
  group.name = name;
  parent.add(group);
  return group;
}

function makeCape(parent: Group, cloth: MeshStandardMaterial, lining: MeshStandardMaterial) {
  const cape = part(parent, "Folded dark cape");
  const owner: Owner = { part: "cape" };
  // An open, thick horseshoe surface wraps the back and reaches each side of the feet.
  // Fold channels fan out from the two clasps, then deepen under the cloth's weight.
  const sample = (u: number, v: number, inner = false): Point => {
    const angle = 0.99 + u * (Math.PI * 2 - 1.98);
    const fan = u + Math.sin(u * Math.PI * 2) * (1 - v) * 0.042;
    const fold = (Math.sin(fan * Math.PI * 16 + 0.4) + Math.sin(fan * Math.PI * 7 - 0.8) * 0.32)
      * (0.015 + Math.sqrt(v) * 0.060);
    const shoulder = Math.sin(v * Math.PI) * 0.12;
    const width = 0.54 + Math.min(1, v * 4) * 0.19 + v * 0.17 + shoulder + fold;
    const depth = 0.32 + v * 0.13 + fold * 1.15;
    const thickness = inner ? -0.032 : 0;
    return [
      Math.sin(angle) * (width + thickness),
      3.35 - v * 3.21 + Math.sin(u * Math.PI * 8 + 0.4) * v * 0.025,
      Math.cos(angle) * (depth + thickness) - 0.012 - Math.min(1, v * 5) * 0.103 - v * 0.025,
    ];
  };
  mesh(cape, owner, "Continuous outer cloth and folds", surface(64, 24, (u, v) => sample(u, v)), cloth);
  mesh(cape, owner, "Muted oxblood inner lining", surface(64, 24, (u, v) => sample(1 - u, v, true)), lining);
  for (const edge of [0, 1]) {
    seam(cape, owner, "Bound cape edge", Array.from({ length: 18 }, (_, i) => sample(edge, i / 17)), cloth, 0.017, "surface");
  }
  seam(cape, owner, "Weighted scalloped hem", Array.from({ length: 50 }, (_, i) => sample(i / 49, 1)), cloth, 0.027, "surface");
  for (const side of [-1, 1]) {
    mesh(cape, owner, "Layered shoulder drape", surface(14, 8, (u, v) => {
      const angle = 0.97 + u * 1.53;
      const fold = Math.sin(u * Math.PI * 5 - v * 1.1) * 0.022 * v;
      return [side * Math.sin(angle) * (0.52 + v * 0.23 + fold),
        3.37 - v * 0.40 - Math.sin(u * Math.PI) * 0.065,
        Math.cos(angle) * (0.33 + v * 0.055 + fold) - 0.01 - v * 0.07];
    }, side < 0), cloth);
  }
}

function makeHelmet(parent: Group, armor: MeshStandardMaterial, edge: MeshStandardMaterial, cavity: MeshStandardMaterial) {
  const helmet = part(parent, "Crested closed helmet");
  const owner: Owner = { part: "helmet", detail: "helmet" };
  rounded(helmet, owner, "Recessed dark face cavity", [0, 3.885, 0.008], [0.285, 0.255, 0.260], cavity);
  mesh(helmet, owner, "Curved helmet crown and rear neck guard", surface(48, 24, (u, v) => {
    const angle = u * Math.PI * 2;
    const front = Math.max(0, Math.cos(angle));
    const end = 2.28 - 0.88 * Math.pow(Math.min(1, front / 0.64), 2);
    const polar = 0.025 + v * (end - 0.025);
    return [
      Math.sin(angle) * Math.sin(polar) * 0.355,
      3.93 + Math.cos(polar) * 0.385,
      Math.cos(angle) * Math.sin(polar) * 0.355,
    ];
  }), armor);
  const cheek: readonly (readonly [number, number])[] = [
    [0.076, 3.888], [0.242, 3.897], [0.333, 3.938], [0.353, 3.820],
    [0.277, 3.653], [0.140, 3.563], [0.102, 3.668], [0.126, 3.781],
  ];
  for (const side of [-1, 1]) {
    const guard = mesh(helmet, owner, side < 0 ? "Left armored cheek guard" : "Right armored cheek guard",
      plate(cheek.map(([x, y]) => [x * side, y]), 0.068), armor);
    guard.position.z = 0.258;
    guard.rotation.y = side * 0.13;
    const brow = mesh(helmet, owner, "Shaped armored brow", plate([
      [side * 0.035, 4.059], [side * 0.230, 4.051], [side * 0.326, 4.015],
      [side * 0.292, 3.965], [side * 0.170, 3.991], [side * 0.047, 3.984],
    ], 0.046), armor);
    brow.position.z = 0.304;
    brow.rotation.y = side * 0.12;
    seam(helmet, owner, "Cheek edge highlight", [
      [side * 0.319, 3.925, 0.313], [side * 0.343, 3.826, 0.318],
      [side * 0.265, 3.671, 0.341], [side * 0.148, 3.584, 0.35],
    ], edge, 0.006);
  }
  const nose = mesh(helmet, owner, "Central nose guard", plate([
    [-0.052, 4.014], [0.052, 4.014], [0.055, 3.799], [0.027, 3.672],
    [-0.027, 3.672], [-0.055, 3.799],
  ], 0.058), armor);
  nose.position.z = 0.326;
  seam(helmet, owner, "Nose ridge", [[0, 4.022, 0.405], [0, 3.825, 0.408], [0, 3.689, 0.403]], edge, 0.005);
  seam(helmet, owner, "Crown brow lip", Array.from({ length: 15 }, (_, i): Point => {
    const angle = -1.18 + i / 14 * 2.36;
    return [Math.sin(angle) * 0.347, 4.013 + Math.abs(Math.sin(angle)) * 0.012, Math.cos(angle) * 0.355];
  }), edge, 0.010);
  seam(helmet, owner, "Rear crown rim", Array.from({ length: 22 }, (_, i): Point => {
    const angle = 1.45 + i / 21 * (Math.PI * 2 - 2.90);
    return [Math.sin(angle) * 0.285, 3.71, Math.cos(angle) * 0.285];
  }), edge, 0.007);
  mesh(helmet, owner, "Flared rear neck lames", surface(28, 5, (u, v) => {
    const angle = 1.35 + u * (Math.PI * 2 - 2.70);
    const step = Math.floor(v * 2.999) * 0.014;
    return [Math.sin(angle) * (0.286 + v * 0.046 + step),
      3.784 - v * 0.224, Math.cos(angle) * (0.285 + v * 0.046 + step) - v * 0.024];
  }), armor);

  const crest = new Shape();
  crest.moveTo(-0.40, 4.215);
  crest.bezierCurveTo(-0.40, 4.51, -0.32, 4.75, -0.18, 4.775);
  crest.bezierCurveTo(0.09, 4.82, 0.31, 4.76, 0.405, 4.57);
  crest.bezierCurveTo(0.43, 4.41, 0.42, 4.27, 0.375, 4.14);
  crest.bezierCurveTo(0.14, 4.35, -0.17, 4.38, -0.40, 4.215);
  const plume = mesh(helmet, owner, "Black sagittal helmet crest", new ExtrudeGeometry(crest, {
    depth: 0.12,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.017,
    bevelThickness: 0.014,
    curveSegments: 20,
  }), armor);
  plume.rotation.y = Math.PI / 2;
  plume.position.x = -0.06;
  const crestBase = mesh(helmet, owner, "Layered crest socket", loft([
    [4.215, 0.079, 0.314], [4.280, 0.075, 0.263], [4.324, 0.062, 0.168],
  ], 20), armor);
  crestBase.position.z = -0.018;
  seam(helmet, owner, "Crest mounting ridge", [[0, 4.12, -0.33], [0, 4.30, -0.15], [0, 4.33, 0.12], [0, 4.18, 0.33]], edge, 0.024, "surface");
  for (let index = 0; index < 12; index += 1) {
    const z = -0.30 + index * 0.051;
    const top = 4.765 - Math.pow((z + 0.03) / 0.40, 2) * 0.21;
    seam(helmet, owner, "Sculpted crest groove", [[0.066, 4.29, z], [0.071, 4.49, z - 0.017], [0.066, top, z - 0.026]], cavity, 0.006);
  }
}

function makeArmor(parent: Group, armor: MeshStandardMaterial, edge: MeshStandardMaterial, recess: MeshStandardMaterial) {
  const torso = part(parent, "Blackened muscular cuirass");
  const owner: Owner = { part: "cuirass" };
  const clasps: Owner = { part: "cuirass", detail: "clasps" };
  mesh(torso, owner, "Curved chest and waist shell", loft([
    [2.33, 0.39, 0.23], [2.44, 0.48, 0.28], [2.62, 0.45, 0.29],
    [2.83, 0.56, 0.33], [3.06, 0.66, 0.31], [3.27, 0.65, 0.25],
    [3.41, 0.44, 0.19],
  ], 48), armor);
  for (const side of [-1, 1]) {
    mesh(torso, owner, "Raised pectoral plate", surface(14, 8, (u, v) => {
      const lower = 2.954 + u * 0.118 + Math.sin(u * Math.PI) * 0.022;
      const upper = 3.331 - u * 0.067 - Math.sin(u * Math.PI) * 0.022;
      return [side * (0.043 + u * 0.563), lower + (upper - lower) * v,
        0.345 - u * 0.102 + Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.084];
    }, side > 0), armor);
    seam(torso, owner, "Recessed pectoral overlap", [
      [side * 0.050, 2.961, 0.347], [side * 0.21, 2.970, 0.360],
      [side * 0.40, 3.020, 0.320], [side * 0.60, 3.086, 0.246],
    ], recess, 0.018, "surface");
    seam(torso, owner, "Pectoral engraved border", [
      [side * 0.052, 3.112, 0.369], [side * 0.24, 2.956, 0.356],
      [side * 0.46, 2.998, 0.316], [side * 0.59, 3.096, 0.269],
    ], edge, 0.0065);
    const clasp = rounded(torso, clasps, "Gold cape clasp", [side * 0.43, 3.335, 0.212], [0.078, 0.078, 0.027], edge, 20);
    clasp.rotation.y = side * 0.30;
    rounded(torso, clasps, "Clasp inset", [side * 0.43, 3.335, 0.239], [0.052, 0.052, 0.009], recess, 16);
    for (let row = 0; row < 3; row += 1) {
      mesh(torso, owner, "Overlapping abdominal relief", surface(8, 4, (u, v) => {
        const top = 2.932 - row * 0.143;
        return [side * (0.029 + u * (0.291 - row * 0.021)),
          top - v * 0.183 + Math.sin(u * Math.PI) * 0.021 - u * 0.027,
          0.335 - row * 0.008 + Math.sin(u * Math.PI) * 0.016 + (1 - v) * 0.028];
      }, side < 0), armor);
    }
    seam(torso, owner, "Cuirass side seam", [
      [side * 0.60, 3.21, 0.182], [side * 0.53, 2.96, 0.23],
      [side * 0.405, 2.63, 0.213], [side * 0.41, 2.41, 0.17],
    ], edge, 0.009);
  }
  const sternum = mesh(torso, owner, "Angular sternum keel", plate([
    [-0.037, 3.333], [0.037, 3.333], [0.049, 3.076], [0, 2.947], [-0.049, 3.076],
  ], 0.032), armor);
  sternum.position.z = 0.337;
  mesh(torso, owner, "Armored neck collar", loft([[3.38, 0.255, 0.185], [3.50, 0.255, 0.185], [3.59, 0.215, 0.175]], 32), armor);
  seam(torso, owner, "Collar upper edge", Array.from({ length: 33 }, (_, i): Point => {
    const theta = i / 32 * Math.PI * 2;
    return [Math.sin(theta) * 0.217, 3.575, Math.cos(theta) * 0.177];
  }), edge, 0.012);
  const belt = mesh(torso, owner, "Overlapping armored waist girdle", loft([[2.31, 0.401, 0.247], [2.39, 0.455, 0.287], [2.435, 0.478, 0.285]], 40), armor);
  belt.position.z = 0.006;
  seam(torso, owner, "Narrow girdle border", Array.from({ length: 33 }, (_, i): Point => {
    const angle = i / 32 * Math.PI * 2;
    return [Math.sin(angle) * 0.475, 2.432, Math.cos(angle) * 0.290 + 0.006];
  }), edge, 0.005);
  const buckle = mesh(torso, owner, "Angular belt buckle", plate([
    [-0.092, 2.443], [0.092, 2.443], [0.10, 2.316], [0, 2.286], [-0.10, 2.316],
  ], 0.022), recess);
  buckle.position.z = 0.291;
  seam(torso, owner, "Back cuirass spine", [[0, 3.33, -0.258], [0, 3.03, -0.324], [0, 2.68, -0.30], [0, 2.43, -0.285]], recess, 0.018);
}

/** The palm, four curled fingers and opposing thumb share the held equipment's grip axis. */
function makeGrippingHand(arm: Group, owner: Owner, side: number, armor: MeshStandardMaterial, recess: MeshStandardMaterial) {
  const equipment = new Group();
  equipment.position.set(...(side < 0 ? SWORD_POSITION : SHIELD_POSITION));
  equipment.rotation.set(...(side < 0 ? SWORD_ROTATION : SHIELD_ROTATION));
  equipment.updateMatrixWorld(true);
  const grip = equipment.localToWorld(new Vector3(...(side < 0 ? [0, 0.024, 0] as const : [-0.060, -0.455, -0.140] as const)));
  if (side > 0) equipment.rotateZ(Math.PI / 2);
  arm.updateMatrixWorld(true);
  const gauntlet = part(arm, side < 0 ? "Sword gripping gauntlet" : "Shield gripping gauntlet");
  gauntlet.position.copy(arm.worldToLocal(grip));
  gauntlet.quaternion.copy(arm.quaternion).invert().multiply(equipment.quaternion);
  rounded(gauntlet, owner, "Closed gauntlet palm", [0, 0, -0.062], [0.078, 0.120, 0.047], armor, 16);
  for (let finger = 0; finger < 4; finger += 1) {
    const y = -0.072 + finger * 0.047;
    seam(gauntlet, owner, "Curled gripping finger", [
      [-0.063, y, -0.061], [-0.082, y, -0.008], [-0.060, y, 0.045],
      [0.004, y, 0.058], [0.045, y, 0.026],
    ], armor, 0.018, "surface");
  }
  seam(gauntlet, owner, "Opposing gripping thumb", [
    [0.061, 0.083, -0.063], [0.078, 0.044, -0.015],
    [0.064, 0.003, 0.032], [0.040, -0.020, 0.038],
  ], armor, 0.023, "surface");
  seam(gauntlet, owner, "Gauntlet palm articulation", [[-0.058, -0.019, -0.107], [0, -0.031, -0.112], [0.058, -0.015, -0.107]], recess, 0.009, "surface");
  const wrist = gauntlet.position.clone().add(new Vector3(0, 0.096, -0.031));
  seam(arm, owner, "Tapered attached wrist", [[0, -1.08, 0.062], [0, -1.15, 0.081], [wrist.x, wrist.y, wrist.z]], recess, 0.067, "surface");
}

function makeLimbs(parent: Group, armor: MeshStandardMaterial, edge: MeshStandardMaterial, recess: MeshStandardMaterial) {
  const limbs = part(parent, "Attached armored arms and legs");
  for (const side of [-1, 1]) {
    const arm = part(limbs, side < 0 ? "Sword arm" : "Shield arm");
    const armOwner: Owner = { part: side < 0 ? "swordArm" : "shieldArm" };
    const hand: Owner = { ...armOwner, detail: side < 0 ? "swordHand" : "shieldHand" };
    arm.position.set(side * 0.665, 3.22, 0);
    arm.rotation.z = side * 0.19;
    mesh(arm, armOwner, "Curved shoulder pauldron", surface(24, 8, (u, v) => {
      const angle = u * Math.PI * 2;
      const polar = 0.10 + v * 1.57;
      return [Math.sin(angle) * Math.sin(polar) * 0.276,
        0.006 + Math.cos(polar) * 0.241, Math.cos(angle) * Math.sin(polar) * 0.278];
    }), armor);
    mesh(arm, armOwner, "Overlapping lower shoulder lame", surface(24, 4, (u, v) => {
      const angle = u * Math.PI * 2;
      return [Math.sin(angle) * (0.252 - v * 0.030),
        -0.013 - v * 0.139 + Math.cos(angle) * 0.025, Math.cos(angle) * (0.264 - v * 0.032)];
    }), armor);
    seam(arm, armOwner, "Shoulder lip", Array.from({ length: 17 }, (_, i): Point => {
      const a = -Math.PI * 0.47 + i / 16 * Math.PI * 0.94;
      return [Math.sin(a) * 0.245, -0.006, Math.cos(a) * 0.252];
    }), edge, 0.01);
    mesh(arm, armOwner, "Tapered upper arm armor", loft([
      [-0.13, 0.193, 0.205], [-0.42, 0.152, 0.171], [-0.61, 0.125, 0.138],
    ], 24), armor);
    rounded(arm, armOwner, "Elbow joint", [0, -0.64, 0.01], [0.13, 0.12, 0.135], recess);
    const elbow = mesh(arm, armOwner, "Articulated elbow couter", plate([
      [-0.106, -0.563], [0.106, -0.563], [0.145, -0.655], [0, -0.735], [-0.145, -0.655],
    ], 0.045), armor);
    elbow.position.z = 0.116;
    const bracer = mesh(arm, armOwner, "Sculpted forearm bracer", loft([
      [-0.68, 0.135, 0.14], [-0.82, 0.154, 0.151], [-1.05, 0.115, 0.126], [-1.16, 0.091, 0.104],
    ], 24), armor);
    bracer.position.z = 0.055;
    seam(arm, armOwner, "Bracer ridge", [[0, -0.71, 0.201], [0, -0.89, 0.215], [0, -1.13, 0.164]], edge, 0.009);
    makeGrippingHand(arm, hand, side, armor, recess);

    // Anatomical side: -X is the commander's right leg, beneath the sword arm.
    const leg = part(limbs, side < 0 ? "Right leg" : "Left leg");
    const legOwner: Owner = { part: side < 0 ? "rightLeg" : "leftLeg" };
    leg.position.x = side * 0.235;
    rounded(leg, legOwner, "Dark armored thigh", [0, 1.53, 0.015], [0.188, 0.46, 0.18], recess);
    const knee = mesh(leg, legOwner, "Raised knee guard", plate([
      [-0.115, 1.235], [0.115, 1.235], [0.167, 1.075], [0.091, 0.904],
      [0, 0.875], [-0.091, 0.904], [-0.167, 1.075],
    ], 0.063), armor);
    knee.position.z = 0.140;
    mesh(leg, legOwner, "Tapered bronze greave", loft([
      [0.20, 0.102, 0.122], [0.41, 0.114, 0.135], [0.69, 0.163, 0.165],
      [0.92, 0.137, 0.159], [1.02, 0.142, 0.159],
    ], 24), armor);
    seam(leg, legOwner, "Greave center ridge", [[0, 0.28, 0.126], [0, 0.67, 0.171], [0, 0.97, 0.164]], edge, 0.006);
    rounded(leg, legOwner, "Armored foot", [0, 0.115, 0.086], [0.133, 0.115, 0.254], armor);
    seam(leg, legOwner, "Articulated toe plate", [[-0.100, 0.145, 0.244], [0, 0.188, 0.266], [0.100, 0.145, 0.244]], recess, 0.012, "surface");
  }
}

function makeSkirt(parent: Group, armor: MeshStandardMaterial, edge: MeshStandardMaterial, leather: MeshStandardMaterial) {
  const skirt = part(parent, "Layered armored tassets");
  const owner: Owner = { part: "skirt" };
  mesh(skirt, owner, "Leather skirt understructure", loft([
    [1.68, 0.536, 0.305], [1.92, 0.519, 0.29], [2.34, 0.427, 0.25],
  ], 40), leather);
  for (let index = 0; index < 9; index += 1) {
    const theta = -1.46 + index * 0.365;
    const tasset = mesh(skirt, owner, "Overlapping shaped tasset", surface(6, 12, (u, v) => {
      const angle = theta + (u - 0.5) * 0.315;
      const flare = v * 0.125;
      const point = 0.053 * (1 - Math.abs(u - 0.5) * 2) * v * v;
      return [Math.sin(angle) * (0.447 + flare), 2.325 - v * 0.66 - point, Math.cos(angle) * (0.275 + flare * 0.43)];
    }), armor);
    tasset.material.side = DoubleSide;
    seam(skirt, owner, "Tasset lower trim", Array.from({ length: 7 }, (_, i): Point => {
      const u = i / 6;
      const angle = theta + (u - 0.5) * 0.315;
      return [Math.sin(angle) * 0.574, 1.669 - 0.053 * (1 - Math.abs(u - 0.5) * 2), Math.cos(angle) * 0.331];
    }), edge, 0.008);
  }
}

function makeShield(parent: Group, armor: MeshStandardMaterial, edge: MeshStandardMaterial, recess: MeshStandardMaterial) {
  const shield = part(parent, "Round domed command shield");
  const owner: Owner = { part: "shield" };
  const boss: Owner = { part: "shield", detail: "shieldBoss" };
  const reverse: Owner = { part: "shield", detail: "shieldReverse" };
  shield.position.set(...SHIELD_POSITION);
  shield.rotation.set(...SHIELD_ROTATION);
  const profile = [new Vector2(0, 0.148), new Vector2(0.08, 0.145), new Vector2(0.25, 0.12),
    new Vector2(0.45, 0.058), new Vector2(0.57, 0.019), new Vector2(0.592, 0),
    new Vector2(0.588, -0.04), new Vector2(0.45, -0.032), new Vector2(0.24, 0.033), new Vector2(0, 0.049)];
  const dome = mesh(shield, owner, "Forged curved shield and reverse", new LatheGeometry(profile, 48), armor);
  // Lathe's vertical axis becomes the shield's forward normal after the rotation.
  dome.rotation.x = Math.PI / 2;
  seam(shield, owner, "Narrow gold shield rim", Array.from({ length: 65 }, (_, i): Point => {
    const a = i / 64 * Math.PI * 2;
    return [Math.sin(a) * 0.59, Math.cos(a) * 0.59, 0.009];
  }), edge, 0.016);
  rounded(shield, boss, "Raised shield umbo", [0, 0, 0.145], [0.102, 0.102, 0.041], edge, 24);
  rounded(shield, boss, "Black central boss", [0, 0, 0.176], [0.058, 0.058, 0.018], armor, 16);
  for (let index = 0; index < 8; index += 1) {
    const a = index / 8 * Math.PI * 2;
    rounded(shield, owner, "Shield rim rivet", [Math.sin(a) * 0.543, Math.cos(a) * 0.543, 0.035], [0.012, 0.012, 0.008], edge, 8);
  }
  seam(shield, reverse, "Back forearm strap", [[-0.13, -0.13, 0.034], [-0.16, 0.09, -0.15], [0.12, 0.13, -0.15], [0.14, -0.13, 0.034]], recess, 0.036, "surface");
  seam(shield, reverse, "Lower shield hand grip", [[-0.17, -0.37, -0.016], [-0.16, -0.46, -0.14], [0.04, -0.46, -0.14], [0.08, -0.36, -0.016]], recess, 0.027, "surface");
  for (const [x, y, z] of [[-0.13, -0.13, 0.034], [0.14, -0.13, 0.034], [-0.17, -0.37, -0.016], [0.08, -0.36, -0.016]]) {
    rounded(shield, reverse, "Shield reverse strap mount", [x, y, z - 0.014], [0.045, 0.046, 0.025], armor, 12);
  }
}

function makeSword(parent: Group, metal: MeshStandardMaterial, edge: MeshStandardMaterial, leather: MeshStandardMaterial) {
  const sword = part(parent, "Lowered leaf blade sword");
  const owner: Owner = { part: "sword" };
  const hilt: Owner = { part: "sword", detail: "swordHilt" };
  sword.position.set(...SWORD_POSITION);
  sword.rotation.set(...SWORD_ROTATION);
  const blade = mesh(sword, owner, "Faceted original leaf blade", plate([
    [-0.042, -0.16], [-0.07, -0.46], [-0.072, -1.04], [-0.048, -1.40],
    [0, -1.60], [0.048, -1.40], [0.072, -1.04], [0.07, -0.46], [0.042, -0.16],
  ], 0.021), metal);
  blade.position.z = -0.012;
  for (const side of [-1, 1]) {
    mesh(sword, owner, "Forged blade central ridge", surface(2, 12, (u, v) => {
      const width = (v < 0.66 ? 0.043 + Math.sin(v / 0.66 * Math.PI / 2) * 0.025 : 0.068 * (1 - (v - 0.66) / 0.34));
      return [(u * 2 - 1) * width, -0.18 - v * 1.42,
        side * (0.006 + (1 - Math.abs(u * 2 - 1)) * 0.031 * (1 - v * v))];
    }, side < 0), metal);
  }
  seam(sword, hilt, "Swept gold crossguard", [[-0.19, -0.145, 0], [-0.13, -0.098, 0], [0, -0.08, 0], [0.13, -0.098, 0], [0.19, -0.145, 0]], edge, 0.025, "surface");
  const grip = mesh(sword, hilt, "Leather sword grip", loft([[-0.072, 0.032, 0.034], [0.12, 0.03, 0.032]], 16), leather);
  grip.position.z = 0;
  seam(sword, hilt, "Wrapped sword hilt", Array.from({ length: 41 }, (_, i): Point => {
    const angle = i / 40 * Math.PI * 8;
    return [Math.sin(angle) * 0.033, -0.060 + i / 40 * 0.167, Math.cos(angle) * 0.035];
  }), leather, 0.007, "surface");
  rounded(sword, hilt, "Gold pommel", [0, 0.154, 0], [0.049, 0.046, 0.038], edge, 16);
}

/** World-space boxes around the meshes each published region names. */
function publishRegions(model: Group): AgamemnonRegion[] {
  return REGION_DEFINITIONS.map(({ id, label, includes }) => {
    const box = new Box3();
    model.traverse((object) => {
      if (object instanceof Mesh && includes(agamemnonMeshMetadata(object))) box.expandByObject(object);
    });
    if (box.isEmpty()) throw new Error(`Agamemnon region "${id}" names no source meshes`);
    return { id, label, min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] };
  });
}

/** A stationary, inspectable sculpture. The viewer owns the camera and all interaction. */
export function createAgamemnonModel(): Group {
  const model = new Group();
  model.name = "Agamemnon original dark commander sculpture";
  const armor = sourceMaterial("Blackened bronze armor", "armor", {
    color: new Color("#151719"), metalness: 0.86, roughness: 0.31,
    side: DoubleSide,
  });
  const gold = sourceMaterial("Restrained aged gold trim", "gold", { color: new Color("#ad864b"), metalness: 0.90, roughness: 0.33 });
  const recess = sourceMaterial("Dark leather and recessed joins", "recess", { color: new Color("#080a0c"), metalness: 0.35, roughness: 0.68 });
  const cavity = sourceMaterial("Unlit dark face recess", "cavity", { color: new Color("#020303"), metalness: 0, roughness: 1 });
  const cloth = sourceMaterial("Charcoal cloak", "cloth", { color: new Color("#101214"), roughness: 0.97, metalness: 0, side: DoubleSide });
  const lining = sourceMaterial("Muted oxblood cape lining", "lining", { color: new Color("#271b1c"), roughness: 0.96, metalness: 0, side: DoubleSide });
  const blade = sourceMaterial("Dark polished sword metal", "blade", { color: new Color("#464a4c"), roughness: 0.34, metalness: 0.91 });

  makeCape(model, cloth, lining);
  makeArmor(model, armor, gold, recess);
  makeHelmet(model, armor, gold, cavity);
  makeLimbs(model, armor, gold, recess);
  makeSkirt(model, armor, gold, recess);
  makeShield(model, armor, gold, recess);
  makeSword(model, blade, gold, recess);
  model.updateMatrixWorld(true);
  let triangles = 0;
  let meshCount = 0;
  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    meshCount += 1;
    triangles += object.geometry.index ? object.geometry.index.count / 3 : object.geometry.getAttribute("position").count / 3;
  });
  model.userData = {
    recipe: AGAMEMNON_MODEL_RECIPE,
    originalGeometry: true,
    externalAssets: [],
    frontAxis: "+Z",
    triangleCount: triangles,
    meshCount,
    cameraTarget: [0, 2.4, 0],
    detailRegions: publishRegions(model),
  };
  return model;
}
