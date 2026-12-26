/**
 * Test-only synthetic assets for the Agamemnon contract tests. Not imported by
 * application code.
 */

import { createGlbBuilder, readGlb, writeGlb, type GltfJson } from "./agamemnon-glb";
import { AGAMEMNON_DEFAULT_CAMERA } from "./agamemnon-manifest";

export const TEST_HASH = "b".repeat(64);
const SIZE = [0.6, 2, 0.4] as const;

export function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  const view = new DataView(bytes.buffer);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  return bytes;
}
export function webpExtended(width: number, height: number) {
  const bytes = new Uint8Array(30);
  bytes.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  bytes.set([..."WEBPVP8X"].map((c) => c.charCodeAt(0)), 8);
  bytes.set([10, 0, 0, 0], 16);
  bytes.set([(width - 1) & 255, ((width - 1) >> 8) & 255, (width - 1) >> 16, (height - 1) & 255, ((height - 1) >> 8) & 255, (height - 1) >> 16], 24);
  return bytes;
}

export type CuboidOptions = {
  subdivisions?: number;
  tangents?: boolean;
  /** Patch id for a given running quad index. */
  patchOf?: (quad: number) => number;
  /** Mutate the glTF JSON before writing. */
  json?: (json: GltfJson) => void;
  translate?: [number, number, number];
  scale?: number;
  images?: "normal" | "none" | "external" | "double-bound";
};

/**
 * A closed 0.6 × 2 × 0.4 m cuboid. Faces 0–2 draw as `armor` with a base-colour
 * WebP, faces 3–5 as `cloth` with a normal map; every quad is its own patch.
 */
export function cuboid(options: CuboidOptions = {}) {
  const subdivisions = options.subdivisions ?? 2;
  const builder = createGlbBuilder();
  const faces: { normal: [number, number, number]; u: [number, number, number]; v: [number, number, number] }[] = [
    { normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
    { normal: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
    { normal: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
    { normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { normal: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
    { normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  ];
  const half = SIZE.map((value) => value / 2);
  const patchAreas: number[] = [];
  const primitives = [0, 1].map((group) => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const tangents: number[] = [];
    const patches: number[] = [];
    const indices: number[] = [];
    faces.slice(group * 3, group * 3 + 3).forEach((face, localFace) => {
      const faceIndex = group * 3 + localFace;
      const extent = (axis: readonly number[]) => axis.reduce((sum, value, index) => sum + Math.abs(value) * SIZE[index], 0);
      const uLength = extent(face.u);
      const vLength = extent(face.v);
      for (let row = 0; row < subdivisions; row += 1) {
        for (let column = 0; column < subdivisions; column += 1) {
          const quad = (faceIndex * subdivisions + row) * subdivisions + column;
          const patch = options.patchOf?.(quad) ?? quad;
          const base = positions.length / 3;
          for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            const s = (column + du) / subdivisions - 0.5;
            const t = (row + dv) / subdivisions - 0.5;
            for (let axis = 0; axis < 3; axis += 1) {
              positions.push(face.normal[axis] * half[axis] + face.u[axis] * s * uLength + face.v[axis] * t * vLength);
            }
            normals.push(...face.normal);
            uvs.push((column + du) / subdivisions, 1 - (row + dv) / subdivisions);
            tangents.push(...face.u, 1);
            patches.push(patch);
          }
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          patchAreas[patch] = (patchAreas[patch] ?? 0) + uLength * vLength / subdivisions ** 2;
        }
      }
    });
    const attributes: Record<string, number> = {
      POSITION: builder.accessor(new Float32Array(positions), "VEC3", { bounds: true, target: 34962 }),
      NORMAL: builder.accessor(new Float32Array(normals), "VEC3", { target: 34962 }),
      TEXCOORD_0: builder.accessor(new Float32Array(uvs), "VEC2", { target: 34962 }),
      _PATCH_ID: builder.accessor(new Uint16Array(patches), "SCALAR", { target: 34962 }),
    };
    if (options.tangents !== false) attributes.TANGENT = builder.accessor(new Float32Array(tangents), "VEC4", { target: 34962 });
    return { attributes, indices: builder.accessor(new Uint16Array(indices), "SCALAR", { target: 34963 }), material: group, mode: 4 };
  });
  const images = options.images ?? "normal";
  const json: GltfJson = {
    asset: { version: "2.0", generator: "agamemnon-glb.test" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, ...(options.translate ? { translation: options.translate } : {}), ...(options.scale ? { scale: [options.scale, options.scale, options.scale] } : {}) }],
    meshes: [{ primitives }],
    materials: [
      { name: "armor", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 1, roughnessFactor: 0.4 } },
      { name: "cloth", pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.9 }, ...(images === "none" ? {} : { normalTexture: { index: images === "double-bound" ? 0 : 1 } }) },
    ],
    textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }, { source: 1 }],
    extensionsUsed: ["EXT_texture_webp"],
    extensionsRequired: ["EXT_texture_webp"],
  };
  builder.image(webpExtended(256, 256), "image/webp");
  builder.image(png(128, 128), "image/png");
  if (images === "none") json.textures = [{ extensions: { EXT_texture_webp: { source: 0 } } }];
  options.json?.(json);
  let glb = builder.build(json);
  if (images === "none") {
    const document = readGlb(glb);
    const trimmed = { ...document.json, images: document.json.images!.slice(0, 1) };
    glb = writeGlb(trimmed, document.bin!);
  }
  if (images === "external") {
    const document = readGlb(glb);
    glb = writeGlb({ ...document.json, images: [document.json.images![0], { uri: "normal.png", mimeType: "image/png" }] }, document.bin!);
  }
  const totalArea = patchAreas.reduce((sum, area) => sum + area, 0);
  const manifest = {
    schema: "agamemnon-asset-manifest",
    version: 1,
    status: "fixture",
    label: "Test cuboid",
    frame: { up: "+Y", front: "+Z", units: "metre" },
    bounds: { min: half.map((value) => -value), max: [...half] },
    ground: { y: -half[1] },
    regions: {
      helmet: { min: [-0.2, 0.6, -0.1], max: [0.2, 1, 0.1] },
      swordHand: { min: [-0.3, -0.1, -0.1], max: [-0.2, 0.1, 0.1] },
      shield: { min: [0.2, -0.3, -0.2], max: [0.3, 0.3, 0.2] },
    },
    camera: AGAMEMNON_DEFAULT_CAMERA,
    materials: [{ slot: "armor" }, { slot: "cloth" }],
    reveal: { attribute: "_PATCH_ID", totalArea, patches: { areas: patchAreas } },
    profiles: Object.fromEntries((["compact", "detailed"] as const).map((quality) => [quality, {
      glb: { url: `/agamemnon-test/${quality}.glb`, bytes: glb.byteLength, sha256: TEST_HASH },
      triangles: 6 * subdivisions * subdivisions * 2,
      draws: 2,
      textures: [
        { image: 0, roles: ["baseColor"], colorSpace: "srgb", mimeType: "image/webp", width: 256, height: 256, bytes: 30 },
        ...(images === "none" ? [] : [{ image: 1, roles: ["normal"], colorSpace: "linear", mimeType: "image/png", width: 128, height: 128, bytes: 33 }]),
      ],
      environment: null,
    }])),
    provenance: {
      kind: "temporary-fixture", authors: ["test"], license: "test", adaptationRights: "test",
      sourceFiles: [], tools: [{ name: "vitest", version: "4" }], createdAt: "2026-10-03", notice: "Test fixture",
    },
  };
  return { glb, manifest, patchAreas, totalArea };
}
