import { Box3, Vector3 } from "three";
import {
  AGAMEMNON_DETAIL_IDS, AGAMEMNON_PART_IDS, AGAMEMNON_REGION_IDS, VOXEL_MATERIALS,
  type AgamemnonRegion,
} from "./agamemnon-3d-model";
import { AGAMEMNON_QUALITY_PROFILES, type AgamemnonVoxelField, type AgamemnonVoxel } from "./agamemnon-voxel-model";

export const AGAMEMNON_BUFFER_BYTE_LIMIT = 1024 * 1024;
const HEADER_BYTES = 32;
const REGION_BYTES = 56;
const RECORD_BYTES = 12;
const MAGIC = 0x32585641; // AVX2, little endian.

/** Generated once; normals are quantized only for angle-based discovery. */
export function encodeAgamemnonVoxelBuffer(field: AgamemnonVoxelField): ArrayBuffer {
  if (field.finePitch !== 0.03 || field.pitch !== 0.06 || field.profile === "uniform") throw new RangeError("Only fixed sculpture quality profiles can be delivered");
  const bytes = HEADER_BYTES + field.regions.length * REGION_BYTES
    + field.voxels.reduce((sum, voxel) => sum + RECORD_BYTES + voxel.normals.length * 3, 0);
  if (bytes > AGAMEMNON_BUFFER_BYTE_LIMIT) throw new RangeError("Agamemnon buffer exceeds its byte budget");
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, field.voxels.length, true);
  view.setUint8(8, field.profile === "compact" ? 0 : 1);
  view.setUint8(9, field.regions.length);
  view.setFloat64(16, field.pitch, true);
  view.setFloat64(24, field.finePitch, true);
  let offset = HEADER_BYTES;
  for (const region of field.regions) {
    view.setUint8(offset, AGAMEMNON_REGION_IDS.indexOf(region.id));
    [...region.min, ...region.max].forEach((value, axis) => view.setFloat64(offset + 8 + axis * 8, value, true));
    offset += REGION_BYTES;
  }
  for (const voxel of field.voxels) {
    voxel.cell.forEach((value, axis) => view.setInt16(offset + axis * 2, value, true));
    view.setUint8(offset + 6, voxel.level);
    view.setUint8(offset + 7, VOXEL_MATERIALS.indexOf(voxel.material));
    view.setUint8(offset + 8, AGAMEMNON_PART_IDS.indexOf(voxel.part));
    view.setUint8(offset + 9, voxel.detail ? AGAMEMNON_DETAIL_IDS.indexOf(voxel.detail) : 255);
    view.setUint8(offset + 10, voxel.normals.length);
    offset += RECORD_BYTES;
    for (const normal of voxel.normals) {
      normal.forEach((value, axis) => view.setInt8(offset + axis, Math.round(value * 127)));
      offset += 3;
    }
  }
  return buffer;
}

/** Fail closed on incomplete, out-of-budget, overlapping or malformed fields. */
export function decodeAgamemnonVoxelBuffer(buffer: ArrayBuffer): AgamemnonVoxelField {
  const invalid = () => { throw new RangeError("Invalid Agamemnon voxel buffer"); };
  if (buffer.byteLength < HEADER_BYTES || buffer.byteLength > AGAMEMNON_BUFFER_BYTE_LIMIT) invalid();
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) invalid();
  const count = view.getUint32(4, true);
  const profileId = view.getUint8(8);
  const regionCount = view.getUint8(9);
  const pitch = view.getFloat64(16, true);
  const finePitch = view.getFloat64(24, true);
  if (profileId > 1 || regionCount !== AGAMEMNON_REGION_IDS.length || pitch !== 0.06 || finePitch !== pitch / 2) invalid();
  const profile = profileId === 0 ? "compact" : "detailed";
  const limit = AGAMEMNON_QUALITY_PROFILES[profile].limit;
  if (count < 1 || count > limit || HEADER_BYTES + regionCount * REGION_BYTES + count * RECORD_BYTES > buffer.byteLength) invalid();
  let offset = HEADER_BYTES;
  const regions: AgamemnonRegion[] = [];
  const regionIds = new Set<string>();
  for (let index = 0; index < regionCount; index += 1) {
    const id = AGAMEMNON_REGION_IDS[view.getUint8(offset)];
    const values = Array.from({ length: 6 }, (_, axis) => view.getFloat64(offset + 8 + axis * 8, true));
    if (!id || regionIds.has(id) || !values.every(Number.isFinite) || values.some((value) => Math.abs(value) > 10)
      || values.slice(0, 3).some((value, axis) => value >= values[axis + 3])) invalid();
    regionIds.add(id);
    regions.push({ id, label: id === "swordHand" ? "Sword hand" : id === "helmet" ? "Helmet" : "Shield",
      min: [values[0], values[1], values[2]], max: [values[3], values[4], values[5]] });
    offset += REGION_BYTES;
  }
  const voxels: AgamemnonVoxel[] = [];
  const ids = new Set<string>();
  const coarse = new Set<string>();
  const parents = new Set<string>();
  const bounds = new Box3();
  let totalArea = 0;
  for (let index = 0; index < count; index += 1) {
    if (offset + RECORD_BYTES > buffer.byteLength) invalid();
    const cell = [view.getInt16(offset, true), view.getInt16(offset + 2, true), view.getInt16(offset + 4, true)] as const;
    const level = view.getUint8(offset + 6);
    const material = VOXEL_MATERIALS[view.getUint8(offset + 7)];
    const part = AGAMEMNON_PART_IDS[view.getUint8(offset + 8)];
    const detailId = view.getUint8(offset + 9);
    const detail = detailId === 255 ? null : AGAMEMNON_DETAIL_IDS[detailId];
    const normalCount = view.getUint8(offset + 10);
    offset += RECORD_BYTES;
    if (level > 1 || !material || !part || detail === undefined || normalCount < 1 || normalCount > 8
      || cell.some((value) => Math.abs(value) > 512) || offset + normalCount * 3 > buffer.byteLength) invalid();
    const normals: [number, number, number][] = [];
    for (let normal = 0; normal < normalCount; normal += 1) {
      const x = view.getInt8(offset) / 127;
      const y = view.getInt8(offset + 1) / 127;
      const z = view.getInt8(offset + 2) / 127;
      const length = Math.hypot(x, y, z);
      if (length < 0.98 || length > 1.02) invalid();
      normals.push([x / length, y / length, z / length]);
      offset += 3;
    }
    const size = level === 0 ? pitch : finePitch;
    const center = cell.map((value) => (value + 0.5) * size) as [number, number, number];
    const parent = level === 0 ? cell : cell.map((value) => Math.floor(value / 2));
    const parentId = `p:${parent.join(",")}`;
    const id = level === 0 ? parentId : `${parentId}/c:${cell.map((value, axis) => value - parent[axis] * 2).join(",")}`;
    if (ids.has(id)) invalid();
    ids.add(id);
    if (level === 0) coarse.add(parentId);
    else parents.add(parentId);
    const area = size * size;
    totalArea += area;
    voxels.push({ cell, center, level: level as 0 | 1, size, id, parentId, material, part, detail, normals, area });
    bounds.expandByPoint(new Vector3(...center).addScalar(-size / 2));
    bounds.expandByPoint(new Vector3(...center).addScalar(size / 2));
  }
  if (offset !== buffer.byteLength || [...parents].some((id) => coarse.has(id))) invalid();
  return { pitch, finePitch, profile, limit, voxels, bounds, totalArea, regions };
}
