import { describe, expect, it } from "vitest";
import {
  AgamemnonGlbError,
  compareGlbWithManifest,
  glbExtensionProblems,
  imageDimensions,
  inspectAgamemnonGlb,
  readAccessor,
  readGlb,
  writeGlb,
  type GltfJson,
} from "./agamemnon-glb";
import { parseAgamemnonManifest } from "./agamemnon-manifest";
import { cuboid, png, webpExtended } from "./agamemnon-test-assets";

describe("GLB container", () => {
  it("round-trips JSON and an aligned BIN chunk", () => {
    const json: GltfJson = { asset: { version: "2.0" }, buffers: [{ byteLength: 3 }] };
    const glb = writeGlb(json, new Uint8Array([1, 2, 3]));
    expect(glb.byteLength % 4).toBe(0);
    const document = readGlb(glb);
    expect(document.json).toEqual(json);
    expect([...document.bin!.subarray(0, 4)]).toEqual([1, 2, 3, 0]);
  });

  it("rejects truncated, mislabelled or non-binary containers", () => {
    const { glb } = cuboid();
    const corrupt = (mutate: (bytes: Uint8Array, view: DataView) => void) => {
      const bytes = glb.slice();
      mutate(bytes, new DataView(bytes.buffer));
      return bytes;
    };
    expect(() => readGlb(glb.subarray(0, 12))).toThrow(AgamemnonGlbError);
    expect(() => readGlb(corrupt((_, view) => view.setUint32(0, 0, true)))).toThrow(/magic/);
    expect(() => readGlb(corrupt((_, view) => view.setUint32(4, 1, true)))).toThrow(/version 2/);
    expect(() => readGlb(glb.subarray(0, glb.byteLength - 4))).toThrow(/header length/);
    expect(() => readGlb(corrupt((_, view) => view.setUint32(16, 0x004e4942, true)))).toThrow(/first chunk must be JSON/);
    expect(() => readGlb(corrupt((bytes) => bytes.fill(0x7b, 20, 24)))).toThrow(/not valid JSON/);
    const extra = new Uint8Array(glb.byteLength + 12);
    extra.set(glb);
    new DataView(extra.buffer).setUint32(8, extra.byteLength, true);
    new DataView(extra.buffer).setUint32(glb.byteLength, 4, true);
    expect(() => readGlb(extra)).toThrow(/only one JSON and one BIN chunk/);
  });

  it("decodes strided and normalized accessors exactly as glTF defines them", () => {
    const bin = new Uint8Array(16);
    const view = new DataView(bin.buffer);
    view.setInt16(0, 32767, true); view.setInt16(2, -32768, true);
    view.setInt16(8, 0, true); view.setInt16(10, 16384, true);
    const document = readGlb(writeGlb({
      asset: { version: "2.0" }, buffers: [{ byteLength: 16 }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 16, byteStride: 8 }],
      accessors: [{ bufferView: 0, componentType: 5122, normalized: true, count: 2, type: "VEC2" }],
    }, bin));
    expect([...readAccessor(document, 0).values].map((value) => Number(value.toFixed(4)))).toEqual([1, -1, 0, 0.5]);
  });

  it("reads image dimensions from PNG, JPEG and every WebP variant", () => {
    expect(imageDimensions(png(512, 256))).toEqual({ mimeType: "image/png", width: 512, height: 256 });
    expect(imageDimensions(webpExtended(2048, 1024))).toEqual({ mimeType: "image/webp", width: 2048, height: 1024 });
    const lossless = new Uint8Array(30);
    lossless.set([..."RIFF"].map((c) => c.charCodeAt(0)));
    lossless.set([..."WEBPVP8L"].map((c) => c.charCodeAt(0)), 8);
    lossless[20] = 0x2f;
    new DataView(lossless.buffer).setUint32(21, (1024 - 1) | ((512 - 1) << 14), true);
    expect(imageDimensions(lossless)).toEqual({ mimeType: "image/webp", width: 1024, height: 512 });
    const lossy = new Uint8Array(30);
    lossy.set([..."RIFF"].map((c) => c.charCodeAt(0)));
    lossy.set([..."WEBPVP8 "].map((c) => c.charCodeAt(0)), 8);
    lossy.set([0x9d, 0x01, 0x2a], 23);
    new DataView(lossy.buffer).setUint16(26, 640, true);
    new DataView(lossy.buffer).setUint16(28, 480, true);
    expect(imageDimensions(lossy)).toEqual({ mimeType: "image/webp", width: 640, height: 480 });
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, 0x02, 0x00, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xd9]);
    expect(imageDimensions(jpeg)).toEqual({ mimeType: "image/jpeg", width: 512, height: 256 });
    expect(imageDimensions(new Uint8Array(40))).toBeNull();
  });
});

describe("Agamemnon GLB contract inspection", () => {
  it("measures a conforming asset and agrees with its manifest", () => {
    const { glb, manifest, patchAreas, totalArea } = cuboid();
    const parsed = parseAgamemnonManifest(manifest);
    const inspection = inspectAgamemnonGlb(glb, { patchCount: patchAreas.length });
    expect(inspection.problems).toEqual([]);
    expect(inspection.triangles).toBe(48);
    expect(inspection.vertices).toBe(96);
    expect(inspection.draws).toBe(2);
    expect(inspection.materials.map((material) => material.name)).toEqual(["armor", "cloth"]);
    expect(inspection.bounds?.min.map((value) => Number(value.toFixed(6)))).toEqual([-0.3, -1, -0.2]);
    expect(inspection.images.map((image) => [image.index, image.roles.join(), image.width])).toEqual([[0, "baseColor", 256], [1, "normal", 128]]);
    expect(inspection.patches.components.every((count) => count === 1)).toBe(true);
    expect(inspection.totalArea).toBeCloseTo(totalArea, 6);
    inspection.patches.areas.forEach((area, id) => expect(area).toBeCloseTo(patchAreas[id], 6));
    expect(compareGlbWithManifest(inspection, parsed, "compact")).toEqual([]);
  });

  it("gates extensions that need decoders or are not declared as used", () => {
    expect(glbExtensionProblems({ extensionsUsed: ["KHR_draco_mesh_compression"], extensionsRequired: ["KHR_draco_mesh_compression"] }).join()).toMatch(/KHR_draco_mesh_compression is outside contract v1/);
    expect(glbExtensionProblems({ extensionsUsed: [], extensionsRequired: ["KHR_mesh_quantization"] }).join()).toMatch(/not listed in extensionsUsed/);
    expect(glbExtensionProblems({ extensionsUsed: ["KHR_texture_basisu"] }).join()).toMatch(/KHR_texture_basisu/);
    expect(glbExtensionProblems({ extensionsUsed: ["KHR_mesh_quantization", "EXT_texture_webp"], extensionsRequired: ["EXT_texture_webp"] })).toEqual([]);
    const { glb } = cuboid({ json: (json) => { json.extensionsUsed = [...json.extensionsUsed!, "KHR_lights_punctual"]; } });
    expect(inspectAgamemnonGlb(glb).problems.join()).toMatch(/KHR_lights_punctual is outside contract v1/);
  });

  it("requires tangents for baked normal maps and embedded, singly-bound images", () => {
    expect(inspectAgamemnonGlb(cuboid({ tangents: false }).glb).problems.join()).toMatch(/normal map without TANGENT/);
    expect(inspectAgamemnonGlb(cuboid({ tangents: false, images: "none" }).glb).problems).toEqual([]);
    expect(inspectAgamemnonGlb(cuboid({ images: "external" }).glb).problems.join()).toMatch(/image 1 must be embedded/);
    expect(inspectAgamemnonGlb(cuboid({ images: "double-bound" }).glb).problems.join()).toMatch(/bound as both colour and linear data/);
    const mislabelled = cuboid({ json: (json) => { json.textures = [{ source: 0 }, { source: 1 }]; } }).glb;
    expect(inspectAgamemnonGlb(mislabelled).problems.join()).toMatch(/WebP images need EXT_texture_webp/);
  });

  it("rejects animation, blending, unnamed materials and non-triangle primitives", () => {
    expect(inspectAgamemnonGlb(cuboid({ json: (json) => { json.animations = [{}]; } }).glb).problems.join()).toMatch(/animations are not allowed/);
    expect(inspectAgamemnonGlb(cuboid({ json: (json) => { json.materials![0].alphaMode = "BLEND"; } }).glb).problems.join()).toMatch(/alphaMode BLEND/);
    expect(inspectAgamemnonGlb(cuboid({ json: (json) => { json.materials![1].name = "Material.001"; } }).glb).problems.join()).toMatch(/named after a material slot/);
    expect(inspectAgamemnonGlb(cuboid({ json: (json) => { json.meshes![0].primitives[0].mode = 5; } }).glb).problems.join()).toMatch(/not a triangle list/);
    expect(inspectAgamemnonGlb(cuboid({ json: (json) => { json.meshes![0].primitives[1].attributes.JOINTS_0 = 0; } }).glb).problems.join()).toMatch(/JOINTS_0/);
  });

  it("requires one patch id per triangle, inside the declared range, and every id present", () => {
    const mixed = cuboid().glb.slice();
    const document = readGlb(mixed);
    const accessor = document.json.accessors![document.json.meshes![0].primitives[0].attributes._PATCH_ID];
    const view = document.json.bufferViews![accessor.bufferView!];
    // The second vertex of the first quad now claims a different patch.
    new DataView(document.bin!.buffer, document.bin!.byteOffset).setUint16((view.byteOffset ?? 0) + 2, 5, true);
    expect(inspectAgamemnonGlb(mixed).problems.join()).toMatch(/triangle whose vertices carry different patch ids/);
    const outOfRange = inspectAgamemnonGlb(cuboid().glb, { patchCount: 10 });
    expect(outOfRange.problems.join()).toMatch(/patch id outside 0…9/);
    const merged = cuboid({ patchOf: (quad) => Math.min(quad, 22) });
    const parsed = parseAgamemnonManifest({ ...merged.manifest, reveal: { ...merged.manifest.reveal, patches: { areas: [...merged.patchAreas, 0.01] }, totalArea: merged.totalArea + 0.01 } });
    const inspection = inspectAgamemnonGlb(merged.glb, { patchCount: 24 });
    expect(compareGlbWithManifest(inspection, parsed, "compact").join()).toMatch(/omits patches 23/);
  });

  it("finds patches that are not one connected piece of surface", () => {
    // Opposite faces' first quads share an id: same patch, two separate pieces.
    const split = cuboid({ patchOf: (quad) => quad === 4 ? 0 : quad });
    const areas = [...split.patchAreas];
    areas[4] = 0.01;
    const parsed = parseAgamemnonManifest({ ...split.manifest, reveal: { ...split.manifest.reveal, patches: { areas }, totalArea: areas.reduce((sum, area) => sum + area, 0) } });
    const inspection = inspectAgamemnonGlb(split.glb, { patchCount: 24 });
    expect(inspection.patches.components[0]).toBe(2);
    const problems = compareGlbWithManifest(inspection, parsed, "compact").join();
    expect(problems).toMatch(/not single connected pieces: 0 \(2\)/);
    expect(problems).toMatch(/omits patches 4/);
  });

  it("measures world-space geometry through node transforms", () => {
    const moved = cuboid({ translate: [0, 0.5, 0] });
    const parsed = parseAgamemnonManifest(moved.manifest);
    const inspection = inspectAgamemnonGlb(moved.glb, { patchCount: 24 });
    expect(inspection.bounds?.max[1]).toBeCloseTo(1.5, 6);
    expect(compareGlbWithManifest(inspection, parsed, "compact").join()).toMatch(/bounds differ from the manifest by up to 0\.5000 m/);
    const scaled = inspectAgamemnonGlb(cuboid({ scale: 2 }).glb, { patchCount: 24 });
    expect(scaled.totalArea).toBeCloseTo(moved.totalArea * 4, 5);
  });

  it("reports manifest claims the GLB does not keep", () => {
    const { glb, manifest } = cuboid();
    const lying = parseAgamemnonManifest({
      ...manifest,
      materials: [{ slot: "armor" }, { slot: "cloth" }, { slot: "gold" }],
      profiles: {
        ...manifest.profiles,
        compact: { ...manifest.profiles.compact, triangles: 50, textures: [{ ...manifest.profiles.compact.textures[0], width: 512, height: 512 }] },
      },
    });
    const problems = compareGlbWithManifest(inspectAgamemnonGlb(glb, { patchCount: 24 }), lying, "compact").join("\n");
    expect(problems).toMatch(/declares 50 triangles; the GLB draws 48/);
    expect(problems).toMatch(/never draws listed material gold/);
    expect(problems).toMatch(/image 0 is image\/webp 256×256/);
    expect(problems).toMatch(/embeds image 1 without describing it/);
  });

  it("flags delivered patch areas that cannot belong to the source patch", () => {
    const { glb, manifest, patchAreas } = cuboid();
    const areas = [...patchAreas];
    [areas[0], areas[20]] = [areas[0] * 3, areas[20] / 3];
    const parsed = parseAgamemnonManifest({ ...manifest, reveal: { ...manifest.reveal, patches: { areas }, totalArea: areas.reduce((sum, area) => sum + area, 0) } });
    expect(compareGlbWithManifest(inspectAgamemnonGlb(glb, { patchCount: 24 }), parsed, "compact").join()).toMatch(/patch areas disagree with the source: 0 /);
  });
});
