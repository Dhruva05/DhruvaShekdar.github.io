import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AGAMEMNON_BUFFER_BYTE_LIMIT, decodeAgamemnonVoxelBuffer, encodeAgamemnonVoxelBuffer } from "./agamemnon-voxel-buffer";
import { AGAMEMNON_QUALITY_PROFILES, buildAgamemnonVoxels, revealAgamemnonVoxels, type AgamemnonVoxelProfile } from "./agamemnon-voxel-model";

const load = (profile: AgamemnonVoxelProfile) => Uint8Array.from(readFileSync(path.join(process.cwd(), "public/fields", `agamemnon-${profile}.bin`))).buffer;

describe("precomputed Agamemnon delivery fields", () => {
  it.each(["compact", "detailed"] as const)("delivers a bounded complete %s sculpture without runtime sampling", (profile) => {
    const buffer = load(profile);
    const field = decodeAgamemnonVoxelBuffer(buffer);
    expect(buffer.byteLength).toBeLessThanOrEqual(AGAMEMNON_BUFFER_BYTE_LIMIT);
    expect(field.profile).toBe(profile);
    expect(field.voxels.length).toBeLessThanOrEqual(AGAMEMNON_QUALITY_PROFILES[profile].limit);
    expect(new Uint8Array(encodeAgamemnonVoxelBuffer(buildAgamemnonVoxels({ profile })))).toEqual(new Uint8Array(buffer));
    expect(field.voxels.some((voxel) => voxel.level === 0)).toBe(true);
    expect(field.voxels.some((voxel) => voxel.level === 1)).toBe(true);
    expect(field.regions.map((region) => region.id).sort()).toEqual(["helmet", "shield", "swordHand"]);
    const seen = new Set<number>();
    for (let phase = 0; phase < 48; phase += 1) {
      const angle = phase * Math.PI / 24;
      revealAgamemnonVoxels(field.voxels, seen, [Math.sin(angle), 0, Math.cos(angle)]);
    }
    expect(seen.size).toBe(field.voxels.length);
    const decoded = decodeAgamemnonVoxelBuffer(encodeAgamemnonVoxelBuffer(field));
    expect(decoded.voxels.map(({ id, parentId, cell, center, material, detail }) => ({ id, parentId, cell, center, material, detail })))
      .toEqual(field.voxels.map(({ id, parentId, cell, center, material, detail }) => ({ id, parentId, cell, center, material, detail })));
    expect(decoded.totalArea).toBe(field.totalArea);
  });

  it("keeps both lazy profiles inside the combined delivery budget", () => {
    expect(load("compact").byteLength + load("detailed").byteLength).toBeLessThanOrEqual(1536 * 1024);
  });

  it("rejects truncation, invalid headers, excessive counts, bad levels and missing discovery normals", () => {
    const source = load("compact");
    expect(() => decodeAgamemnonVoxelBuffer(source.slice(0, source.byteLength - 1))).toThrow(RangeError);
    for (const mutate of [
      (view: DataView) => view.setUint32(0, 0, true),
      (view: DataView) => view.setUint32(4, 18001, true),
      (view: DataView) => view.setUint8(8, 2),
      (view: DataView) => view.setFloat64(24, Number.NaN, true),
      (view: DataView) => view.setUint8(32 + 3 * 56 + 6, 2),
      (view: DataView) => view.setUint8(32 + 3 * 56 + 10, 0),
    ]) {
      const corrupt = source.slice(0);
      mutate(new DataView(corrupt));
      expect(() => decodeAgamemnonVoxelBuffer(corrupt)).toThrow(RangeError);
    }
  });

  it("rejects duplicated spatial cells and overlapping parent/child deliveries", () => {
    const field = decodeAgamemnonVoxelBuffer(load("compact"));
    const child = field.voxels.find((voxel) => voxel.level === 1)!;
    const duplicate = encodeAgamemnonVoxelBuffer({ ...field, voxels: [child, child] });
    expect(() => decodeAgamemnonVoxelBuffer(duplicate)).toThrow(RangeError);
    const cell = child.cell.map((value) => Math.floor(value / 2)) as [number, number, number];
    const parent = { ...child, cell, level: 0 as const, size: field.pitch, area: field.pitch ** 2,
      center: cell.map((value) => (value + 0.5) * field.pitch) as [number, number, number], id: child.parentId };
    const overlap = encodeAgamemnonVoxelBuffer({ ...field, voxels: [child, parent] });
    expect(() => decodeAgamemnonVoxelBuffer(overlap)).toThrow(RangeError);
  });
});
