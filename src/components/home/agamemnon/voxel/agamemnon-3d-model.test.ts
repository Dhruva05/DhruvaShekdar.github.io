import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, TubeGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import {
  AGAMEMNON_DETAIL_IDS,
  AGAMEMNON_PART_IDS,
  AGAMEMNON_REGION_IDS,
  agamemnonMeshMetadata,
  createAgamemnonModel,
  type AgamemnonDetailId,
  type AgamemnonMeshMetadata,
  type AgamemnonPartId,
  type AgamemnonRegion,
} from "./agamemnon-3d-model";

function meshes(model: Group): Mesh[] {
  const result: Mesh[] = [];
  model.traverse((object) => {
    if (object instanceof Mesh) result.push(object);
  });
  return result;
}

function dispose(model: Group) {
  const materials = new Set<MeshStandardMaterial>();
  for (const object of meshes(model)) {
    object.geometry.dispose();
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach((material) => materials.add(material as MeshStandardMaterial));
  }
  materials.forEach((material) => material.dispose());
}

/** Name of the nearest ancestor group directly below `ancestor`, or below a nested limb group. */
function ownerGroup(object: Mesh, model: Group): string {
  let group = object.parent!;
  while (group.parent && group.parent !== model && group.parent.name !== "Attached armored arms and legs") group = group.parent;
  return group.name;
}

const GROUP_PARTS: Record<string, AgamemnonPartId> = {
  "Folded dark cape": "cape",
  "Blackened muscular cuirass": "cuirass",
  "Crested closed helmet": "helmet",
  "Sword arm": "swordArm",
  "Shield arm": "shieldArm",
  "Right leg": "rightLeg",
  "Left leg": "leftLeg",
  "Layered armored tassets": "skirt",
  "Round domed command shield": "shield",
  "Lowered leaf blade sword": "sword",
};

const DETAIL_PARTS: Record<AgamemnonDetailId, AgamemnonPartId> = {
  helmet: "helmet",
  swordHand: "swordArm",
  shieldHand: "shieldArm",
  clasps: "cuirass",
  swordHilt: "sword",
  shieldBoss: "shield",
  shieldReverse: "shield",
};

const REGION_MEMBERS: Record<AgamemnonRegion["id"], (metadata: AgamemnonMeshMetadata) => boolean> = {
  helmet: (metadata) => metadata.part === "helmet",
  swordHand: (metadata) => metadata.detail === "swordHand",
  shield: (metadata) => metadata.part === "shield",
};

describe("original Agamemnon sculpture", () => {
  it("has finite, illuminated geometry and indices within their vertex buffers", () => {
    const model = createAgamemnonModel();
    for (const object of meshes(model)) {
      const positions = object.geometry.getAttribute("position");
      const normals = object.geometry.getAttribute("normal");
      expect(positions.count).toBeGreaterThan(3);
      expect(normals.count).toBe(positions.count);
      expect(Array.from(positions.array).every(Number.isFinite)).toBe(true);
      expect(Array.from(normals.array).every(Number.isFinite)).toBe(true);
      if (object.geometry.index) {
        expect(Array.from(object.geometry.index.array).every((index) => index >= 0 && index < positions.count)).toBe(true);
      }
      const material = object.material as MeshStandardMaterial;
      expect(material.isMeshStandardMaterial).toBe(true);
      expect(Number.isFinite(material.roughness) && Number.isFinite(material.metalness)).toBe(true);
      expect(material.map).toBeNull();
      expect(material.normalMap).toBeNull();
    }
    dispose(model);
  });

  it("provides front, side, and rear volume with coherent standing proportions", () => {
    const model = createAgamemnonModel();
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.015);
    expect(size.y).toBeGreaterThan(4.6);
    expect(size.y).toBeLessThan(5);
    expect(size.x).toBeGreaterThan(1.6);
    expect(size.x).toBeLessThan(3);
    expect(size.z).toBeGreaterThan(0.9);
    expect(size.z).toBeLessThan(2);
    for (const name of ["Crested closed helmet", "Blackened muscular cuirass", "Folded dark cape", "Attached armored arms and legs", "Round domed command shield", "Lowered leaf blade sword"]) {
      const part = model.getObjectByName(name);
      expect(part).toBeDefined();
      const volume = new Box3().setFromObject(part!).getSize(new Vector3());
      expect(Math.min(volume.x, volume.y, volume.z)).toBeGreaterThan(0.04);
    }
    expect(new Box3().setFromObject(model.getObjectByName("Folded dark cape")!).min.z).toBeLessThan(-0.5);
    expect(model.userData.originalGeometry).toBe(true);
    expect(model.userData.externalAssets).toEqual([]);
    dispose(model);
  });

  it("stays within a bounded geometry and draw budget", () => {
    const model = createAgamemnonModel();
    const parts = meshes(model);
    const triangles = parts.reduce((sum, object) => sum + (object.geometry.index?.count ?? object.geometry.getAttribute("position").count) / 3, 0);
    const draws = parts.reduce((sum, object) => sum + (Array.isArray(object.material) ? object.geometry.groups.length : 1), 0);
    expect(triangles).toBeLessThan(50000);
    expect(draws).toBeLessThan(160);
    expect(model.userData.triangleCount).toBe(triangles);
    expect(model.userData.meshCount).toBe(parts.length);
    dispose(model);
  });

  it("builds the same geometry and metadata twice without depending on random state or downloaded assets", () => {
    const a = createAgamemnonModel();
    const b = createAgamemnonModel();
    const first = meshes(a);
    const second = meshes(b);
    expect(first.map((object) => object.name)).toEqual(second.map((object) => object.name));
    first.forEach((object, index) => {
      expect(second[index].geometry.getAttribute("position").array).toEqual(object.geometry.getAttribute("position").array);
      expect((second[index].material as MeshStandardMaterial).color.equals((object.material as MeshStandardMaterial).color)).toBe(true);
      expect(second[index].userData).toEqual(object.userData);
    });
    expect(b.userData.detailRegions).toEqual(a.userData.detailRegions);
    dispose(a);
    dispose(b);
  });
});

describe("Agamemnon voxel metadata", () => {
  it("declares part, detail, material family and role on every source mesh", () => {
    const model = createAgamemnonModel();
    const parts = new Set<AgamemnonPartId>();
    const details = new Set<AgamemnonDetailId>();
    for (const object of meshes(model)) {
      const metadata = agamemnonMeshMetadata(object);
      parts.add(metadata.part);
      if (metadata.detail) details.add(metadata.detail);
      // Families are declared on materials, not inferred from their names.
      expect(metadata.voxelMaterial).toBe((object.material as MeshStandardMaterial).userData.voxelMaterial);
      expect(metadata.part).toBe(GROUP_PARTS[ownerGroup(object, model)]);
      if (metadata.detail) expect(metadata.part).toBe(DETAIL_PARTS[metadata.detail]);
    }
    expect([...parts].sort()).toEqual([...AGAMEMNON_PART_IDS].sort());
    expect([...details].sort()).toEqual([...AGAMEMNON_DETAIL_IDS].sort());
    dispose(model);
  });

  it("places anatomical left and right parts on the commander's own sides", () => {
    const model = createAgamemnonModel();
    const centers = new Map<AgamemnonPartId, Box3>();
    for (const object of meshes(model)) {
      const { part } = agamemnonMeshMetadata(object);
      centers.set(part, (centers.get(part) ?? new Box3()).expandByObject(object));
    }
    // The commander faces +Z, so its right hand and leg are on -X.
    const x = (part: AgamemnonPartId) => centers.get(part)!.getCenter(new Vector3()).x;
    expect(x("swordArm")).toBeLessThan(0);
    expect(x("rightLeg")).toBeLessThan(0);
    expect(x("sword")).toBeLessThan(0);
    expect(x("shieldArm")).toBeGreaterThan(0);
    expect(x("leftLeg")).toBeGreaterThan(0);
    expect(x("shield")).toBeGreaterThan(0);
    dispose(model);
  });

  it("gives every narrow trim a finite centerline along its own tube", () => {
    const model = createAgamemnonModel();
    const trims = meshes(model).filter((object) => agamemnonMeshMetadata(object).role === "trim");
    expect(trims.length).toBeGreaterThan(20);
    for (const object of trims) {
      const { centerline } = agamemnonMeshMetadata(object);
      expect(object.geometry).toBeInstanceOf(TubeGeometry);
      // The published spine is the tube's own arc-length path, in mesh coordinates.
      const { path, tubularSegments } = (object.geometry as TubeGeometry).parameters;
      expect(centerline).toEqual(path.getSpacedPoints(tubularSegments).map((point) => [point.x, point.y, point.z]));
      object.geometry.computeBoundingBox();
      // Endpoints lie on the end-ring planes; allow float32 position rounding.
      for (const point of centerline!) expect(object.geometry.boundingBox!.distanceToPoint(new Vector3(...point))).toBeLessThan(1e-6);
    }
    // Structural tubes (straps, grips, guard, bound cloth) stay surfaces.
    for (const name of ["Back forearm strap", "Lower shield hand grip", "Swept gold crossguard", "Weighted scalloped hem", "Crest mounting ridge"]) {
      expect(agamemnonMeshMetadata(model.getObjectByName(name)!).role).toBe("surface");
    }
    dispose(model);
  });

  it("refuses meshes with missing or contradictory declarations", () => {
    const material = new MeshStandardMaterial();
    const geometry = new BoxGeometry();
    const declared = (userData: Record<string, unknown>) => Object.assign(new Mesh(geometry, material), { userData, name: "probe" });
    const valid = { part: "helmet", detail: null, voxelMaterial: "armor", role: "surface" };
    expect(agamemnonMeshMetadata(declared(valid)).part).toBe("helmet");
    expect(() => agamemnonMeshMetadata(new Mesh(geometry, material))).toThrow(/no valid voxel metadata/);
    expect(() => agamemnonMeshMetadata(declared({ ...valid, part: "Crested closed helmet" }))).toThrow();
    expect(() => agamemnonMeshMetadata(declared({ ...valid, detail: undefined }))).toThrow();
    expect(() => agamemnonMeshMetadata(declared({ ...valid, voxelMaterial: "bronze" }))).toThrow();
    expect(() => agamemnonMeshMetadata(declared({ ...valid, role: "trim" }))).toThrow();
    expect(() => agamemnonMeshMetadata(declared({ ...valid, centerline: [[0, 0, 0], [0, 1, 0]] }))).toThrow();
    expect(() => agamemnonMeshMetadata(declared({ ...valid, role: "trim", centerline: [[0, 0, 0], [0, Number.NaN, 0]] }))).toThrow();
    geometry.dispose();
    material.dispose();
  });

  it("publishes finite inspection regions that enclose exactly their declared meshes", () => {
    const model = createAgamemnonModel();
    const regions = model.userData.detailRegions as AgamemnonRegion[];
    const whole = new Box3().setFromObject(model);
    expect(regions.map((region) => region.id)).toEqual([...AGAMEMNON_REGION_IDS]);
    for (const region of regions) {
      expect(region.label.length).toBeGreaterThan(0);
      expect([...region.min, ...region.max].every(Number.isFinite)).toBe(true);
      const box = new Box3(new Vector3(...region.min), new Vector3(...region.max));
      expect(region.min.every((value, axis) => value < region.max[axis])).toBe(true);
      const expected = new Box3();
      for (const object of meshes(model)) if (REGION_MEMBERS[region.id](agamemnonMeshMetadata(object))) expected.expandByObject(object);
      expect(expected.isEmpty()).toBe(false);
      expect(box.equals(expected)).toBe(true);
      expect(whole.containsBox(box)).toBe(true);
    }
    dispose(model);
  });
});

describe("Agamemnon sculpted detail", () => {
  it("keeps two recessed eye openings between the brow, nose and shaped cheek guards", () => {
    const model = createAgamemnonModel();
    const helmet = meshes(model).filter((object) => agamemnonMeshMetadata(object).part === "helmet");
    const firstAt = (x: number, y: number) => new Raycaster(new Vector3(x, y, 1), new Vector3(0, 0, -1)).intersectObjects(helmet, false)[0];
    for (const side of [-1, 1]) {
      for (const x of [0.120, 0.180, 0.220]) {
        const hit = firstAt(side * x, 3.948);
        expect(hit).toBeDefined();
        expect(agamemnonMeshMetadata(hit.object).voxelMaterial).toBe("cavity");
        expect(hit.point.z).toBeLessThan(0.250);
      }
      expect(agamemnonMeshMetadata(firstAt(side * 0.160, 4.015).object).voxelMaterial).toBe("armor");
      expect(agamemnonMeshMetadata(firstAt(side * 0.180, 3.790).object).voxelMaterial).toBe("armor");
    }
    const nose = new Raycaster(new Vector3(0, 3.948, 1), new Vector3(0, 0, -1))
      .intersectObjects(helmet.filter((object) => agamemnonMeshMetadata(object).role === "surface"), false)[0];
    expect(nose.object.name).toBe("Central nose guard");
    dispose(model);
  });

  it("aligns four curled fingers and an opposing thumb with each held grip and connects the wrists", () => {
    const model = createAgamemnonModel();
    for (const [name, equipmentName, anchor] of [
      ["Sword gripping gauntlet", "Lowered leaf blade sword", [0, 0.024, 0]],
      ["Shield gripping gauntlet", "Round domed command shield", [-0.060, -0.455, -0.140]],
    ] as const) {
      const hand = model.getObjectByName(name)!;
      const equipment = model.getObjectByName(equipmentName)!;
      const grip = equipment.localToWorld(new Vector3(...anchor));
      expect(hand.getWorldPosition(new Vector3()).distanceTo(grip)).toBeLessThan(1e-9);
      const fingers = meshes(hand as Group).filter((object) => object.name === "Curled gripping finger");
      expect(fingers).toHaveLength(4);
      for (const finger of fingers) {
        expect(agamemnonMeshMetadata(finger).role).toBe("surface");
        const path = (finger.geometry as TubeGeometry).parameters.path;
        const points = path.getPoints(24);
        // Curl crosses the front of the grip and returns toward the palm.
        expect(Math.min(...points.map((point) => point.x))).toBeLessThan(-0.075);
        expect(Math.max(...points.map((point) => point.z))).toBeGreaterThan(0.055);
        expect(points[points.length - 1].x).toBeGreaterThan(0.040);
      }
      const thumb = hand.getObjectByName("Opposing gripping thumb")!;
      expect(thumb).toBeDefined();
      const palm = hand.getObjectByName("Closed gauntlet palm")!;
      const wrist = hand.parent!.getObjectByName("Tapered attached wrist")!;
      const bracer = hand.parent!.getObjectByName("Sculpted forearm bracer")!;
      expect(new Box3().setFromObject(wrist).intersectsBox(new Box3().setFromObject(palm))).toBe(true);
      expect(new Box3().setFromObject(wrist).intersectsBox(new Box3().setFromObject(bracer))).toBe(true);
    }
    dispose(model);
  });

  it("joins the convex shield front, concave reverse, boss and strapped grip", () => {
    const model = createAgamemnonModel();
    const shield = model.getObjectByName("Round domed command shield")!;
    const dome = model.getObjectByName("Forged curved shield and reverse")! as Mesh;
    const rayFrom = (z: number, direction: number) => {
      const origin = shield.localToWorld(new Vector3(0.035, 0, z));
      const vector = new Vector3(0, 0, direction).transformDirection(shield.matrixWorld);
      return new Raycaster(origin, vector).intersectObject(dome, false)[0];
    };
    const front = shield.worldToLocal(rayFrom(1, -1).point.clone());
    const reverse = shield.worldToLocal(rayFrom(-1, 1).point.clone());
    expect(front.z).toBeGreaterThan(0.135);
    expect(reverse.z).toBeGreaterThan(0.025);
    expect(front.z - reverse.z).toBeGreaterThan(0.080);
    const boss = model.getObjectByName("Raised shield umbo")!;
    expect(new Box3().setFromObject(boss).intersectsBox(new Box3().setFromObject(dome))).toBe(true);
    for (const name of ["Back forearm strap", "Lower shield hand grip"]) {
      const strap = model.getObjectByName(name)! as Mesh;
      const { path } = (strap.geometry as TubeGeometry).parameters;
      for (const t of [0, 1]) {
        const anchor = path.getPoint(t);
        const origin = shield.localToWorld(new Vector3(anchor.x, anchor.y, -1));
        const direction = new Vector3(0, 0, 1).transformDirection(shield.matrixWorld);
        const surface = new Raycaster(origin, direction).intersectObject(dome, false)[0];
        expect(surface).toBeDefined();
        expect(shield.worldToLocal(surface.point).distanceTo(anchor)).toBeLessThan(0.040);
      }
    }
    expect(meshes(model).filter((object) => object.name === "Shield reverse strap mount")).toHaveLength(4);
    dispose(model);
  });

  it("uses overlapping plate layers and fans substantial cloak folds out from the clasps", () => {
    const model = createAgamemnonModel();
    for (const object of meshes(model).filter((mesh) => ["Raised pectoral plate", "Overlapping abdominal relief"].includes(mesh.name))) {
      const normals = object.geometry.getAttribute("normal");
      // Mirrored front plates must still discover toward +Z, independent of DoubleSide lighting.
      expect(Array.from({ length: normals.count }, (_, index) => normals.getZ(index)).every((z) => z > 0.60)).toBe(true);
    }
    const abdominal = meshes(model).filter((object) => object.name === "Overlapping abdominal relief");
    expect(abdominal).toHaveLength(6);
    for (const side of [-1, 1]) {
      const plates = abdominal.filter((object) => new Box3().setFromObject(object).getCenter(new Vector3()).x * side > 0);
      expect(new Box3().setFromObject(plates[0]).intersectsBox(new Box3().setFromObject(plates[1]))).toBe(true);
      expect(new Box3().setFromObject(plates[1]).intersectsBox(new Box3().setFromObject(plates[2]))).toBe(true);
    }
    const cape = model.getObjectByName("Continuous outer cloth and folds")! as Mesh;
    const positions = cape.geometry.getAttribute("position");
    const nearClasp = (x: number) => Array.from({ length: 65 }, (_, index) => new Vector3().fromBufferAttribute(positions, index))
      .reduce((distance, point) => Math.min(distance, point.distanceTo(new Vector3(x, 3.335, 0.212))), Infinity);
    expect(nearClasp(-0.430)).toBeLessThan(0.070);
    expect(nearClasp(0.430)).toBeLessThan(0.070);
    const hem = positions.count - 65;
    const depths = Array.from({ length: 28 }, (_, index) => positions.getZ(hem + 19 + index));
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(0.140);
    expect((model.getObjectByName("Weighted scalloped hem")! as Mesh<TubeGeometry>).geometry.parameters.radius).toBeGreaterThanOrEqual(0.025);
    expect(meshes(model).filter((object) => object.name === "Layered shoulder drape")).toHaveLength(2);
    dispose(model);
  });
});
