/**
 * Conservative surface sampling against the full static mesh. Each patch keeps
 * up to eight real triangle centroids spanning position and face direction.
 * A patch is found only when a sample is front-facing, inside the camera crop,
 * and unobstructed by the complete mesh, including undiscovered geometry.
 * Small exposed slivers between samples can remain undiscovered; the native
 * complete control exposes those too. MASK materials occlude conservatively.
 */
import { DoubleSide, Matrix4, Mesh, type Object3D, type PerspectiveCamera, Vector3 } from "three";
import { PATCH_ATTRIBUTE } from "./agamemnon-scene";
import type { PatchDiscoveryState } from "./agamemnon-discovery";

export type SurfaceSample = { readonly patch: number; readonly point: readonly number[]; readonly normal: readonly number[]; readonly twoSided: boolean };
export type CameraCrop = { left: number; right: number; bottom: number; top: number };
const FULL_CROP: CameraCrop = { left: -1, right: 1, bottom: -1, top: 1 };
type Node = { min: number[]; max: number[]; left?: Node; right?: Node; triangles?: number[] };

export class PatchVisibility {
  readonly samples: readonly SurfaceSample[];
  readonly triangleCount: number;
  readonly geometryBytes: number;
  queries = 0;
  private readonly bvh: Node;
  private readonly epsilon: number;
  private lastCamera = "";
  private readonly projection = new Matrix4();

  constructor(private readonly positions: Float32Array, samples: readonly SurfaceSample[]) {
    this.samples = samples;
    this.triangleCount = positions.length / 9;
    this.geometryBytes = positions.byteLength;
    this.bvh = this.build(Array.from({ length: this.triangleCount }, (_, index) => index));
    this.epsilon = Math.max(1e-7, Math.hypot(...this.bvh.max.map((value, axis) => value - this.bvh.min[axis])) * 1e-5);
  }

  private build(triangles: number[]): Node {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const triangle of triangles) for (let corner = 0; corner < 3; corner += 1) for (let axis = 0; axis < 3; axis += 1) {
      const value = this.positions[triangle * 9 + corner * 3 + axis];
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
    if (triangles.length <= 12) return { min, max, triangles };
    const axis = max.map((value, index) => value - min[index]).reduce((best, value, index, spans) => value > spans[best] ? index : best, 0);
    const center = (triangle: number) => this.positions[triangle * 9 + axis] + this.positions[triangle * 9 + axis + 3] + this.positions[triangle * 9 + axis + 6];
    triangles.sort((a, b) => center(a) - center(b));
    const middle = Math.floor(triangles.length / 2);
    return { min, max, left: this.build(triangles.slice(0, middle)), right: this.build(triangles.slice(middle)) };
  }

  /** Segment hits use both sides: an unseen shell still blocks a surface behind it. */
  private occluded(node: Node, origin: readonly number[], direction: readonly number[], distance: number): boolean {
    let near = this.epsilon;
    let far = distance - this.epsilon;
    for (let axis = 0; axis < 3; axis += 1) {
      if (Math.abs(direction[axis]) < 1e-12) {
        if (origin[axis] < node.min[axis] || origin[axis] > node.max[axis]) return false;
      } else {
        const a = (node.min[axis] - origin[axis]) / direction[axis];
        const b = (node.max[axis] - origin[axis]) / direction[axis];
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
        if (near > far) return false;
      }
    }
    if (!node.triangles) return this.occluded(node.left!, origin, direction, distance) || this.occluded(node.right!, origin, direction, distance);
    const p = this.positions;
    for (const triangle of node.triangles) {
      const i = triangle * 9;
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
      const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
      const hx = direction[1] * bz - direction[2] * by, hy = direction[2] * bx - direction[0] * bz, hz = direction[0] * by - direction[1] * bx;
      const determinant = ax * hx + ay * hy + az * hz;
      if (Math.abs(determinant) < 1e-12) continue;
      const inverse = 1 / determinant;
      const sx = origin[0] - p[i], sy = origin[1] - p[i + 1], sz = origin[2] - p[i + 2];
      const u = inverse * (sx * hx + sy * hy + sz * hz);
      if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
      const v = inverse * (direction[0] * qx + direction[1] * qy + direction[2] * qz);
      if (v < 0 || u + v > 1) continue;
      const hit = inverse * (bx * qx + by * qy + bz * qz);
      if (hit > this.epsilon && hit < distance - this.epsilon) return true;
    }
    return false;
  }

  discover(camera: PerspectiveCamera, state: PatchDiscoveryState, crop: CameraCrop = FULL_CROP): boolean {
    if (state.complete) return false;
    camera.updateMatrixWorld();
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const origin = camera.getWorldPosition(new Vector3()).toArray();
    const key = [...origin, ...this.projection.elements, crop.left, crop.right, crop.bottom, crop.top].map((value) => value.toFixed(7)).join(",");
    if (key === this.lastCamera) return false;
    this.lastCamera = key;
    this.queries += 1;
    const found = new Set<number>();
    const matrix = this.projection.elements;
    for (const sample of this.samples) {
      if (state.mask[sample.patch] || found.has(sample.patch)) continue;
      const [x, y, z] = sample.point;
      const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
      if (w <= 0) continue;
      const screenX = (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w;
      const screenY = (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w;
      const screenZ = (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / w;
      if (screenX < crop.left || screenX > crop.right || screenY < crop.bottom || screenY > crop.top || screenZ < -1 || screenZ > 1) continue;
      const direction = [x - origin[0], y - origin[1], z - origin[2]];
      const distance = Math.hypot(...direction);
      const facing = -(direction[0] * sample.normal[0] + direction[1] * sample.normal[1] + direction[2] * sample.normal[2]) / distance;
      if ((sample.twoSided ? Math.abs(facing) : facing) <= 0.02) continue;
      for (let axis = 0; axis < 3; axis += 1) direction[axis] /= distance;
      if (!this.occluded(this.bvh, origin, direction, distance)) found.add(sample.patch);
    }
    return state.reveal(found);
  }
}

/** Bake static node transforms once; discovery never scans geometry each frame. */
export function preparePatchVisibility(root: Object3D): PatchVisibility {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
  const count = meshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position").count), 0);
  const positions = new Float32Array(count * 3);
  const candidates = new Map<number, (SurfaceSample & { area: number })[]>();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3(), edge = new Vector3();
  let offset = 0;
  for (const mesh of meshes) {
    const geometry = mesh.geometry, vertices = geometry.getAttribute("position"), patches = geometry.getAttribute(PATCH_ATTRIBUTE);
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const total = geometry.index?.count ?? vertices.count;
    const orientation = mesh.matrixWorld.determinant() < 0 ? -1 : 1;
    for (let i = 0; i < total; i += 3) {
      const indices = [0, 1, 2].map((corner) => geometry.index?.getX(i + corner) ?? i + corner);
      a.fromBufferAttribute(vertices, indices[0]).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(vertices, indices[1]).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(vertices, indices[2]).applyMatrix4(mesh.matrixWorld);
      positions.set([...a.toArray(), ...b.toArray(), ...c.toArray()], offset);
      offset += 9;
      normal.subVectors(b, a).cross(edge.subVectors(c, a));
      const area = normal.length() / 2;
      if (area < 1e-12) continue;
      normal.normalize().multiplyScalar(orientation);
      const patch = patches.getX(indices[0]);
      const list = candidates.get(patch) ?? [];
      list.push({ patch, point: a.clone().add(b).add(c).multiplyScalar(1 / 3).toArray(), normal: normal.toArray(), twoSided: material.side === DoubleSide, area });
      candidates.set(patch, list);
    }
  }
  const samples: SurfaceSample[] = [];
  for (const list of candidates.values()) {
    list.sort((a, b) => b.area - a.area);
    const selected = [list[0]];
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const sample of list) for (let axis = 0; axis < 3; axis += 1) { min[axis] = Math.min(min[axis], sample.point[axis]); max[axis] = Math.max(max[axis], sample.point[axis]); }
    const scale = Math.max(1e-10, max.reduce((sum, value, axis) => sum + (value - min[axis]) ** 2, 0));
    const nearest = new Float64Array(list.length).fill(Infinity);
    let newest = 0;
    while (selected.length < Math.min(8, list.length)) {
      nearest[newest] = -1;
      const latest = list[newest];
      let best = -1, score = -1;
      for (let i = 0; i < list.length; i += 1) {
        if (nearest[i] < 0) continue;
        let distance = 0;
        for (let axis = 0; axis < 3; axis += 1) distance += (list[i].point[axis] - latest.point[axis]) ** 2 / scale + (list[i].normal[axis] - latest.normal[axis]) ** 2;
        nearest[i] = Math.min(nearest[i], distance);
        if (nearest[i] > score) { score = nearest[i]; best = i; }
      }
      newest = best;
      selected.push(list[best]);
    }
    samples.push(...selected);
  }
  return new PatchVisibility(positions, samples);
}
