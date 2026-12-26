/**
 * Temporary geometry fixture for the Agamemnon viewer (plan task O2).
 *
 * Plain, deliberately abstract shapes stand in for the figure while the real
 * sculpture is authored: a plinth, a turned column, a sphere "helmet", a domed
 * shield and a sword on a gripping block. It exists only to exercise the GLB
 * contract, loader, camera, inspection regions, colour spaces, tangents,
 * environment lighting and disposal. It is never the sculpture, and its
 * manifest says so (`status: "fixture"` plus a notice the viewer shows).
 *
 * Deterministic: the same code always yields the same bytes, and
 * `agamemnon-fixture.test.ts` compares them with `public/agamemnon-fixture/`.
 */

import { createGlbBuilder, type GltfJson, type GltfMaterial, type GltfPrimitive } from "../agamemnon-glb";
import {
  AGAMEMNON_DEFAULT_CAMERA,
  AGAMEMNON_DEFAULT_LOOK,
  AGAMEMNON_MANIFEST_SCHEMA,
  AGAMEMNON_MANIFEST_VERSION,
  AGAMEMNON_PATCH_ATTRIBUTE,
  type AgamemnonMaterialSlot,
  type AgamemnonQuality,
} from "../agamemnon-manifest";
import { encodePng, encodeRgbe } from "./agamemnon-encoders";

export const FIXTURE_DIRECTORY = "/agamemnon-fixture";
export const FIXTURE_NOTICE = "Fixture, not the sculpture";
export const FIXTURE_GENERATOR = "src/components/home/agamemnon/fixture/agamemnon-fixture.ts";
const FIXTURE_DATE = "2026-10-03T00:00:00.000Z";

type V3 = [number, number, number];
const add = (a: readonly number[], b: readonly number[]): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: readonly number[], s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: readonly number[]) => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: readonly number[]): V3 => {
  const size = length(a);
  return size > 1e-12 ? scale(a, 1 / size) : [0, 1, 0];
};
const rotateY = (point: readonly number[], angle: number): V3 => [
  point[0] * Math.cos(angle) + point[2] * Math.sin(angle), point[1], -point[0] * Math.sin(angle) + point[2] * Math.cos(angle),
];
const TAU = Math.PI * 2;

/** Catmull-Rom through profile points [radius, height], for smooth turned forms. */
function profileAt(points: readonly (readonly [number, number])[], t: number): [number, number] {
  const segments = points.length - 1;
  const position = Math.max(0, Math.min(segments, t * segments));
  const index = Math.min(segments - 1, Math.floor(position));
  const local = position - index;
  const p0 = points[Math.max(0, index - 1)];
  const p1 = points[index];
  const p2 = points[index + 1];
  const p3 = points[Math.min(segments, index + 2)];
  const spline = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * local
    + (2 * a - 5 * b + 4 * c - d) * local ** 2 + (-a + 3 * b - 3 * c + d) * local ** 3);
  return [spline(p0[0], p1[0], p2[0], p3[0]), spline(p0[1], p1[1], p2[1], p3[1])];
}

type Surface = {
  name: string;
  slot: AgamemnonMaterialSlot;
  /** Parametric position over [0, 1]²; u runs around, v along. */
  position: (u: number, v: number) => V3;
  /** Roughly outward direction, used to orient triangles and at poles. */
  outward: (u: number, v: number) => V3;
  /** Patches across u and v, each a connected grid block. */
  patches: readonly [number, number];
  /** Corner parameters in v where the profile bends sharply: patch edges sit there. */
  vBreaks?: readonly number[];
  uvRepeat: readonly [number, number];
  region?: "helmet" | "swordHand" | "shield";
};

function lathe(name: string, slot: AgamemnonMaterialSlot, points: readonly (readonly [number, number])[], options: {
  center?: V3; depthScale?: number; patches: [number, number]; uvRepeat?: [number, number]; region?: Surface["region"]; smooth?: boolean;
}): Surface {
  const center = options.center ?? [0, 0, 0];
  const depthScale = options.depthScale ?? 1;
  const at = (v: number) => options.smooth === false ? linearProfile(points, v) : profileAt(points, v);
  return {
    name,
    slot,
    position: (u, v) => {
      const [radius, height] = at(v);
      return add(center, [Math.sin(u * TAU) * radius, height, Math.cos(u * TAU) * radius * depthScale]);
    },
    outward: (u, v) => {
      // The profile normal (dy, −dr) of a bottom-to-top profile points out of the solid.
      const before = at(Math.max(0, v - 1e-3));
      const after = at(Math.min(1, v + 1e-3));
      const dr = after[0] - before[0];
      const dy = after[1] - before[1];
      if (Math.hypot(dr, dy) < 1e-12) return normalize([Math.sin(u * TAU), 0, Math.cos(u * TAU)]);
      return normalize([Math.sin(u * TAU) * dy, -dr, Math.cos(u * TAU) * dy * depthScale]);
    },
    patches: options.patches,
    vBreaks: options.smooth === false ? points.slice(1, -1).map((_, index) => (index + 1) / (points.length - 1)) : undefined,
    uvRepeat: options.uvRepeat ?? [4, 4],
    region: options.region,
  };
}

function linearProfile(points: readonly (readonly [number, number])[], t: number): [number, number] {
  const segments = points.length - 1;
  const position = Math.max(0, Math.min(segments, t * segments));
  const index = Math.min(segments - 1, Math.floor(position));
  const local = position - index;
  return [points[index][0] + (points[index + 1][0] - points[index][0]) * local, points[index][1] + (points[index + 1][1] - points[index][1]) * local];
}

function sphere(name: string, slot: AgamemnonMaterialSlot, center: V3, radii: V3, patches: [number, number], region?: Surface["region"]): Surface {
  const point = (u: number, v: number): V3 => {
    const polar = Math.PI * (1 - v);
    return [Math.sin(polar) * Math.sin(u * TAU) * radii[0], Math.cos(polar) * radii[1], Math.sin(polar) * Math.cos(u * TAU) * radii[2]];
  };
  return {
    name,
    slot,
    position: (u, v) => add(center, point(u, v)),
    outward: (u, v) => {
      const p = point(u, v);
      return normalize([p[0] / radii[0] ** 2, p[1] / radii[1] ** 2, p[2] / radii[2] ** 2]);
    },
    patches,
    uvRepeat: [4, 2],
    region,
  };
}

/**
 * A tube around a smooth curve; `radius(t)` is [across, along the curve
 * normal]. Ends taper nearly shut, so no open tube end shows through.
 */
function tube(name: string, slot: AgamemnonMaterialSlot, curve: (t: number) => V3, radius: (t: number) => [number, number], patches: [number, number], region?: Surface["region"], closed = false): Surface {
  const taper = (t: number) => closed ? 1 : Math.max(0.04, Math.sqrt(Math.min(1, Math.sin(Math.PI * t) * 4)));
  const frame = (t: number) => {
    const tangent = normalize(sub(curve(Math.min(1, t + 1e-3)), curve(Math.max(0, t - 1e-3))));
    const reference: V3 = Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const binormal = normalize(cross(tangent, reference));
    const normal = cross(binormal, tangent);
    return { normal, binormal, tangent };
  };
  const ring = (u: number, t: number) => {
    const { normal, binormal } = frame(t);
    const [across, along] = radius(t);
    return add(scale(normal, Math.cos(u * TAU) * along * taper(t)), scale(binormal, Math.sin(u * TAU) * across * taper(t)));
  };
  return {
    name,
    slot,
    position: (u, v) => add(curve(v), ring(u, v)),
    outward: (u, v) => {
      const offset = ring(u, v);
      // At a shut end the surface faces along the curve.
      if (length(offset) < 1e-4) return scale(frame(v).tangent, v < 0.5 ? -1 : 1);
      return normalize(offset);
    },
    patches,
    uvRepeat: [2, 4],
    region,
  };
}

type Built = {
  positions: number[];
  normals: number[];
  uvs: number[];
  tangents: number[];
  patches: number[];
  indices: number[];
};

type PartRecord = { name: string; slot: AgamemnonMaterialSlot; region?: Surface["region"]; firstPatch: number; patchCount: number; min: V3; max: V3 };

/** Tessellates each patch as its own grid, with one-sided derivatives at patch edges. */
function tessellate(surfaces: readonly Surface[], segmentsPerPatch: readonly [number, number]) {
  const bySlot = new Map<AgamemnonMaterialSlot, Built>();
  const parts: PartRecord[] = [];
  const patchAreas: number[] = [];
  const patchNames: string[] = [];
  let patchId = 0;
  for (const surface of surfaces) {
    const built = bySlot.get(surface.slot) ?? { positions: [], normals: [], uvs: [], tangents: [], patches: [], indices: [] };
    bySlot.set(surface.slot, built);
    const record: PartRecord = { name: surface.name, slot: surface.slot, region: surface.region, firstPatch: patchId, patchCount: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const vEdges = [0, ...(surface.vBreaks ?? []), 1];
    const vSpans: [number, number][] = [];
    for (let band = 0; band < vEdges.length - 1; band += 1) {
      const count = Math.max(1, Math.round(surface.patches[1] * (vEdges[band + 1] - vEdges[band])));
      for (let piece = 0; piece < count; piece += 1) {
        vSpans.push([vEdges[band] + (vEdges[band + 1] - vEdges[band]) * piece / count, vEdges[band] + (vEdges[band + 1] - vEdges[band]) * (piece + 1) / count]);
      }
    }
    for (let pu = 0; pu < surface.patches[0]; pu += 1) {
      const u0 = pu / surface.patches[0];
      const u1 = (pu + 1) / surface.patches[0];
      for (const [pvIndex, [v0, v1]] of vSpans.entries()) {
        const [su, sv] = segmentsPerPatch;
        const base = built.positions.length / 3;
        const grid: { p: V3; n: V3; t: V3; w: number }[] = [];
        for (let j = 0; j <= sv; j += 1) {
          for (let i = 0; i <= su; i += 1) {
            const u = u0 + (u1 - u0) * i / su;
            const v = v0 + (v1 - v0) * j / sv;
            const p = surface.position(u, v);
            const hu = (u1 - u0) * 1e-3;
            const hv = (v1 - v0) * 1e-3;
            const du = sub(surface.position(Math.min(u1, u + hu), v), surface.position(Math.max(u0, u - hu), v));
            const dv = sub(surface.position(u, Math.min(v1, v + hv)), surface.position(u, Math.max(v0, v - hv)));
            const outward = surface.outward(u, v);
            let normal = cross(du, dv);
            if (length(normal) < 1e-14) normal = outward;
            normal = normalize(normal);
            if (dot(normal, outward) < 0) normal = scale(normal, -1);
            let tangent = length(du) > 1e-14 ? normalize(sub(du, scale(normal, dot(du, normal)))) : normalize(cross([0, 1, 0], normal));
            if (length(tangent) < 1e-9) tangent = [1, 0, 0];
            const handedness = dot(cross(normal, tangent), dv) < 0 ? -1 : 1;
            grid.push({ p, n: normal, t: tangent, w: handedness });
            built.positions.push(...p);
            built.normals.push(...normal);
            built.uvs.push(u * surface.uvRepeat[0], v * surface.uvRepeat[1]);
            built.tangents.push(...tangent, handedness);
            built.patches.push(patchId);
            for (let axis = 0; axis < 3; axis += 1) {
              record.min[axis] = Math.min(record.min[axis], p[axis]);
              record.max[axis] = Math.max(record.max[axis], p[axis]);
            }
          }
        }
        let area = 0;
        for (let j = 0; j < sv; j += 1) {
          for (let i = 0; i < su; i += 1) {
            const a = j * (su + 1) + i;
            const b = a + 1;
            const c = a + su + 1;
            const d = c + 1;
            for (const [x, y, z] of [[a, b, d], [a, d, c]]) {
              const face = cross(sub(grid[y].p, grid[x].p), sub(grid[z].p, grid[x].p));
              const faceArea = length(face) / 2;
              area += faceArea;
              // Wind each triangle so its face agrees with the outward vertex normals.
              const flip = dot(face, add(add(grid[x].n, grid[y].n), grid[z].n)) < 0;
              built.indices.push(base + x, flip ? base + z : base + y, flip ? base + y : base + z);
            }
          }
        }
        patchAreas.push(area);
        patchNames.push(`${surface.name}-${pu}-${pvIndex}`);
        record.patchCount += 1;
        patchId += 1;
      }
    }
    parts.push(record);
  }
  return { bySlot, parts, patchAreas, patchNames };
}

/** The abstract stand-in, with a front at +Z, a shield on +X and a sword on −X. */
function fixtureSurfaces(): Surface[] {
  const shieldCenter: V3 = [0.42, 1.06, 0.1];
  const shieldYaw = 0.42;
  const shieldPoint = (local: V3) => add(shieldCenter, rotateY(local, shieldYaw));
  // A shallow spherical cap: rim radius 0.36 m, depth 0.075 m.
  const capRadius = 0.9;
  const cap = (u: number, v: number, offset: number): V3 => {
    const polar = Math.asin(0.36 / capRadius) * v;
    const r = (capRadius - offset) * Math.sin(polar);
    return [Math.sin(u * TAU) * r, Math.cos(u * TAU) * r, (capRadius - offset) * Math.cos(polar) - capRadius * Math.cos(Math.asin(0.36 / capRadius))];
  };
  const shieldNormal = rotateY([0, 0, 1], shieldYaw);
  const swordGrip: V3 = [-0.36, 0.9, 0.17];
  const swordTip: V3 = [-0.5, 0.2, 0.44];
  return [
    lathe("plinth", "leather", [[0, 0], [0.4, 0], [0.4, 0.1], [0, 0.1]], { patches: [8, 3], smooth: false, uvRepeat: [6, 1] }),
    lathe("column", "armor", [
      [0.15, 0.1], [0.18, 0.34], [0.15, 0.6], [0.21, 0.88], [0.27, 1.04], [0.25, 1.2],
      [0.31, 1.42], [0.29, 1.53], [0.13, 1.6], [0.065, 1.66],
    ], { depthScale: 0.74, patches: [8, 6], uvRepeat: [4, 6] }),
    sphere("helmet", "armor", [0, 1.78, 0.01], [0.13, 0.14, 0.135], [8, 3], "helmet"),
    tube("crest", "crest", (t) => {
      const angle = Math.PI * (0.2 + t * 0.75);
      return [0, 1.79 + Math.sin(angle) * 0.17, Math.cos(angle) * 0.17];
    }, () => [0.018, 0.045], [4, 2], "helmet"),
    tube("shield-arm", "armor", (t) => add(add(scale([0.3, 1.44, 0], 1 - t), scale([0.36, 1.06, 0.04], t)), [0, Math.sin(Math.PI * t) * -0.02, 0]), () => [0.055, 0.055], [4, 2]),
    tube("sword-arm", "armor", (t) => add(scale([-0.3, 1.44, 0], 1 - t), scale([-0.36, 0.95, 0.14], t)), () => [0.055, 0.055], [4, 2]),
    sphere("sword-hand", "skin", swordGrip, [0.055, 0.065, 0.055], [4, 2], "swordHand"),
    tube("blade", "blade", (t) => add(scale(swordGrip, 1 - t), scale(swordTip, t)), (t) => [0.028 * (1 - t * 0.6), 0.008], [4, 2], "swordHand"),
    tube("crossguard", "gold", (t) => add(swordGrip, [-0.1 + 0.2 * t, -0.07, 0.03]), () => [0.012, 0.012], [4, 1], "swordHand"),
    {
      name: "shield-face", slot: "armor", region: "shield", patches: [8, 2], uvRepeat: [4, 2],
      position: (u, v) => shieldPoint(cap(u, v, 0)),
      outward: () => shieldNormal,
    },
    {
      name: "shield-reverse", slot: "leather", region: "shield", patches: [8, 1], uvRepeat: [4, 1],
      position: (u, v) => shieldPoint(cap(u, v, 0.022)),
      outward: () => scale(shieldNormal, -1),
    },
    tube("shield-rim", "gold", (t) => shieldPoint([Math.sin(t * TAU) * 0.358, Math.cos(t * TAU) * 0.358, -0.012]), () => [0.018, 0.018], [4, 8], "shield", true),
  ];
}

const SLOT_MATERIALS: Record<string, GltfMaterial> = {
  armor: { name: "armor", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, metallicFactor: 1, roughnessFactor: 1 }, occlusionTexture: { index: 1 } },
  gold: { name: "gold", pbrMetallicRoughness: { baseColorFactor: [0.52, 0.37, 0.16, 1], metallicFactor: 1, roughnessFactor: 0.38 }, normalTexture: { index: 2, scale: 0.8 } },
  crest: { name: "crest", pbrMetallicRoughness: { baseColorFactor: [0.11, 0.02, 0.02, 1], metallicFactor: 0, roughnessFactor: 0.85 } },
  leather: { name: "leather", pbrMetallicRoughness: { baseColorFactor: [0.05, 0.035, 0.025, 1], metallicFactor: 0, roughnessFactor: 0.72 } },
  skin: { name: "skin", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.18, 0.12, 1], metallicFactor: 0, roughnessFactor: 0.6 } },
  blade: { name: "blade", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.47, 1], metallicFactor: 1, roughnessFactor: 0.3 } },
};

/** 64 × 64 test pattern: dark bronze checks with a thin bright grid, unmistakably a fixture. */
const baseColorImage = () => encodePng(64, 64, (x, y) => {
  const check = ((x >> 3) + (y >> 3)) % 2 === 0;
  const line = x % 16 === 0 || y % 16 === 0;
  return line ? [128, 104, 64, 255] : check ? [46, 40, 32, 255] : [30, 27, 22, 255];
});
/** Occlusion 1, roughness in bands, metalness 0.9: linear data. */
const ormImage = () => encodePng(64, 64, (_x, y) => [255, 110 + ((y >> 4) % 2) * 60, 230, 255]);
/** Concentric ridges in tangent space: linear data. */
const normalImage = () => encodePng(64, 64, (x, y) => {
  const dx = (x - 31.5) / 32;
  const dy = (y - 31.5) / 32;
  const ripple = Math.sin(Math.hypot(dx, dy) * 18) * 0.35;
  const direction = normalize([dx * ripple, dy * ripple, 1]);
  return [(direction[0] * 0.5 + 0.5) * 255, (direction[1] * 0.5 + 0.5) * 255, (direction[2] * 0.5 + 0.5) * 255, 255];
});

/** 128 × 64 equirectangular studio: warm key, cool fill and rim, matching the default lights. */
const environmentImage = () => encodeRgbe(128, 64, (x, y) => {
  const longitude = ((x + 0.5) / 128 - 0.5) * TAU;
  const latitude = (0.5 - (y + 0.5) / 64) * Math.PI;
  const direction: V3 = [Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude)];
  let color: V3 = direction[1] < 0 ? [0.012, 0.011, 0.01] : [0.03, 0.03, 0.032];
  for (const light of AGAMEMNON_DEFAULT_LOOK.lights) {
    const lobe = Math.max(0, dot(direction, normalize(light.direction))) ** 48;
    const tint = [1, 3, 5].map((offset) => parseInt(light.color.slice(offset, offset + 2), 16) / 255);
    color = add(color, scale(tint as unknown as V3, lobe * light.intensity * 2.2));
  }
  return color;
});

const SEGMENTS: Record<AgamemnonQuality, readonly [number, number]> = { compact: [6, 4], detailed: [12, 8] };

export type FixtureFiles = { files: Map<string, Uint8Array>; manifest: Record<string, unknown> };

/** Builds every fixture file. `sha256` is injected so this module stays isomorphic. */
export function buildAgamemnonFixture(sha256: (bytes: Uint8Array) => string): FixtureFiles {
  const surfaces = fixtureSurfaces();
  const images = [
    { bytes: baseColorImage(), roles: ["baseColor"], colorSpace: "srgb" },
    { bytes: ormImage(), roles: ["metallicRoughness", "occlusion"], colorSpace: "linear" },
    { bytes: normalImage(), roles: ["normal"], colorSpace: "linear" },
  ] as const;
  const environment = environmentImage();
  const files = new Map<string, Uint8Array>();
  const detailed = tessellate(surfaces, SEGMENTS.detailed);
  // Centre the composed bounds on the origin: the orbit pivot.
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const part of detailed.parts) for (let axis = 0; axis < 3; axis += 1) {
    min[axis] = Math.min(min[axis], part.min[axis]);
    max[axis] = Math.max(max[axis], part.max[axis]);
  }
  const center = scale(add(min, max), 0.5);
  const profiles: Record<string, unknown> = {};
  for (const quality of ["compact", "detailed"] as const) {
    const { bySlot } = quality === "detailed" ? detailed : tessellate(surfaces, SEGMENTS[quality]);
    const builder = createGlbBuilder();
    const slots = [...bySlot.keys()];
    const primitives: GltfPrimitive[] = slots.map((slot, materialIndex) => {
      const built = bySlot.get(slot)!;
      const positions = new Float32Array(built.positions.map((value, index) => value - center[index % 3]));
      const attributes: Record<string, number> = {
        POSITION: builder.accessor(positions, "VEC3", { bounds: true, target: 34962 }),
        NORMAL: builder.accessor(new Float32Array(built.normals), "VEC3", { target: 34962 }),
        TEXCOORD_0: builder.accessor(new Float32Array(built.uvs), "VEC2", { target: 34962 }),
        // Float keeps each element 4-byte aligned, as glTF requires for vertex data.
        [AGAMEMNON_PATCH_ATTRIBUTE]: builder.accessor(new Float32Array(built.patches), "SCALAR", { target: 34962 }),
      };
      if (SLOT_MATERIALS[slot].normalTexture) attributes.TANGENT = builder.accessor(new Float32Array(built.tangents), "VEC4", { target: 34962 });
      const vertexCount = built.positions.length / 3;
      const indices = vertexCount > 65535 ? new Uint32Array(built.indices) : new Uint16Array(built.indices);
      return { attributes, indices: builder.accessor(indices, "SCALAR", { target: 34963 }), material: materialIndex, mode: 4 };
    });
    images.forEach((image, index) => builder.image(image.bytes, "image/png", ["fixture-base-color", "fixture-orm", "fixture-normal"][index]));
    const json: Omit<GltfJson, "bufferViews" | "accessors" | "buffers" | "images"> = {
      asset: { version: "2.0", generator: `Agamemnon temporary fixture (${FIXTURE_GENERATOR})` },
      scene: 0,
      scenes: [{ name: "Agamemnon temporary fixture", nodes: [0] }],
      nodes: [{ name: "Temporary fixture, not the sculpture", mesh: 0 }],
      meshes: [{ name: "Fixture shapes", primitives }],
      materials: slots.map((slot) => SLOT_MATERIALS[slot]),
      textures: [{ source: 0 }, { source: 1 }, { source: 2 }],
    };
    const glb = builder.build(json);
    const url = `${FIXTURE_DIRECTORY}/agamemnon-fixture-${quality}.glb`;
    files.set(url, glb);
    const triangles = primitives.reduce((sum, primitive) => sum + bySlot.get(slots[primitive.material!])!.indices.length / 3, 0);
    const vertices = slots.reduce((sum, slot) => sum + bySlot.get(slot)!.positions.length / 3, 0);
    profiles[quality] = {
      glb: { url, bytes: glb.byteLength, sha256: sha256(glb) },
      triangles,
      vertices,
      draws: primitives.length,
      textures: images.map((image, index) => ({ image: index, roles: [...image.roles], colorSpace: image.colorSpace, mimeType: "image/png", width: 64, height: 64, bytes: image.bytes.byteLength })),
      environment: "studio",
    };
  }
  const environmentUrl = `${FIXTURE_DIRECTORY}/agamemnon-fixture-studio.hdr`;
  files.set(environmentUrl, environment);
  const region = (name: NonNullable<Surface["region"]>) => {
    const parts = detailed.parts.filter((part) => part.region === name);
    // A centimetre of margin, but never beyond the sculpture's own bounds.
    const low = [0, 1, 2].map((axis) => Math.max(min[axis], Math.min(...parts.map((part) => part.min[axis])) - 0.01) - center[axis]);
    const high = [0, 1, 2].map((axis) => Math.min(max[axis], Math.max(...parts.map((part) => part.max[axis])) + 0.01) - center[axis]);
    return { min: low, max: high };
  };
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  const totalArea = detailed.patchAreas.reduce((sum, area) => sum + area, 0);
  const slotOrder = [...detailed.bySlot.keys()];
  const manifest = {
    schema: AGAMEMNON_MANIFEST_SCHEMA,
    version: AGAMEMNON_MANIFEST_VERSION,
    status: "fixture",
    label: "Temporary geometry fixture (not the Agamemnon sculpture)",
    frame: { up: "+Y", front: "+Z", units: "metre" },
    bounds: { min: min.map((value, axis) => value - center[axis]), max: max.map((value, axis) => value - center[axis]) },
    ground: { y: min[1] - center[1] },
    regions: { helmet: region("helmet"), swordHand: region("swordHand"), shield: region("shield") },
    camera: AGAMEMNON_DEFAULT_CAMERA,
    materials: slotOrder.map((slot) => ({ slot, alphaMode: "OPAQUE", doubleSided: false })),
    reveal: { attribute: AGAMEMNON_PATCH_ATTRIBUTE, totalArea, patches: { areas: detailed.patchAreas, names: detailed.patchNames } },
    profiles,
    environments: { studio: { url: environmentUrl, bytes: environment.byteLength, sha256: sha256(environment), format: "rgbe", width: 128, height: 64 } },
    lookDevelopment: AGAMEMNON_DEFAULT_LOOK,
    posters: [],
    provenance: {
      kind: "temporary-fixture",
      authors: ["Claude Opus 5.5 (generated test geometry)"],
      license: "Repository test fixture; not artwork",
      adaptationRights: "Generated in this repository for runtime tests only",
      sourceFiles: [],
      tools: [{ name: FIXTURE_GENERATOR, version: "1" }],
      createdAt: FIXTURE_DATE,
      notice: FIXTURE_NOTICE,
    },
  };
  // Stable JSON: round the derived floats so the manifest diff stays readable.
  const json = JSON.parse(JSON.stringify(manifest, (_key, value) => (typeof value === "number" && !Number.isInteger(value) ? round(value) : value)));
  json.reveal.totalArea = json.reveal.patches.areas.reduce((sum: number, area: number) => sum + area, 0);
  files.set(`${FIXTURE_DIRECTORY}/manifest.json`, new TextEncoder().encode(`${JSON.stringify(json, null, 2)}\n`));
  return { files, manifest: json };
}
