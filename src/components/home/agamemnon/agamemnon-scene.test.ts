import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BufferGeometry, DirectionalLight, Material, Mesh, Scene, Texture } from "three";
import { agamemnonAsset } from "@/content/agamemnon";
import { readGlb, writeGlb } from "./agamemnon-glb";
import { parseAgamemnonManifest } from "./agamemnon-manifest";
import {
  AgamemnonModelError,
  applyAgamemnonLighting,
  disposeAgamemnonObject,
  parseAgamemnonEnvironment,
  parseAgamemnonGlb,
  PATCH_ATTRIBUTE,
  prepareAgamemnonModel,
} from "./agamemnon-scene";

const root = process.cwd();
const read = (url: string) => new Uint8Array(readFileSync(path.join(root, "public", url)));
const manifest = parseAgamemnonManifest(JSON.parse(readFileSync(path.join(root, "public", agamemnonAsset.manifest), "utf8")));

/** Node has no image decoder, so drop the textures; geometry and materials stay. */
function withoutImages(bytes: Uint8Array): ArrayBuffer {
  const { json, bin } = readGlb(bytes);
  const materials = json.materials!.map((material) => {
    const copy = structuredClone(material);
    if (copy.pbrMetallicRoughness) {
      delete copy.pbrMetallicRoughness.baseColorTexture;
      delete copy.pbrMetallicRoughness.metallicRoughnessTexture;
    }
    delete copy.normalTexture;
    delete copy.occlusionTexture;
    return copy;
  });
  const stripped = writeGlb({ ...json, materials, textures: undefined, images: undefined }, bin!);
  return stripped.slice().buffer;
}

async function model(quality: "compact" | "detailed" = "compact", mutate?: (bytes: Uint8Array) => ArrayBuffer) {
  const bytes = read(manifest.profiles[quality].glb.url);
  return parseAgamemnonGlb(mutate ? mutate(bytes) : withoutImages(bytes));
}

describe("Agamemnon model preparation", () => {
  it("parses the GLB and checks it against the manifest's counts, slots, patches and frame", async () => {
    for (const quality of ["compact", "detailed"] as const) {
      const prepared = prepareAgamemnonModel(await model(quality), manifest, quality);
      expect(prepared.triangles).toBe(manifest.profiles[quality].triangles);
      expect(prepared.draws).toBe(manifest.profiles[quality].draws);
      expect([...prepared.materials].sort()).toEqual(manifest.materials.map((material) => material.slot).sort());
      expect(prepared.patchCount).toBe(manifest.reveal.patches.areas.length);
      expect(prepared.bounds.min.y).toBeCloseTo(manifest.ground.y, 3);
      expect(prepared.regions.shield.max.x).toBeCloseTo(manifest.regions.shield.max[0], 9);
      let shadowed = 0;
      prepared.root.traverse((object) => {
        if (object instanceof Mesh) {
          expect(object.geometry.getAttribute(PATCH_ATTRIBUTE)).toBeDefined();
          if (object.castShadow && object.receiveShadow) shadowed += 1;
        }
      });
      expect(shadowed).toBe(prepared.draws);
    }
  });

  it("fails closed when the parsed model disagrees with its manifest", async () => {
    const parsed = await model("compact");
    expect(() => prepareAgamemnonModel(parsed, manifest, "detailed")).toThrow(AgamemnonModelError);
    const renamed = await model("compact", (bytes) => {
      const { json, bin } = readGlb(withoutImages(bytes) as never as Uint8Array);
      json.materials![0].name = "plastic";
      return writeGlb(json, bin!).slice().buffer;
    });
    expect(() => prepareAgamemnonModel(renamed, manifest, "compact")).toThrow(/material plastic is not a listed slot/);
    const unpatched = await model("compact", (bytes) => {
      const { json, bin } = readGlb(new Uint8Array(withoutImages(bytes)));
      for (const primitive of json.meshes![0].primitives) delete primitive.attributes._PATCH_ID;
      return writeGlb(json, bin!).slice().buffer;
    });
    expect(() => prepareAgamemnonModel(unpatched, manifest, "compact")).toThrow(/no reveal patch attribute/);
    const moved = await model("compact");
    moved.position.y += 0.5;
    expect(() => prepareAgamemnonModel(moved, manifest, "compact")).toThrow(/bounds differ/);
  });
});

describe("Agamemnon lighting and environment", () => {
  it("adds the manifest's lights with one fitted shadow caster", async () => {
    const prepared = prepareAgamemnonModel(await model(), manifest, "compact");
    const scene = new Scene();
    const lighting = applyAgamemnonLighting(scene, manifest, prepared.bounds, null, null);
    expect(lighting.lights).toHaveLength(manifest.lookDevelopment.lights.length);
    expect(lighting.lights.filter((light) => light.castShadow)).toHaveLength(1);
    const caster = lighting.lights.find((light) => light.castShadow)!;
    expect(caster.shadow.mapSize.x).toBe(manifest.lookDevelopment.shadowMapSize);
    // Every light aims at the pivot, which is the bounds centre by contract.
    for (const light of lighting.lights) expect(light.target.position.length()).toBe(0);
    expect(lighting.environment).toBeNull();
  });

  it("decodes the delivered RGBE environment as a half-float equirectangular map", () => {
    const bytes = read(manifest.environments.studio.url);
    const texture = parseAgamemnonEnvironment(bytes.slice().buffer);
    const image = texture.image as { width: number; height: number; data: Uint16Array };
    expect([image.width, image.height]).toEqual([manifest.environments.studio.width, manifest.environments.studio.height]);
    expect(image.data).toBeInstanceOf(Uint16Array);
    texture.dispose();
  });
});

describe("Agamemnon disposal", () => {
  it("disposes every geometry, material, texture and shadow under the model exactly once", async () => {
    const prepared = prepareAgamemnonModel(await model(), manifest, "compact");
    const disposed = { geometries: 0, materials: 0, textures: 0 };
    const texture = new Texture();
    prepared.root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      (object.geometry as BufferGeometry).addEventListener("dispose", () => { disposed.geometries += 1; });
      (object.material as Material).addEventListener("dispose", () => { disposed.materials += 1; });
    });
    // A shared texture on two materials is still disposed once.
    const meshes: Mesh[] = [];
    prepared.root.traverse((object) => { if (object instanceof Mesh) meshes.push(object); });
    for (const mesh of meshes.slice(0, 2)) (mesh.material as Material & { map: Texture | null }).map = texture;
    texture.addEventListener("dispose", () => { disposed.textures += 1; });
    const light = new DirectionalLight();
    light.castShadow = true;
    prepared.root.add(light);
    const counts = disposeAgamemnonObject(prepared.root);
    expect(counts).toEqual({ geometries: prepared.draws, materials: prepared.draws, textures: 1 });
    expect(disposed).toEqual({ geometries: prepared.draws, materials: prepared.draws, textures: 1 });
  });
});
