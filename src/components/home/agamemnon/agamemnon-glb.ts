/**
 * Binary glTF reading, writing and contract inspection for Agamemnon deliveries
 * (docs/agamemnon-asset-contract.md, "GLB rules" and "Reveal patches").
 *
 * Isomorphic and dependency-free. The browser uses only `readGlb` and
 * `glbExtensionProblems` as a cheap pre-check before GLTFLoader; tests and the
 * asset check apply `inspectAgamemnonGlb` and `compareGlbWithManifest` to the
 * files on disk. `createGlbBuilder` exists for tests and the temporary fixture.
 */

import {
  AGAMEMNON_MATERIAL_SLOTS,
  AGAMEMNON_PATCH_ATTRIBUTE,
  AGAMEMNON_TEXTURE_ROLES,
  type AgamemnonManifest,
  type AgamemnonQuality,
  type AgamemnonTextureRole,
  type Vec3,
} from "./agamemnon-manifest";

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const TRIANGLES = 4;

/** Extensions three.js decodes without extra decoders; see the contract. */
export const AGAMEMNON_ALLOWED_EXTENSIONS = [
  "KHR_mesh_quantization",
  "KHR_texture_transform",
  "EXT_texture_webp",
  "KHR_materials_emissive_strength",
  "KHR_materials_sheen",
  "KHR_materials_specular",
  "KHR_materials_ior",
  "KHR_materials_clearcoat",
] as const;
const ALLOWED_ATTRIBUTES = new Set(["POSITION", "NORMAL", "TANGENT", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0", AGAMEMNON_PATCH_ATTRIBUTE]);
const ATTRIBUTE_TYPES: Readonly<Record<string, string>> = {
  POSITION: "VEC3", NORMAL: "VEC3", TANGENT: "VEC4", TEXCOORD_0: "VEC2", TEXCOORD_1: "VEC2", [AGAMEMNON_PATCH_ATTRIBUTE]: "SCALAR",
};
const REQUIRED_ATTRIBUTES = ["POSITION", "NORMAL", "TEXCOORD_0", AGAMEMNON_PATCH_ATTRIBUTE] as const;
/** Vertices closer than this are one surface point for patch connectivity. */
export const AGAMEMNON_WELD_METRES = 1e-5;

type TextureInfo = { index?: number; texCoord?: number; extensions?: Record<string, unknown> };
export type GltfAccessor = {
  bufferView?: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number;
  type: "SCALAR" | "VEC2" | "VEC3" | "VEC4" | "MAT2" | "MAT3" | "MAT4"; min?: number[]; max?: number[]; sparse?: unknown;
};
export type GltfBufferView = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number };
export type GltfPrimitive = { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; targets?: unknown[]; extensions?: Record<string, unknown> };
export type GltfNode = {
  name?: string; mesh?: number; children?: number[]; matrix?: number[];
  translation?: number[]; rotation?: number[]; scale?: number[]; skin?: number; camera?: number; extensions?: Record<string, unknown>;
};
export type GltfMaterial = {
  name?: string; alphaMode?: string; doubleSided?: boolean; alphaCutoff?: number;
  pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: TextureInfo; metallicFactor?: number; roughnessFactor?: number; metallicRoughnessTexture?: TextureInfo };
  normalTexture?: TextureInfo & { scale?: number }; occlusionTexture?: TextureInfo & { strength?: number }; emissiveTexture?: TextureInfo;
  emissiveFactor?: number[]; extensions?: Record<string, Record<string, unknown>>;
};
export type GltfJson = {
  asset?: { version?: string; generator?: string };
  scene?: number;
  scenes?: { name?: string; nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { name?: string; primitives: GltfPrimitive[] }[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  buffers?: { byteLength: number; uri?: string }[];
  materials?: GltfMaterial[];
  textures?: { source?: number; sampler?: number; extensions?: Record<string, { source?: number }> }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string; name?: string }[];
  samplers?: { magFilter?: number; minFilter?: number; wrapS?: number; wrapT?: number }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  animations?: unknown[];
  skins?: unknown[];
  cameras?: unknown[];
  extensions?: Record<string, unknown>;
  extras?: unknown;
};
export type GlbDocument = { readonly json: GltfJson; readonly bin: Uint8Array | null; readonly byteLength: number };

export class AgamemnonGlbError extends Error {
  constructor(message: string) {
    super(`Invalid Agamemnon GLB: ${message}`);
    this.name = "AgamemnonGlbError";
  }
}

const asBytes = (source: ArrayBuffer | Uint8Array) => source instanceof Uint8Array ? source : new Uint8Array(source);

/** Strict GLB 2.0 container: header, one JSON chunk and at most one BIN chunk. */
export function readGlb(source: ArrayBuffer | Uint8Array): GlbDocument {
  const bytes = asBytes(source);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20) throw new AgamemnonGlbError("shorter than a GLB header");
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new AgamemnonGlbError("missing glTF magic");
  if (view.getUint32(4, true) !== 2) throw new AgamemnonGlbError("only glTF binary version 2 is supported");
  if (view.getUint32(8, true) !== bytes.byteLength) throw new AgamemnonGlbError("header length does not match the file length");
  let offset = 12;
  let json: GltfJson | null = null;
  let bin: Uint8Array | null = null;
  let chunkIndex = 0;
  while (offset < bytes.byteLength) {
    if (offset + 8 > bytes.byteLength) throw new AgamemnonGlbError("truncated chunk header");
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (length % 4 !== 0 || start + length > bytes.byteLength) throw new AgamemnonGlbError("chunk length is unaligned or exceeds the file");
    if (chunkIndex === 0) {
      if (type !== CHUNK_JSON) throw new AgamemnonGlbError("the first chunk must be JSON");
      try {
        json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + length))) as GltfJson;
      } catch {
        throw new AgamemnonGlbError("JSON chunk is not valid JSON");
      }
      if (typeof json !== "object" || json === null || Array.isArray(json)) throw new AgamemnonGlbError("JSON chunk is not an object");
    } else if (chunkIndex === 1 && type === CHUNK_BIN) {
      bin = bytes.subarray(start, start + length);
    } else {
      throw new AgamemnonGlbError("only one JSON and one BIN chunk are allowed");
    }
    offset = start + length;
    chunkIndex += 1;
  }
  if (!json) throw new AgamemnonGlbError("missing JSON chunk");
  return { json, bin, byteLength: bytes.byteLength };
}

/** Pads JSON with spaces and BIN with zeros, as the GLB specification requires. */
export function writeGlb(json: GltfJson, bin: Uint8Array): Uint8Array {
  const encoded = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(encoded.byteLength / 4) * 4;
  const binLength = Math.ceil(bin.byteLength / 4) * 4;
  const total = 12 + 8 + jsonLength + (binLength ? 8 + binLength : 0);
  const output = new Uint8Array(total);
  const view = new DataView(output.buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, CHUNK_JSON, true);
  output.set(encoded, 20);
  output.fill(0x20, 20 + encoded.byteLength, 20 + jsonLength);
  if (binLength) {
    const binStart = 20 + jsonLength;
    view.setUint32(binStart, binLength, true);
    view.setUint32(binStart + 4, CHUNK_BIN, true);
    output.set(bin, binStart + 8);
  }
  return output;
}

type ComponentArray = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int16Array | Int8Array;
const COMPONENT_TYPES: Record<number, { bytes: number; read: (view: DataView, offset: number) => number; normalize: (value: number) => number }> = {
  5120: { bytes: 1, read: (view, offset) => view.getInt8(offset), normalize: (value) => Math.max(value / 127, -1) },
  5121: { bytes: 1, read: (view, offset) => view.getUint8(offset), normalize: (value) => value / 255 },
  5122: { bytes: 2, read: (view, offset) => view.getInt16(offset, true), normalize: (value) => Math.max(value / 32767, -1) },
  5123: { bytes: 2, read: (view, offset) => view.getUint16(offset, true), normalize: (value) => value / 65535 },
  5125: { bytes: 4, read: (view, offset) => view.getUint32(offset, true), normalize: (value) => value },
  5126: { bytes: 4, read: (view, offset) => view.getFloat32(offset, true), normalize: (value) => value },
};
const TYPE_SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 } as const;
const COMPONENT_CODES = new Map<unknown, number>([
  [Int8Array, 5120], [Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Uint32Array, 5125], [Float32Array, 5126],
]);

export type DecodedAccessor = { readonly values: Float64Array; readonly itemSize: number; readonly count: number; readonly componentType: number; readonly normalized: boolean };

/** Decodes an accessor to plain numbers, honouring stride and normalization. */
export function readAccessor(document: GlbDocument, index: number): DecodedAccessor {
  const accessor = document.json.accessors?.[index];
  if (!accessor) throw new AgamemnonGlbError(`accessor ${index} does not exist`);
  if (accessor.sparse !== undefined) throw new AgamemnonGlbError(`accessor ${index} is sparse`);
  const component = COMPONENT_TYPES[accessor.componentType];
  const itemSize = TYPE_SIZES[accessor.type];
  if (!component || !itemSize || !Number.isInteger(accessor.count) || accessor.count < 0) throw new AgamemnonGlbError(`accessor ${index} has an unknown layout`);
  const values = new Float64Array(accessor.count * itemSize);
  if (accessor.bufferView === undefined) return { values, itemSize, count: accessor.count, componentType: accessor.componentType, normalized: !!accessor.normalized };
  const bufferView = document.json.bufferViews?.[accessor.bufferView];
  if (!bufferView || !document.bin || bufferView.buffer !== 0) throw new AgamemnonGlbError(`accessor ${index} has no embedded buffer view`);
  const viewOffset = bufferView.byteOffset ?? 0;
  if (viewOffset + bufferView.byteLength > document.bin.byteLength) throw new AgamemnonGlbError(`buffer view ${accessor.bufferView} exceeds the BIN chunk`);
  const elementBytes = component.bytes * itemSize;
  const stride = bufferView.byteStride ?? elementBytes;
  const start = viewOffset + (accessor.byteOffset ?? 0);
  if (accessor.count && start + stride * (accessor.count - 1) + elementBytes > viewOffset + bufferView.byteLength) {
    throw new AgamemnonGlbError(`accessor ${index} exceeds its buffer view`);
  }
  const view = new DataView(document.bin.buffer, document.bin.byteOffset, document.bin.byteLength);
  for (let element = 0; element < accessor.count; element += 1) {
    for (let item = 0; item < itemSize; item += 1) {
      const raw = component.read(view, start + element * stride + item * component.bytes);
      values[element * itemSize + item] = accessor.normalized ? component.normalize(raw) : raw;
    }
  }
  return { values, itemSize, count: accessor.count, componentType: accessor.componentType, normalized: !!accessor.normalized };
}

/** Width and height from a PNG, JPEG or WebP header, without decoding pixels. */
export function imageDimensions(bytes: Uint8Array): { mimeType: string; width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  if (bytes.byteLength >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && ascii(12, 4) === "IHDR") {
    return { mimeType: "image/png", width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.byteLength >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.byteLength) {
      if (bytes[offset] !== 0xff) return null;
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      const length = view.getUint16(offset + 2);
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { mimeType: "image/jpeg", height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
      }
      offset += 2 + length;
    }
    return null;
  }
  if (bytes.byteLength >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { mimeType: "image/webp", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      return {
        mimeType: "image/webp",
        width: 1 + (((bytes[22] & 0x3f) << 8) | bytes[21]),
        height: 1 + (((bytes[24] & 0x0f) << 10) | (bytes[23] << 2) | ((bytes[22] & 0xc0) >> 6)),
      };
    }
    if (chunk === "VP8X") {
      return {
        mimeType: "image/webp",
        width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      };
    }
  }
  return null;
}

/** Cheap runtime gate: three.js warns, rather than fails, on unknown extensions. */
export function glbExtensionProblems(json: GltfJson): string[] {
  const problems: string[] = [];
  const allowed = new Set<string>(AGAMEMNON_ALLOWED_EXTENSIONS);
  const used = new Set(json.extensionsUsed ?? []);
  for (const name of json.extensionsRequired ?? []) {
    if (!allowed.has(name)) problems.push(`required extension ${name} is outside contract v1`);
    if (!used.has(name)) problems.push(`required extension ${name} is not listed in extensionsUsed`);
  }
  for (const name of used) if (!allowed.has(name)) problems.push(`extension ${name} is outside contract v1`);
  return problems;
}

type Matrix = Float64Array;
const identity = (): Matrix => Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Float64Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[column * 4 + k];
      out[column * 4 + row] = sum;
    }
  }
  return out;
}
function nodeMatrix(node: GltfNode): Matrix {
  if (node.matrix) return Float64Array.from(node.matrix);
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return Float64Array.from([
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}

export type AgamemnonGlbImage = {
  readonly index: number; readonly mimeType: string | null; readonly bytes: number;
  readonly width: number | null; readonly height: number | null; readonly roles: readonly AgamemnonTextureRole[];
};
export type AgamemnonGlbMaterial = { readonly name: string; readonly alphaMode: string; readonly doubleSided: boolean };
export type AgamemnonGlbInspection = {
  readonly problems: readonly string[];
  readonly triangles: number;
  readonly vertices: number;
  readonly draws: number;
  readonly materials: readonly AgamemnonGlbMaterial[];
  readonly bounds: { readonly min: Vec3; readonly max: Vec3 } | null;
  readonly images: readonly AgamemnonGlbImage[];
  readonly extensionsUsed: readonly string[];
  readonly extensionsRequired: readonly string[];
  /** Areas are world-space square metres of the delivered triangles. */
  readonly patches: { readonly areas: readonly number[]; readonly components: readonly number[]; readonly missing: readonly number[] };
  readonly totalArea: number;
};

class DisjointSet {
  private readonly parent: number[] = [];
  add(): number { this.parent.push(this.parent.length); return this.parent.length - 1; }
  find(node: number): number {
    let root = node;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[node] !== root) { const next = this.parent[node]; this.parent[node] = root; node = next; }
    return root;
  }
  union(a: number, b: number) { const ra = this.find(a); const rb = this.find(b); if (ra !== rb) this.parent[rb] = ra; }
  get size() { return this.parent.length; }
}

function textureBindings(material: GltfMaterial): [AgamemnonTextureRole, TextureInfo][] {
  const bindings: [AgamemnonTextureRole, TextureInfo | undefined][] = [
    ["baseColor", material.pbrMetallicRoughness?.baseColorTexture],
    ["metallicRoughness", material.pbrMetallicRoughness?.metallicRoughnessTexture],
    ["normal", material.normalTexture],
    ["occlusion", material.occlusionTexture],
    ["emissive", material.emissiveTexture],
    ["sheenColor", material.extensions?.KHR_materials_sheen?.sheenColorTexture as TextureInfo | undefined],
    ["sheenRoughness", material.extensions?.KHR_materials_sheen?.sheenRoughnessTexture as TextureInfo | undefined],
    ["specular", material.extensions?.KHR_materials_specular?.specularTexture as TextureInfo | undefined],
    ["specularColor", material.extensions?.KHR_materials_specular?.specularColorTexture as TextureInfo | undefined],
    ["clearcoat", material.extensions?.KHR_materials_clearcoat?.clearcoatTexture as TextureInfo | undefined],
    ["clearcoatRoughness", material.extensions?.KHR_materials_clearcoat?.clearcoatRoughnessTexture as TextureInfo | undefined],
    ["clearcoatNormal", material.extensions?.KHR_materials_clearcoat?.clearcoatNormalTexture as TextureInfo | undefined],
  ];
  return bindings.filter((binding): binding is [AgamemnonTextureRole, TextureInfo] => binding[1] !== undefined);
}

/**
 * Applies every structural GLB rule and measures what the browser will draw:
 * triangles, draws, materials, world bounds, embedded images and reveal patches.
 */
export function inspectAgamemnonGlb(source: ArrayBuffer | Uint8Array, { patchCount }: { patchCount?: number } = {}): AgamemnonGlbInspection {
  const problems: string[] = [];
  const empty: AgamemnonGlbInspection = {
    problems, triangles: 0, vertices: 0, draws: 0, materials: [], bounds: null, images: [],
    extensionsUsed: [], extensionsRequired: [], patches: { areas: [], components: [], missing: [] }, totalArea: 0,
  };
  let document: GlbDocument;
  try {
    document = readGlb(source);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
    return empty;
  }
  const { json } = document;
  if (json.asset?.version !== "2.0") problems.push("asset.version must be 2.0");
  for (const key of ["animations", "skins", "cameras"] as const) if (json[key]?.length) problems.push(`${key} are not allowed in a static sculpture`);
  problems.push(...glbExtensionProblems(json));
  const buffer = json.buffers?.length === 1 ? json.buffers[0] : undefined;
  if (!buffer || buffer.uri !== undefined) problems.push("exactly one embedded buffer (the BIN chunk) is required");
  else if (!document.bin || buffer.byteLength > document.bin.byteLength) problems.push("the buffer is longer than the BIN chunk");

  const images: { index: number; mimeType: string | null; bytes: number; width: number | null; height: number | null; roles: Set<AgamemnonTextureRole> }[] = [];
  (json.images ?? []).forEach((image, index) => {
    const entry = { index, mimeType: image.mimeType ?? null, bytes: 0, width: null as number | null, height: null as number | null, roles: new Set<AgamemnonTextureRole>() };
    images.push(entry);
    if (image.uri !== undefined || image.bufferView === undefined) { problems.push(`image ${index} must be embedded in a buffer view`); return; }
    const view = json.bufferViews?.[image.bufferView];
    if (!view || !document.bin || (view.byteOffset ?? 0) + view.byteLength > document.bin.byteLength) { problems.push(`image ${index} has an invalid buffer view`); return; }
    const bytes = document.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    entry.bytes = bytes.byteLength;
    const header = imageDimensions(bytes);
    if (!header) { problems.push(`image ${index} is not a PNG, JPEG or WebP image`); return; }
    if (header.mimeType !== image.mimeType) problems.push(`image ${index} declares ${String(image.mimeType)} but contains ${header.mimeType}`);
    entry.width = header.width;
    entry.height = header.height;
  });

  const textureImage = (textureIndex: number | undefined, path: string): number | null => {
    const texture = textureIndex === undefined ? undefined : json.textures?.[textureIndex];
    if (!texture) { problems.push(`${path} names a missing texture`); return null; }
    const webp = texture.extensions?.EXT_texture_webp?.source;
    if ((texture.source === undefined) === (webp === undefined)) { problems.push(`${path}: texture ${textureIndex} must have exactly one image source`); return null; }
    const imageIndex = (webp ?? texture.source) as number;
    const image = images[imageIndex];
    if (!image) { problems.push(`${path}: texture ${textureIndex} names a missing image`); return null; }
    if (webp !== undefined && image.mimeType !== "image/webp") problems.push(`${path}: EXT_texture_webp must reference a WebP image`);
    if (webp === undefined && image.mimeType === "image/webp") problems.push(`${path}: WebP images need EXT_texture_webp`);
    return imageIndex;
  };

  const materialRules = (json.materials ?? []).map((material, index) => {
    const path = `material ${index} (${material.name ?? "unnamed"})`;
    if (!(AGAMEMNON_MATERIAL_SLOTS as readonly string[]).includes(material.name ?? "")) problems.push(`${path} must be named after a material slot`);
    const alphaMode = material.alphaMode ?? "OPAQUE";
    if (alphaMode !== "OPAQUE" && alphaMode !== "MASK") problems.push(`${path} uses alphaMode ${alphaMode}; only OPAQUE or MASK are allowed`);
    let texCoord1 = false;
    for (const [role, info] of textureBindings(material)) {
      const imageIndex = textureImage(info.index, `${path} ${role}`);
      if (imageIndex !== null) images[imageIndex].roles.add(role);
      if ((info.texCoord ?? 0) === 1) texCoord1 = true;
      else if ((info.texCoord ?? 0) !== 0) problems.push(`${path} ${role} uses an unsupported texCoord`);
    }
    return { name: material.name ?? "", alphaMode, doubleSided: material.doubleSided === true, normal: material.normalTexture !== undefined, texCoord1 };
  });
  for (const image of images) {
    const spaces = new Set([...image.roles].map((role) => AGAMEMNON_TEXTURE_ROLES[role]));
    if (spaces.size > 1) problems.push(`image ${image.index} is bound as both colour and linear data`);
    if (!image.roles.size) problems.push(`image ${image.index} is embedded but never bound to a material`);
  }

  const scene = json.scenes?.[json.scene ?? 0];
  if (!scene?.nodes?.length) problems.push("the default scene has no nodes");
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const patchAreas: number[] = [];
  const patchOf: number[] = [];
  const welded = new Map<string, number>();
  const sets = new DisjointSet();
  const usedMaterials = new Set<number>();
  let triangles = 0;
  let vertices = 0;
  let draws = 0;
  let totalArea = 0;
  let maxPatch = -1;
  const visited = new Set<number>();
  const walk = (nodeIndex: number, parent: Matrix) => {
    const node = json.nodes?.[nodeIndex];
    if (!node || visited.has(nodeIndex)) { problems.push(`node ${nodeIndex} is missing or reached twice`); return; }
    visited.add(nodeIndex);
    if (node.skin !== undefined || node.camera !== undefined) problems.push(`node ${nodeIndex} carries a skin or camera`);
    if (node.extensions && Object.keys(node.extensions).length) problems.push(`node ${nodeIndex} uses node extensions (lights or instancing are not allowed)`);
    const world = multiply(parent, nodeMatrix(node));
    if (node.mesh !== undefined) {
      const mesh = json.meshes?.[node.mesh];
      if (!mesh) problems.push(`node ${nodeIndex} names a missing mesh`);
      mesh?.primitives.forEach((primitive, primitiveIndex) => {
        const path = `mesh ${node.mesh} primitive ${primitiveIndex}`;
        draws += 1;
        if ((primitive.mode ?? TRIANGLES) !== TRIANGLES) { problems.push(`${path} is not a triangle list`); return; }
        if (primitive.targets?.length) problems.push(`${path} has morph targets`);
        if (primitive.extensions && Object.keys(primitive.extensions).length) problems.push(`${path} uses primitive extensions (compression is outside contract v1)`);
        for (const name of Object.keys(primitive.attributes)) if (!ALLOWED_ATTRIBUTES.has(name)) problems.push(`${path} has attribute ${name}, which the contract does not allow`);
        for (const name of REQUIRED_ATTRIBUTES) if (primitive.attributes[name] === undefined) problems.push(`${path} is missing ${name}`);
        const material = primitive.material === undefined ? undefined : materialRules[primitive.material];
        if (!material) problems.push(`${path} has no material`);
        else {
          usedMaterials.add(primitive.material!);
          if (material.normal && primitive.attributes.TANGENT === undefined) problems.push(`${path} uses a normal map without TANGENT`);
          if (material.texCoord1 && primitive.attributes.TEXCOORD_1 === undefined) problems.push(`${path} binds TEXCOORD_1 without providing it`);
        }
        if (primitive.indices === undefined) { problems.push(`${path} must be indexed`); return; }
        if (REQUIRED_ATTRIBUTES.some((name) => primitive.attributes[name] === undefined)) return;
        let positions: DecodedAccessor;
        let indices: DecodedAccessor;
        let patchIds: DecodedAccessor;
        try {
          positions = readAccessor(document, primitive.attributes.POSITION);
          indices = readAccessor(document, primitive.indices);
          patchIds = readAccessor(document, primitive.attributes[AGAMEMNON_PATCH_ATTRIBUTE]);
          for (const [name, accessorIndex] of Object.entries(primitive.attributes)) {
            const accessor = json.accessors?.[accessorIndex];
            const expected = ATTRIBUTE_TYPES[name];
            if (!accessor || accessor.count !== positions.count) problems.push(`${path} ${name} does not have one value per vertex`);
            else if (expected && accessor.type !== expected) problems.push(`${path} ${name} must be ${expected}`);
            else if (name === "COLOR_0" && accessor.type !== "VEC3" && accessor.type !== "VEC4") problems.push(`${path} COLOR_0 must be VEC3 or VEC4`);
            if (accessor) readAccessor(document, accessorIndex);
          }
        } catch (error) {
          problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
          return;
        }
        if (positions.itemSize !== 3) { problems.push(`${path} POSITION must be VEC3`); return; }
        const patchAccessor = json.accessors![primitive.attributes[AGAMEMNON_PATCH_ATTRIBUTE]];
        if (![5121, 5123, 5126].includes(patchAccessor.componentType) || patchAccessor.normalized) problems.push(`${path} ${AGAMEMNON_PATCH_ATTRIBUTE} must be unnormalized unsigned byte, unsigned short or float`);
        if (indices.itemSize !== 1 || ![5121, 5123, 5125].includes(indices.componentType)) { problems.push(`${path} indices must be unsigned scalars`); return; }
        if (indices.count % 3 !== 0) { problems.push(`${path} index count is not a multiple of three`); return; }
        vertices += positions.count;
        triangles += indices.count / 3;
        const world3 = new Float64Array(positions.count * 3);
        for (let vertex = 0; vertex < positions.count; vertex += 1) {
          const x = positions.values[vertex * 3];
          const y = positions.values[vertex * 3 + 1];
          const z = positions.values[vertex * 3 + 2];
          if (![x, y, z].every(Number.isFinite)) { problems.push(`${path} has a non-finite position`); return; }
          for (let axis = 0; axis < 3; axis += 1) {
            const value = world[axis] * x + world[4 + axis] * y + world[8 + axis] * z + world[12 + axis];
            world3[vertex * 3 + axis] = value;
            if (value < min[axis]) min[axis] = value;
            if (value > max[axis]) max[axis] = value;
          }
        }
        let patchProblem = false;
        for (let triangle = 0; triangle < indices.count; triangle += 3) {
          const corners = [indices.values[triangle], indices.values[triangle + 1], indices.values[triangle + 2]];
          if (corners.some((corner) => corner >= positions.count)) { problems.push(`${path} indexes past its vertices`); return; }
          const id = patchIds.values[corners[0]];
          if (!patchProblem && (!Number.isInteger(id) || id < 0 || (patchCount !== undefined && id >= patchCount))) {
            problems.push(`${path} has a patch id outside 0…${patchCount === undefined ? "N" : patchCount - 1}`);
            patchProblem = true;
          }
          if (!patchProblem && (patchIds.values[corners[1]] !== id || patchIds.values[corners[2]] !== id)) {
            problems.push(`${path} has a triangle whose vertices carry different patch ids`);
            patchProblem = true;
          }
          if (patchProblem) continue;
          const [a, b, c] = corners.map((corner) => [world3[corner * 3], world3[corner * 3 + 1], world3[corner * 3 + 2]]);
          const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
          const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
          const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
          totalArea += area;
          patchAreas[id] = (patchAreas[id] ?? 0) + area;
          if (id > maxPatch) maxPatch = id;
          const nodes = [a, b, c].map((point) => {
            const key = `${id}|${Math.round(point[0] / AGAMEMNON_WELD_METRES)}|${Math.round(point[1] / AGAMEMNON_WELD_METRES)}|${Math.round(point[2] / AGAMEMNON_WELD_METRES)}`;
            let node = welded.get(key);
            if (node === undefined) { node = sets.add(); patchOf[node] = id; welded.set(key, node); }
            return node;
          });
          sets.union(nodes[0], nodes[1]);
          sets.union(nodes[0], nodes[2]);
        }
      });
    }
    for (const child of node.children ?? []) walk(child, world);
  };
  for (const root of scene?.nodes ?? []) walk(root, identity());

  const count = patchCount ?? maxPatch + 1;
  const components = new Array<number>(Math.max(count, maxPatch + 1)).fill(0);
  for (let node = 0; node < sets.size; node += 1) if (sets.find(node) === node) components[patchOf[node]] += 1;
  const missing: number[] = [];
  for (let id = 0; id < count; id += 1) if (!patchAreas[id]) missing.push(id);
  return {
    problems,
    triangles,
    vertices,
    draws,
    materials: [...usedMaterials].sort((a, b) => a - b).map((index) => ({ name: materialRules[index].name, alphaMode: materialRules[index].alphaMode, doubleSided: materialRules[index].doubleSided })),
    bounds: Number.isFinite(min[0]) ? { min, max } : null,
    images: images.map((image) => ({ ...image, roles: [...image.roles].sort() })),
    extensionsUsed: json.extensionsUsed ?? [],
    extensionsRequired: json.extensionsRequired ?? [],
    patches: { areas: Array.from({ length: count }, (_, id) => patchAreas[id] ?? 0), components: components.slice(0, count), missing },
    totalArea,
  };
}

/** Cross-checks a profile's GLB against what its manifest promises. */
export function compareGlbWithManifest(inspection: AgamemnonGlbInspection, manifest: AgamemnonManifest, quality: AgamemnonQuality): string[] {
  const problems = [...inspection.problems];
  const profile = manifest.profiles[quality];
  const path = `profiles.${quality}`;
  if (inspection.triangles !== profile.triangles) problems.push(`${path} declares ${profile.triangles} triangles; the GLB draws ${inspection.triangles}`);
  if (inspection.draws !== profile.draws) problems.push(`${path} declares ${profile.draws} draws; the GLB has ${inspection.draws}`);
  if (profile.vertices !== undefined && inspection.vertices !== profile.vertices) problems.push(`${path} declares ${profile.vertices} vertices; the GLB has ${inspection.vertices}`);
  const slots = new Map(manifest.materials.map((material) => [material.slot as string, material]));
  const used = new Set(inspection.materials.map((material) => material.name));
  for (const material of inspection.materials) {
    const declared = slots.get(material.name);
    if (!declared) problems.push(`${path} draws material ${material.name}, which the manifest does not list`);
    else if (declared.alphaMode !== material.alphaMode || declared.doubleSided !== material.doubleSided) problems.push(`${path} material ${material.name} disagrees with the manifest's alphaMode/doubleSided`);
  }
  for (const slot of slots.keys()) if (!used.has(slot)) problems.push(`${path} never draws listed material ${slot}`);
  const textures = new Map(profile.textures.map((texture) => [texture.image, texture]));
  for (const image of inspection.images) {
    const declared = textures.get(image.index);
    if (!declared) { problems.push(`${path} embeds image ${image.index} without describing it`); continue; }
    if (declared.mimeType !== image.mimeType || declared.width !== image.width || declared.height !== image.height || declared.bytes !== image.bytes) {
      problems.push(`${path} image ${image.index} is ${image.mimeType} ${image.width}×${image.height}, ${image.bytes} bytes; the manifest says ${declared.mimeType} ${declared.width}×${declared.height}, ${declared.bytes} bytes`);
    }
    if ([...declared.roles].sort().join() !== [...image.roles].join()) problems.push(`${path} image ${image.index} roles ${image.roles.join("/")} differ from the manifest's ${declared.roles.join("/")}`);
  }
  for (const texture of profile.textures) if (!inspection.images.some((image) => image.index === texture.image)) problems.push(`${path} describes image ${texture.image}, which the GLB does not embed`);
  if (!inspection.bounds) problems.push(`${path} has no measurable geometry`);
  else {
    const diagonal = Math.hypot(...manifest.bounds.max.map((value, axis) => value - manifest.bounds.min[axis]));
    const tolerance = diagonal * 0.002;
    const off = [...inspection.bounds.min.map((value, axis) => Math.abs(value - manifest.bounds.min[axis])), ...inspection.bounds.max.map((value, axis) => Math.abs(value - manifest.bounds.max[axis]))];
    if (off.some((value) => value > tolerance)) problems.push(`${path} geometry bounds differ from the manifest by up to ${Math.max(...off).toFixed(4)} m`);
  }
  const areas = manifest.reveal.patches.areas;
  if (inspection.patches.missing.length) problems.push(`${path} omits patches ${inspection.patches.missing.slice(0, 8).join(", ")}${inspection.patches.missing.length > 8 ? "…" : ""}`);
  if (inspection.patches.areas.length > areas.length) problems.push(`${path} uses patch ids beyond the manifest's ${areas.length}`);
  const split = inspection.patches.components.map((count, id) => [id, count]).filter(([, count]) => count > 1);
  if (split.length) problems.push(`${path} patches are not single connected pieces: ${split.slice(0, 6).map(([id, count]) => `${id} (${count})`).join(", ")}${split.length > 6 ? "…" : ""}`);
  const mismatched = areas.map((area, id) => [id, area, inspection.patches.areas[id] ?? 0] as const)
    .filter(([, area, delivered]) => delivered > 0 && (delivered < area * 0.5 || delivered > area * 2) && Math.abs(delivered - area) > manifest.reveal.totalArea * 0.001);
  if (mismatched.length) problems.push(`${path} patch areas disagree with the source: ${mismatched.slice(0, 6).map(([id, area, delivered]) => `${id} ${delivered.toFixed(4)} vs ${area.toFixed(4)}`).join(", ")}`);
  if (Math.abs(inspection.totalArea - manifest.reveal.totalArea) > manifest.reveal.totalArea * 0.05) {
    problems.push(`${path} surface area ${inspection.totalArea.toFixed(4)} m² is not within 5% of the source ${manifest.reveal.totalArea.toFixed(4)} m²`);
  }
  return problems;
}

type Indexable = ComponentArray;
/** Minimal GLB assembly for tests and the temporary fixture. */
export function createGlbBuilder() {
  const parts: Uint8Array[] = [];
  let byteLength = 0;
  const bufferViews: GltfBufferView[] = [];
  const accessors: GltfAccessor[] = [];
  const images: NonNullable<GltfJson["images"]> = [];
  const append = (bytes: Uint8Array) => {
    const padding = (4 - (byteLength % 4)) % 4;
    if (padding) { parts.push(new Uint8Array(padding)); byteLength += padding; }
    const offset = byteLength;
    parts.push(bytes);
    byteLength += bytes.byteLength;
    return offset;
  };
  const bufferView = (bytes: Uint8Array, target?: number): number => {
    const byteOffset = append(bytes);
    bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  return {
    bufferView,
    accessor(array: Indexable, type: GltfAccessor["type"], { target, bounds = false, normalized = false }: { target?: number; bounds?: boolean; normalized?: boolean } = {}): number {
      const componentType = COMPONENT_CODES.get(array.constructor);
      if (componentType === undefined) throw new TypeError("Unsupported accessor array type");
      const itemSize = TYPE_SIZES[type];
      const view = bufferView(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), target);
      const accessor: GltfAccessor = { bufferView: view, componentType, count: array.length / itemSize, type, ...(normalized ? { normalized } : {}) };
      if (bounds) {
        const minimum = new Array<number>(itemSize).fill(Infinity);
        const maximum = new Array<number>(itemSize).fill(-Infinity);
        for (let index = 0; index < array.length; index += 1) {
          minimum[index % itemSize] = Math.min(minimum[index % itemSize], array[index]);
          maximum[index % itemSize] = Math.max(maximum[index % itemSize], array[index]);
        }
        accessor.min = minimum.map((value) => Math.fround(value));
        accessor.max = maximum.map((value) => Math.fround(value));
      }
      accessors.push(accessor);
      return accessors.length - 1;
    },
    image(bytes: Uint8Array, mimeType: string, name?: string): number {
      images.push({ bufferView: bufferView(bytes), mimeType, ...(name ? { name } : {}) });
      return images.length - 1;
    },
    build(json: Omit<GltfJson, "bufferViews" | "accessors" | "buffers" | "images">): Uint8Array {
      const bin = new Uint8Array(Math.ceil(byteLength / 4) * 4);
      let offset = 0;
      for (const part of parts) { bin.set(part, offset); offset += part.byteLength; }
      return writeGlb({ ...json, ...(images.length ? { images } : {}), accessors, bufferViews, buffers: [{ byteLength: bin.byteLength }] }, bin);
    },
  };
}
