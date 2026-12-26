import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import * as sourceModel from "./agamemnon-3d-model";
import { AGAMEMNON_PART_IDS, agamemnonMeshMetadata, createAgamemnonModel } from "./agamemnon-3d-model";
import {
  AGAMEMNON_QUALITY_PROFILES,
  AGAMEMNON_VOXEL_LIMIT,
  buildAgamemnonVoxels,
  createAgamemnonVoxelModel,
  revealAgamemnonVoxels,
} from "./agamemnon-voxel-model";

const field = buildAgamemnonVoxels();
const compact = buildAgamemnonVoxels({ profile: "compact" });

describe("Agamemnon volumetric pixel sculpture", () => {
  it("samples a deterministic finite 3D surface grid within the cube budget", () => {
    expect(field.voxels.length).toBeGreaterThan(2000);
    expect(field.voxels.length).toBeLessThanOrEqual(AGAMEMNON_VOXEL_LIMIT);
    expect(new Set(field.voxels.map((voxel) => voxel.id)).size).toBe(field.voxels.length);
    expect(field.voxels.every((voxel) => voxel.center.every(Number.isFinite) && voxel.cell.every(Number.isInteger))).toBe(true);
    expect(field.voxels.every((voxel) => voxel.normals.length > 0 && voxel.normals.every((normal) => normal.every(Number.isFinite)))).toBe(true);
    expect(field.bounds.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(field.bounds.max.y).toBeGreaterThan(4.7);
    expect(field.bounds.max.z - field.bounds.min.z).toBeGreaterThan(1);
    expect(buildAgamemnonVoxels().voxels).toEqual(field.voxels);
  });

  it("bounds both fixed profiles and keeps broad cloth coarse", () => {
    for (const sampled of [compact, field]) {
      expect(sampled.voxels.length).toBeLessThanOrEqual(sampled.limit);
      expect(sampled.limit).toBe(AGAMEMNON_QUALITY_PROFILES[sampled.profile as "compact" | "detailed"].limit);
      expect(new Set(sampled.voxels.map((voxel) => voxel.size))).toEqual(new Set([0.06, 0.03]));
      expect(sampled.voxels.filter((voxel) => voxel.part === "helmet" && voxel.level === 1).length).toBeGreaterThan(1000);
      expect(sampled.voxels.filter((voxel) => voxel.part === "cape" && voxel.level === 0).length).toBeGreaterThan(1000);
      expect(sampled.totalArea).toBeCloseTo(sampled.voxels.reduce((sum, voxel) => sum + voxel.size ** 2, 0), 9);
    }
    expect(field.voxels.length).toBeGreaterThan(compact.voxels.length);
    const uniform = buildAgamemnonVoxels(0.06);
    expect(uniform.profile).toBe("uniform");
    expect(uniform.voxels.every((voxel) => voxel.level === 0 && voxel.size === 0.06)).toBe(true);
    expect(() => buildAgamemnonVoxels(0.03)).toThrow(RangeError);
  });

  it("replaces complete aligned parents without coarse/fine overlap", () => {
    for (const sampled of [compact, field]) {
      const occupied = new Set<string>();
      const parentLevels = new Map<string, number>();
      for (const voxel of sampled.voxels) {
        const previous = parentLevels.get(voxel.parentId);
        if (previous !== undefined) expect(previous).toBe(voxel.level);
        parentLevels.set(voxel.parentId, voxel.level);
        const parent = voxel.cell.map((coordinate) => voxel.level ? Math.floor(coordinate / 2) : coordinate);
        expect(voxel.parentId).toBe(`p:${parent.join(",")}`);
        if (voxel.level) expect(voxel.id).toBe(`${voxel.parentId}/c:${voxel.cell.map((coordinate, axis) => coordinate - parent[axis] * 2).join(",")}`);
        else expect(voxel.id).toBe(voxel.parentId);
        const keys = voxel.level ? [voxel.cell.join(",")] : Array.from({ length: 8 }, (_, child) => (
          [voxel.cell[0] * 2 + (child & 1), voxel.cell[1] * 2 + ((child >> 1) & 1), voxel.cell[2] * 2 + ((child >> 2) & 1)].join(",")
        ));
        for (const key of keys) {
          expect(occupied.has(key)).toBe(false);
          occupied.add(key);
        }
      }
    }
  });

  it("resamples ordinary surfaces crossing a detailed parent while preserving an opening", () => {
    const source = new Group();
    const add = (geometry: BoxGeometry | PlaneGeometry, x: number, z: number, detail: "helmet" | null, material: "armor" | "blade") => {
      const mesh = new Mesh(geometry, new MeshStandardMaterial());
      mesh.position.set(x, 1.035, z);
      mesh.userData = { part: "helmet", detail, voxelMaterial: material, role: "surface" };
      source.add(mesh);
      return mesh;
    };
    // An aligned 0.06-wide aperture separates the two guards. Their surrounding
    // detailed parents also intersect an otherwise coarse blade-family panel.
    add(new BoxGeometry(0.06, 0.09, 0.015), -0.061, 0.018, "helmet", "armor");
    add(new BoxGeometry(0.06, 0.09, 0.015), 0.061, 0.018, "helmet", "armor");
    add(new PlaneGeometry(0.015, 0.06), -0.051, 0.046, null, "blade");
    source.userData.detailRegions = [];
    const mock = vi.spyOn(sourceModel, "createAgamemnonModel").mockReturnValueOnce(source);
    try {
      const sampled = buildAgamemnonVoxels("compact");
      expect(sampled.voxels.some((voxel) => voxel.level === 1 && voxel.material === "blade" && voxel.detail === null)).toBe(true);
      expect(sampled.voxels.some((voxel) => Math.abs(voxel.center[0]) < 0.02 && voxel.center[1] > 1 && voxel.center[1] < 1.07)).toBe(false);
      expect(sampled.voxels.every((voxel) => voxel.level === 1)).toBe(true);
    } finally {
      mock.mockRestore();
    }
  });

  it("keeps both helmet eye apertures empty in front of the recessed face", () => {
    for (const sampled of [compact, field]) {
      for (const x of [-0.195, -0.165, 0.165, 0.195]) {
        const ray = sampled.voxels.filter((voxel) => (
          Math.abs(voxel.center[0] - x) < voxel.size / 2
          && Math.abs(voxel.center[1] - 3.945) < voxel.size / 2
          && voxel.center[2] > 0.15
        ));
        expect(ray.length).toBeGreaterThan(0);
        expect(ray.every((voxel) => voxel.center[2] + voxel.size / 2 < 0.27)).toBe(true);
        expect(ray.some((voxel) => voxel.material === "cavity")).toBe(true);
      }
    }
  });

  it("does not let a densely tessellated narrow gold trim repaint broad armor", () => {
    const source = new Group();
    const armor = new Mesh(new PlaneGeometry(0.24, 0.18), new MeshStandardMaterial());
    armor.position.set(0, 1.05, 0.012);
    armor.userData = { part: "cuirass", detail: null, voxelMaterial: "armor", role: "surface" };
    const trim = new Mesh(new BoxGeometry(0.24, 0.012, 0.012, 48, 2, 2), new MeshStandardMaterial());
    trim.position.set(0, 1.05, 0.014);
    trim.userData = {
      part: "cuirass", detail: null, voxelMaterial: "gold", role: "trim",
      centerline: [[-0.12, 0, 0], [0.12, 0, 0]],
    };
    source.add(armor, trim);
    source.userData.detailRegions = [];
    const mock = vi.spyOn(sourceModel, "createAgamemnonModel").mockReturnValueOnce(source);
    try {
      const sampled = buildAgamemnonVoxels(0.06);
      const gold = sampled.voxels.filter((voxel) => voxel.material === "gold");
      expect(gold.length).toBeLessThan(sampled.voxels.length * 0.20);
      expect(gold.every((voxel) => Math.abs(voxel.center[1] - 1.05) <= voxel.size * 0.43)).toBe(true);
      expect(sampled.voxels.filter((voxel) => voxel.material === "armor").length).toBeGreaterThan(sampled.voxels.length * 0.80);
    } finally {
      mock.mockRestore();
    }
  });

  it("begins as a partial front surface and builds additional sides and back without forgetting", () => {
    const seen = new Set<number>();
    const front = revealAgamemnonVoxels(field.voxels, seen, [0, 0, 1]);
    expect(front.length).toBeGreaterThan(field.voxels.length * 0.25);
    expect(front.length).toBeLessThan(field.voxels.length * 0.85);
    const side = revealAgamemnonVoxels(field.voxels, seen, [1, 0, 0]);
    expect(side.length).toBeGreaterThan(0);
    const back = revealAgamemnonVoxels(field.voxels, seen, [0, 0, -1]);
    expect(back.length).toBeGreaterThan(0);
    expect(front.every((index) => seen.has(index))).toBe(true);
    const count = seen.size;
    expect(revealAgamemnonVoxels(field.voxels, seen, [0, 0, 1])).toEqual([]);
    expect(seen.size).toBe(count);
    expect(revealAgamemnonVoxels(field.voxels, seen, [0, 0, 0])).toEqual([]);
  });

  it("lets every sampled cell be discovered during a complete horizontal orbit", () => {
    const seen = new Set<number>();
    for (let step = 0; step < 32; step += 1) {
      const angle = step / 32 * Math.PI * 2;
      revealAgamemnonVoxels(field.voxels, seen, [Math.sin(angle), 0, Math.cos(angle)]);
    }
    expect(seen.size).toBe(field.voxels.length);
  });

  it("attributes every cell to a declared source part and family", () => {
    const declared = new Set<string>();
    const materials = new Set<MeshStandardMaterial>();
    const model = createAgamemnonModel();
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const metadata = agamemnonMeshMetadata(object);
      declared.add(`${metadata.part}|${metadata.voxelMaterial}`);
      object.geometry.dispose();
      materials.add(object.material as MeshStandardMaterial);
    });
    materials.forEach((material) => material.dispose());
    const parts = new Set(field.voxels.map((voxel) => voxel.part));
    expect([...parts].sort()).toEqual([...AGAMEMNON_PART_IDS].sort());
    // A cell's family and owner come from one declaring mesh, never a name guess.
    expect(field.voxels.every((voxel) => declared.has(`${voxel.part}|${voxel.material}`))).toBe(true);
  });

  it("retains localized gold detail and a predominantly dark sculpture", () => {
    const counts = new Map<string, number>();
    field.voxels.forEach((voxel) => counts.set(voxel.material, (counts.get(voxel.material) ?? 0) + 1));
    expect(counts.get("gold")).toBeGreaterThan(100);
    expect(counts.get("gold")).toBeLessThan(field.voxels.length * 0.30);
    expect((counts.get("armor") ?? 0) + (counts.get("cloth") ?? 0)).toBeGreaterThan(field.voxels.length * 0.55);
    expect(counts.get("blade")).toBeGreaterThan(10);
    expect(counts.get("lining")).toBeGreaterThan(0);
    const area = (material: string) => field.voxels.filter((voxel) => voxel.material === material).reduce((sum, voxel) => sum + voxel.area, 0);
    expect(area("gold") / field.totalArea).toBeLessThan(0.10);
    expect((area("armor") + area("cloth")) / field.totalArea).toBeGreaterThan(0.55);
  });

  it("draws only compact revealed instance buffers and disposes idempotently", () => {
    const sculpture = createAgamemnonVoxelModel("detailed", field);
    const parts = sculpture.group.children as InstancedMesh[];
    expect(parts.length).toBeLessThanOrEqual(7);
    expect(parts.every((mesh) => mesh.isInstancedMesh)).toBe(true);
    expect(new Set(parts.map((mesh) => mesh.geometry)).size).toBe(1);
    expect((parts[0].geometry as BoxGeometry).parameters.width).toBe(1);
    expect(parts.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(sculpture.visibleCount);
    expect(sculpture.visibleCount).toBeLessThan(sculpture.totalCount);
    const armor = parts.find((mesh) => mesh.name.startsWith("armor"))!.material as MeshStandardMaterial;
    const gold = parts.find((mesh) => mesh.name.startsWith("gold"))!.material as MeshStandardMaterial;
    expect(armor.color.r + armor.color.g + armor.color.b).toBeLessThan(gold.color.r + gold.color.g + gold.color.b);
    expect(sculpture.revealFrom(new Vector3(1, 0, 0)).added).toBeGreaterThan(0);
    expect(parts.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(sculpture.visibleCount);
    const versions = parts.map((mesh) => mesh.instanceMatrix.version);
    const colorVersions = parts.map((mesh) => mesh.instanceColor?.version);
    expect(sculpture.revealFrom(new Vector3(1, 0, 0)).added).toBe(0);
    expect(parts.map((mesh) => mesh.instanceMatrix.version)).toEqual(versions);
    expect(parts.map((mesh) => mesh.instanceColor?.version)).toEqual(colorVersions);
    const matrix = new Matrix4();
    const scales = new Set<number>();
    parts.forEach((mesh) => {
      for (let index = 0; index < mesh.count; index += 1) {
        mesh.getMatrixAt(index, matrix);
        scales.add(Number(matrix.elements[0].toFixed(4)));
      }
    });
    expect(scales).toEqual(new Set([0.0552, 0.0276]));
    const geometryDispose = vi.spyOn(parts[0].geometry, "dispose");
    sculpture.dispose();
    sculpture.dispose();
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(sculpture.revealFrom(new Vector3(0, 0, -1)).added).toBe(0);
  });

  it("reports area-weighted construction and completes without changing profile or buffers at repeated angles", () => {
    const sculpture = createAgamemnonVoxelModel("compact", compact);
    const result = sculpture.revealFrom(new Vector3(1, 0, 0));
    expect(result.coverage).toBeCloseTo(result.visibleArea / result.totalArea, 12);
    expect(Math.abs(result.coverage - result.visible / result.total)).toBeGreaterThan(0.005);
    let latest = result;
    for (let step = 0; step < 32; step += 1) {
      const angle = step / 32 * Math.PI * 2;
      latest = sculpture.revealFrom(new Vector3(Math.sin(angle), 0, Math.cos(angle)));
    }
    expect(latest.coverage).toBe(1);
    expect(latest.visibleArea).toBe(latest.totalArea);
    expect(latest.visible).toBe(latest.total);
    expect(sculpture.profile).toBe("compact");
    expect(sculpture.totalCount).toBe(compact.voxels.length);
    expect(sculpture.regions).toEqual(compact.regions);
    expect(sculpture.revealFrom(new Vector3(0, 0, 1)).addedArea).toBe(0);
    sculpture.dispose();
    expect(() => createAgamemnonVoxelModel("compact", field)).toThrow(RangeError);
  });
});
