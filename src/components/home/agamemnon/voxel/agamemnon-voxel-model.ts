import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Sphere,
  Vector3,
} from "three";

import {
  agamemnonMeshMetadata,
  createAgamemnonModel,
  type AgamemnonDetailId,
  type AgamemnonMeshMetadata,
  type AgamemnonPartId,
  type AgamemnonRegion,
  type VoxelMaterial,
} from "./agamemnon-3d-model";

export type { VoxelMaterial } from "./agamemnon-3d-model";

export const AGAMEMNON_VOXEL_PITCH = 0.06;
export const AGAMEMNON_FINE_VOXEL_PITCH = 0.03;
export const AGAMEMNON_VOXEL_LIMIT = 30000;

export const AGAMEMNON_QUALITY_PROFILES = {
  compact: {
    limit: 18000,
    details: ["helmet", "swordHand", "shieldHand"] as readonly AgamemnonDetailId[],
  },
  detailed: {
    limit: AGAMEMNON_VOXEL_LIMIT,
    details: ["helmet", "swordHand", "shieldHand", "clasps", "swordHilt", "shieldBoss", "shieldReverse"] as readonly AgamemnonDetailId[],
  },
} as const;
export type AgamemnonVoxelProfile = keyof typeof AGAMEMNON_QUALITY_PROFILES;
export type AgamemnonVoxelOptions = { profile?: AgamemnonVoxelProfile };

type Triple = readonly [number, number, number];

export type AgamemnonVoxel = {
  /** Spatial identity survives traversal order and camera changes. */
  id: string;
  parentId: string;
  cell: Triple;
  center: Triple;
  size: number;
  level: 0 | 1;
  /** A face-area weight, so four fine pixels equal one coarse pixel. */
  area: number;
  material: VoxelMaterial;
  part: AgamemnonPartId;
  detail: AgamemnonDetailId | null;
  normals: Triple[];
};

export type AgamemnonVoxelField = {
  pitch: number;
  finePitch: number | null;
  profile: AgamemnonVoxelProfile | "uniform";
  limit: number;
  voxels: AgamemnonVoxel[];
  bounds: Box3;
  regions: readonly AgamemnonRegion[];
  totalArea: number;
};

export type VoxelReveal = {
  added: number;
  visible: number;
  total: number;
  addedArea: number;
  visibleArea: number;
  totalArea: number;
  coverage: number;
};

export type AgamemnonVoxelModel = {
  group: Group;
  bounds: Box3;
  regions: readonly AgamemnonRegion[];
  profile: AgamemnonVoxelProfile;
  totalCount: number;
  totalArea: number;
  readonly visibleCount: number;
  readonly visibleArea: number;
  revealFrom(direction: Vector3): VoxelReveal;
  dispose(): void;
};

const VOXEL_TONES: Record<VoxelMaterial, { color: string; metalness: number; roughness: number }> = {
  armor: { color: "#242629", metalness: 0.42, roughness: 0.73 },
  gold: { color: "#b7955a", metalness: 0.64, roughness: 0.57 },
  cloth: { color: "#1a1c20", metalness: 0, roughness: 0.97 },
  lining: { color: "#3d2827", metalness: 0, roughness: 0.96 },
  recess: { color: "#151719", metalness: 0.12, roughness: 0.89 },
  cavity: { color: "#080a0c", metalness: 0, roughness: 1 },
  blade: { color: "#555653", metalness: 0.62, roughness: 0.60 },
};

type Candidate = { metadata: AgamemnonMeshMetadata; weight: number; trimDistance: number };
type SampledCell = {
  cell: Triple;
  center: Triple;
  candidates: Map<AgamemnonMeshMetadata, Candidate>;
  normals: Triple[];
};

const keyFor = (cell: Triple) => cell.join(",");
const compareCells = (left: Triple, right: Triple) => (
  left[1] - right[1] || left[0] - right[0] || left[2] - right[2]
);

function disposeSource(source: Group) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshStandardMaterial>();
  source.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach((material) => materials.add(material as MeshStandardMaterial));
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

/** Distance to the declared trim spine, independent of the tube's tessellation. */
function distanceToTrim(center: Triple, spine: readonly Vector3[]) {
  let distanceSq = Infinity;
  for (let index = 1; index < spine.length; index += 1) {
    const start = spine[index - 1];
    const end = spine[index];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    const lengthSq = dx * dx + dy * dy + dz * dz;
    const t = lengthSq > 0 ? Math.max(0, Math.min(1, (
      (center[0] - start.x) * dx + (center[1] - start.y) * dy + (center[2] - start.z) * dz
    ) / lengthSq)) : 0;
    distanceSq = Math.min(distanceSq,
      (center[0] - start.x - dx * t) ** 2
      + (center[1] - start.y - dy * t) ** 2
      + (center[2] - start.z - dz * t) ** 2);
  }
  return Math.sqrt(distanceSq);
}

/**
 * Votes measure sampled triangle area rather than vertex/triangle counts. A trim
 * can color only cells close to its spine and must cover a useful share of any
 * competing surface. No material receives an unconditional priority.
 */
function materialCandidate(sample: SampledCell, size: number): Candidate {
  const candidates = [...sample.candidates.values()];
  const surfaces = candidates.filter((candidate) => candidate.metadata.role === "surface");
  const surfaceWeight = surfaces.reduce((sum, candidate) => sum + candidate.weight, 0);
  const eligible = candidates.filter((candidate) => (
    candidate.metadata.role === "surface"
    || (candidate.trimDistance <= size * 0.43 && candidate.weight >= surfaceWeight * 0.18)
  ));
  // Standalone narrow ornaments still keep their declared material. An existing
  // broad surface wins when a trim touches only the outside corner of its cell.
  const choices = eligible.length ? eligible : candidates;
  const families = new Map<VoxelMaterial, { weight: number; owner: Candidate }>();
  for (const candidate of choices) {
    const family = families.get(candidate.metadata.voxelMaterial);
    if (!family) families.set(candidate.metadata.voxelMaterial, { weight: candidate.weight, owner: candidate });
    else {
      family.weight += candidate.weight;
      if (candidate.weight > family.owner.weight) family.owner = candidate;
    }
  }
  return [...families.values()].reduce((winner, family) => family.weight > winner.weight ? family : winner).owner;
}

/** Surface-only samples preserve openings: neither pass fills unoccupied cells. */
export function buildAgamemnonVoxels(
  options: AgamemnonVoxelOptions | AgamemnonVoxelProfile | number = "detailed",
): AgamemnonVoxelField {
  const uniform = typeof options === "number";
  const pitch = uniform ? options : AGAMEMNON_VOXEL_PITCH;
  if (!Number.isFinite(pitch) || pitch < 0.045 || pitch > 0.12) {
    throw new RangeError("Voxel pitch must be a finite value from 0.045 to 0.12");
  }
  const profile = uniform ? null : typeof options === "string" ? options : options.profile ?? "detailed";
  if (profile !== null && !(profile in AGAMEMNON_QUALITY_PROFILES)) throw new RangeError("Unknown Agamemnon quality profile");
  const quality = profile ? AGAMEMNON_QUALITY_PROFILES[profile] : null;
  const source = createAgamemnonModel();
  const coarse = new Map<string, SampledCell>();
  const children = new Map<string, Map<string, SampledCell>>();
  const targets = new Map<string, number>();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const na = new Vector3();
  const nb = new Vector3();
  const nc = new Vector3();
  const edgeA = new Vector3();
  const edgeB = new Vector3();
  const point = new Vector3();
  const normal = new Vector3();
  const normalMatrix = new Matrix3();
  const addSample = (
    map: Map<string, SampledCell>,
    size: number,
    metadata: AgamemnonMeshMetadata,
    weight: number,
    spine: readonly Vector3[],
  ) => {
    const cell: Triple = [Math.floor(point.x / size), Math.floor(point.y / size), Math.floor(point.z / size)];
    const key = keyFor(cell);
    let sample = map.get(key);
    if (!sample) {
      sample = {
        cell,
        center: [(cell[0] + 0.5) * size, (cell[1] + 0.5) * size, (cell[2] + 0.5) * size],
        candidates: new Map(),
        normals: [],
      };
      map.set(key, sample);
    }
    const candidate = sample.candidates.get(metadata);
    if (candidate) candidate.weight += weight;
    else sample.candidates.set(metadata, {
      metadata,
      weight,
      trimDistance: metadata.role === "trim" ? distanceToTrim(sample.center, spine) : 0,
    });
    const length = normal.length();
    if (length < 0.000001) return;
    const nx = normal.x / length;
    const ny = normal.y / length;
    const nz = normal.z / length;
    if (sample.normals.length < 8 && !sample.normals.some((candidateNormal) => (
      candidateNormal[0] * nx + candidateNormal[1] * ny + candidateNormal[2] * nz > 0.87
    ))) sample.normals.push([nx, ny, nz]);
  };
  const sampleSource = (size: number, refined: boolean) => {
    source.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const positions = object.geometry.getAttribute("position");
      const normals = object.geometry.getAttribute("normal");
      const index = object.geometry.index;
      const count = index?.count ?? positions.count;
      const metadata = agamemnonMeshMetadata(object);
      const spine = (metadata.centerline ?? []).map((coordinate) => new Vector3(...coordinate).applyMatrix4(object.matrixWorld));
      normalMatrix.getNormalMatrix(object.matrixWorld);
      for (let offset = 0; offset < count; offset += 3) {
        const ia = index ? index.getX(offset) : offset;
        const ib = index ? index.getX(offset + 1) : offset + 1;
        const ic = index ? index.getX(offset + 2) : offset + 2;
        a.fromBufferAttribute(positions, ia).applyMatrix4(object.matrixWorld);
        b.fromBufferAttribute(positions, ib).applyMatrix4(object.matrixWorld);
        c.fromBufferAttribute(positions, ic).applyMatrix4(object.matrixWorld);
        if (refined) {
          // A triangle can cross a refined parent even when its own declared
          // detail is coarse. Resample all such geometry at the child pitch.
          let intersects = false;
          const minX = Math.floor(Math.min(a.x, b.x, c.x) / pitch);
          const maxX = Math.floor(Math.max(a.x, b.x, c.x) / pitch);
          const minY = Math.floor(Math.min(a.y, b.y, c.y) / pitch);
          const maxY = Math.floor(Math.max(a.y, b.y, c.y) / pitch);
          const minZ = Math.floor(Math.min(a.z, b.z, c.z) / pitch);
          const maxZ = Math.floor(Math.max(a.z, b.z, c.z) / pitch);
          for (let y = minY; y <= maxY && !intersects; y += 1) {
            for (let x = minX; x <= maxX && !intersects; x += 1) {
              for (let z = minZ; z <= maxZ && !intersects; z += 1) intersects = targets.has(`${x},${y},${z}`);
            }
          }
          if (!intersects) continue;
        }
        na.fromBufferAttribute(normals, ia).applyMatrix3(normalMatrix);
        nb.fromBufferAttribute(normals, ib).applyMatrix3(normalMatrix);
        nc.fromBufferAttribute(normals, ic).applyMatrix3(normalMatrix);
        const area = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a)).length() / 2;
        if (!Number.isFinite(area) || area < 1e-12) continue;
        const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (size * 0.66)));
        const weight = area / ((steps + 1) * (steps + 2) / 2);
        for (let row = 0; row <= steps; row += 1) {
          const v = row / steps;
          for (let column = 0; column <= steps - row; column += 1) {
            const u = column / steps;
            const w = 1 - u - v;
            point.set(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v);
            normal.set(na.x * w + nb.x * u + nc.x * v, na.y * w + nb.y * u + nc.y * v, na.z * w + nb.z * u + nc.z * v);
            const parentKey = `${Math.floor(point.x / pitch)},${Math.floor(point.y / pitch)},${Math.floor(point.z / pitch)}`;
            if (refined) {
              if (!targets.has(parentKey)) continue;
              let parent = children.get(parentKey);
              if (!parent) {
                parent = new Map();
                children.set(parentKey, parent);
              }
              addSample(parent, size, metadata, weight, spine);
            } else {
              addSample(coarse, size, metadata, weight, spine);
              const rank = metadata.detail === null ? -1 : quality?.details.indexOf(metadata.detail) ?? -1;
              if (rank >= 0) targets.set(parentKey, Math.min(rank, targets.get(parentKey) ?? Infinity));
            }
          }
        }
      }
    });
  };
  let regions: readonly AgamemnonRegion[];
  try {
    source.updateMatrixWorld(true);
    regions = source.userData.detailRegions as readonly AgamemnonRegion[];
    sampleSource(pitch, false);
    if (targets.size) sampleSource(AGAMEMNON_FINE_VOXEL_PITCH, true);
  } finally {
    disposeSource(source);
  }
  const limit = quality?.limit ?? AGAMEMNON_VOXEL_LIMIT;
  if (coarse.size > limit) throw new RangeError("Agamemnon coarse voxel count exceeds its render budget");
  let count = coarse.size;
  const selected = new Set<string>();
  // Whole-parent substitutions are admitted in anatomical priority and stable
  // spatial order. Budget pressure never leaves a parent partly replaced.
  [...targets.keys()].sort((left, right) => (
    targets.get(left)! - targets.get(right)!
    || compareCells(coarse.get(left)!.cell, coarse.get(right)!.cell)
  )).forEach((key) => {
    const fine = children.get(key);
    if (!fine?.size || count + fine.size - 1 > limit) return;
    selected.add(key);
    count += fine.size - 1;
  });
  const voxels: AgamemnonVoxel[] = [];
  const append = (sample: SampledCell, parentKey: string, level: 0 | 1) => {
    const size = level ? AGAMEMNON_FINE_VOXEL_PITCH : pitch;
    const winner = materialCandidate(sample, size).metadata;
    const parentId = `p:${parentKey}`;
    const parentCell = coarse.get(parentKey)!.cell;
    const childId = level ? sample.cell.map((coordinate, axis) => coordinate - parentCell[axis] * 2).join(",") : null;
    voxels.push({
      id: level ? `${parentId}/c:${childId}` : parentId,
      parentId,
      cell: sample.cell,
      center: sample.center,
      size,
      level,
      area: size * size,
      material: winner.voxelMaterial,
      part: winner.part,
      detail: winner.detail,
      normals: sample.normals,
    });
  };
  [...coarse.entries()].sort((left, right) => compareCells(left[1].cell, right[1].cell)).forEach(([key, sample]) => {
    if (!selected.has(key)) append(sample, key, 0);
    else [...children.get(key)!.values()].sort((left, right) => compareCells(left.cell, right.cell)).forEach((child) => append(child, key, 1));
  });
  const bounds = new Box3();
  let totalArea = 0;
  for (const voxel of voxels) {
    bounds.expandByPoint(new Vector3(...voxel.center).addScalar(-voxel.size / 2));
    bounds.expandByPoint(new Vector3(...voxel.center).addScalar(voxel.size / 2));
    totalArea += voxel.area;
  }
  return { pitch, finePitch: quality ? AGAMEMNON_FINE_VOXEL_PITCH : null, profile: profile ?? "uniform", limit, voxels, bounds, regions, totalArea };
}

/** Pure accumulated visibility, independent of the renderer and any clock. */
export function revealAgamemnonVoxels(
  voxels: readonly AgamemnonVoxel[],
  visible: Set<number>,
  direction: Triple,
): number[] {
  if (visible.size === voxels.length) return [];
  const length = Math.hypot(...direction);
  if (!Number.isFinite(length) || length < 0.000001) return [];
  const horizontalLength = Math.hypot(direction[0], direction[2]);
  const view = direction.map((coordinate) => coordinate / length);
  const added: number[] = [];
  voxels.forEach((voxel, index) => {
    if (visible.has(index)) return;
    const discoverable = voxel.normals.some((normal) => {
      if (horizontalLength < 0.000001) return normal[1] * view[1] > 0.20;
      let nx = normal[0];
      let nz = normal[2];
      let projectedLength = Math.hypot(nx, nz);
      if (projectedLength < 0.10) {
        nx = voxel.center[0];
        nz = voxel.center[2];
        projectedLength = Math.hypot(nx, nz);
      }
      if (projectedLength < 0.000001) return direction[2] > 0;
      return (nx * direction[0] + nz * direction[2]) / (projectedLength * horizontalLength) > 0.20;
    });
    if (discoverable) {
      visible.add(index);
      added.push(index);
    }
  });
  return added;
}

function colorVariation(id: string, material: VoxelMaterial) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  const variation = (hash >>> 0) / 4294967295;
  const amplitude = material === "gold" ? 0.18 : material === "cloth" ? 0.09 : 0.06;
  return 1 - amplitude + variation * amplitude * 2;
}

/** Only newly discovered cubes are appended to compact instance buffers. */
export function createAgamemnonVoxelModel(
  profile: AgamemnonVoxelProfile = "detailed",
  preparedField?: AgamemnonVoxelField,
): AgamemnonVoxelModel {
  const field = preparedField ?? buildAgamemnonVoxels({ profile });
  if (field.profile !== profile || field.voxels.length > AGAMEMNON_QUALITY_PROFILES[profile].limit) {
    throw new RangeError("Prepared Agamemnon field does not match its quality profile");
  }
  const group = new Group();
  group.name = "Agamemnon pixel sculpture";
  const geometry = new BoxGeometry(1, 1, 1);
  const meshes = new Map<VoxelMaterial, InstancedMesh>();
  const materials: MeshStandardMaterial[] = [];
  const materialCounts = new Map<VoxelMaterial, number>();
  field.voxels.forEach((voxel) => materialCounts.set(voxel.material, (materialCounts.get(voxel.material) ?? 0) + 1));
  materialCounts.forEach((count, family) => {
    const tone = VOXEL_TONES[family];
    const material = new MeshStandardMaterial({ color: new Color(tone.color), metalness: tone.metalness, roughness: tone.roughness });
    material.name = `Pixel ${family}`;
    materials.push(material);
    const instances = new InstancedMesh(geometry, material, count);
    instances.instanceMatrix.setUsage(DynamicDrawUsage);
    instances.name = `${family} voxel instances`;
    instances.count = 0;
    instances.castShadow = true;
    instances.receiveShadow = true;
    instances.boundingBox = field.bounds.clone();
    instances.boundingSphere = field.bounds.getBoundingSphere(new Sphere());
    meshes.set(family, instances);
    group.add(instances);
  });
  const visible = new Set<number>();
  const matrix = new Matrix4();
  const color = new Color();
  let visibleArea = 0;
  let disposed = false;
  const revealFrom = (direction: Vector3): VoxelReveal => {
    const added = disposed ? [] : revealAgamemnonVoxels(field.voxels, visible, [direction.x, direction.y, direction.z]);
    const changed = new Map<InstancedMesh, number>();
    let addedArea = 0;
    for (const index of added) {
      const voxel = field.voxels[index];
      const instances = meshes.get(voxel.material)!;
      if (!changed.has(instances)) changed.set(instances, instances.count);
      matrix.makeScale(voxel.size * 0.92, voxel.size * 0.92, voxel.size * 0.92).setPosition(...voxel.center);
      instances.setMatrixAt(instances.count, matrix);
      color.setRGB(1, 1, 1).multiplyScalar(colorVariation(voxel.id, voxel.material));
      instances.setColorAt(instances.count, color);
      instances.count += 1;
      addedArea += voxel.area;
    }
    visibleArea += addedArea;
    if (visible.size === field.voxels.length) visibleArea = field.totalArea;
    changed.forEach((start, instances) => {
      instances.instanceMatrix.addUpdateRange(start * 16, (instances.count - start) * 16);
      instances.instanceMatrix.needsUpdate = true;
      instances.instanceColor!.setUsage(DynamicDrawUsage);
      instances.instanceColor!.addUpdateRange(start * 3, (instances.count - start) * 3);
      instances.instanceColor!.needsUpdate = true;
    });
    const coverage = visibleArea / field.totalArea;
    group.userData.visibleCount = visible.size;
    group.userData.visibleArea = visibleArea;
    group.userData.coverage = coverage;
    return { added: added.length, visible: visible.size, total: field.voxels.length, addedArea, visibleArea, totalArea: field.totalArea, coverage };
  };
  group.userData = {
    originalGeometry: true,
    frontAxis: "+Z",
    voxelPitch: field.pitch,
    fineVoxelPitch: field.finePitch,
    qualityProfile: profile,
    totalCount: field.voxels.length,
    totalArea: field.totalArea,
    detailRegions: field.regions,
    recipe: "Original dark commander sculpture, selectively refined volumetric surface cubes",
  };
  revealFrom(new Vector3(0, 0, 1));
  return {
    group,
    bounds: field.bounds,
    regions: field.regions,
    profile,
    totalCount: field.voxels.length,
    totalArea: field.totalArea,
    get visibleCount() { return visible.size; },
    get visibleArea() { return visibleArea; },
    revealFrom,
    dispose() {
      if (disposed) return;
      disposed = true;
      meshes.forEach((instances) => instances.dispose());
      geometry.dispose();
      materials.forEach((material) => material.dispose());
    },
  };
}
