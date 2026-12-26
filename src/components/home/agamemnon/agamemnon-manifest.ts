/**
 * Agamemnon asset manifest, contract version 1 (docs/agamemnon-asset-contract.md).
 *
 * The same reader runs in the browser before any mesh request and in Node tests
 * against the files on disk. It fails closed: every rule violation is collected
 * and reported together, and nothing is inferred from file names.
 */

import { agamemnonCanonical } from "@/content/agamemnon";

export const AGAMEMNON_MANIFEST_SCHEMA = "agamemnon-asset-manifest";
export const AGAMEMNON_MANIFEST_VERSION = 1;

export const AGAMEMNON_QUALITIES = ["compact", "detailed"] as const;
export type AgamemnonQuality = (typeof AGAMEMNON_QUALITIES)[number];

/** Narrow-layout breakpoint for quality selection, in CSS pixels. */
export const AGAMEMNON_DETAILED_MIN_WIDTH = 1024;

export const AGAMEMNON_MATERIAL_SLOTS = ["armor", "gold", "cloth", "lining", "leather", "blade", "skin", "crest"] as const;
export type AgamemnonMaterialSlot = (typeof AGAMEMNON_MATERIAL_SLOTS)[number];

/** The three inspection controls; every delivery must publish these boxes. */
export const AGAMEMNON_INSPECTION_REGIONS = ["helmet", "swordHand", "shield"] as const;
export type AgamemnonInspectionRegion = (typeof AGAMEMNON_INSPECTION_REGIONS)[number];
/** Extra boxes used for evidence crops; optional. */
export const AGAMEMNON_OPTIONAL_REGIONS = ["shieldHand", "cloak"] as const;
export type AgamemnonRegionName = AgamemnonInspectionRegion | (typeof AGAMEMNON_OPTIONAL_REGIONS)[number];

const MIB = 1024 * 1024;
export const AGAMEMNON_BUDGETS = {
  compact: { triangles: 60_000, draws: 8, transferBytes: 3 * MIB, decodedBytes: 32 * MIB, maxTextureEdge: 1024 },
  detailed: { triangles: 120_000, draws: 8, transferBytes: 6 * MIB, decodedBytes: 96 * MIB, maxTextureEdge: 2048 },
} as const satisfies Record<AgamemnonQuality, {
  triangles: number; draws: number; transferBytes: number; decodedBytes: number; maxTextureEdge: number;
}>;
export const AGAMEMNON_POSTER_BYTE_LIMIT = 150 * 1024;
export const AGAMEMNON_PATCH_LIMITS = { min: 16, max: 4096 } as const;
export const AGAMEMNON_PATCH_ATTRIBUTE = "_PATCH_ID";

/**
 * Colour space implied by each glTF texture binding. GLTFLoader assigns sRGB to
 * exactly the colour bindings; everything else is linear data.
 */
export const AGAMEMNON_TEXTURE_ROLES = {
  baseColor: "srgb",
  emissive: "srgb",
  sheenColor: "srgb",
  specularColor: "srgb",
  normal: "linear",
  occlusion: "linear",
  metallicRoughness: "linear",
  sheenRoughness: "linear",
  specular: "linear",
  clearcoat: "linear",
  clearcoatRoughness: "linear",
  clearcoatNormal: "linear",
} as const;
export type AgamemnonTextureRole = keyof typeof AGAMEMNON_TEXTURE_ROLES;
export type AgamemnonColorSpace = "srgb" | "linear";
export const AGAMEMNON_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AgamemnonImageType = (typeof AGAMEMNON_IMAGE_TYPES)[number];

export type Vec3 = readonly [number, number, number];
export type AgamemnonBox = { readonly min: Vec3; readonly max: Vec3 };
export type AgamemnonFile = { readonly url: string; readonly bytes: number; readonly sha256: string };
export type AgamemnonTexture = {
  readonly image: number;
  readonly name?: string;
  readonly roles: readonly AgamemnonTextureRole[];
  readonly colorSpace: AgamemnonColorSpace;
  readonly mimeType: AgamemnonImageType;
  readonly width: number;
  readonly height: number;
  /** Encoded bytes of the embedded image's buffer view. */
  readonly bytes: number;
};
export type AgamemnonProfile = {
  readonly glb: AgamemnonFile;
  readonly triangles: number;
  readonly vertices?: number;
  readonly draws: number;
  readonly textures: readonly AgamemnonTexture[];
  readonly environment: string | null;
};
export type AgamemnonEnvironment = AgamemnonFile & { readonly format: "rgbe"; readonly width: number; readonly height: number };
export type AgamemnonLight = { readonly color: string; readonly intensity: number; readonly direction: Vec3; readonly castShadow: boolean };
export type AgamemnonToneMapping = "aces" | "agx" | "neutral" | "none";
export type AgamemnonLookDevelopment = {
  readonly toneMapping: AgamemnonToneMapping;
  readonly exposure: number;
  readonly environmentIntensity: number;
  readonly environmentRotationY: number;
  readonly background: string;
  readonly lights: readonly AgamemnonLight[];
  readonly shadowMapSize: 512 | 1024 | 2048;
};
export type AgamemnonCamera = {
  readonly fovDegrees: number;
  readonly azimuth: number;
  readonly polar: number;
  readonly minPolar: number;
  readonly maxPolar: number;
  readonly zoom: { readonly min: number; readonly max: number };
};
export type AgamemnonMaterial = { readonly slot: AgamemnonMaterialSlot; readonly alphaMode: "OPAQUE" | "MASK"; readonly doubleSided: boolean };
export type AgamemnonPoster = AgamemnonFile & { readonly width: number; readonly height: number };

/** Plan.md's comparison list; every delivery pins at least one landmark of each. */
export const AGAMEMNON_REQUIRED_LANDMARK_FEATURES = [
  "crest", "helmet-opening", "shoulder-clasp", "chest-ornament", "shield", "sword-hand", "blade",
] as const;
export const AGAMEMNON_LANDMARK_FEATURES = [...AGAMEMNON_REQUIRED_LANDMARK_FEATURES, "silhouette", "foot", "other"] as const;
export type AgamemnonLandmarkFeature = (typeof AGAMEMNON_LANDMARK_FEATURES)[number];
export type AgamemnonLandmark = {
  readonly name: string;
  readonly feature: AgamemnonLandmarkFeature;
  /** Normalized position in the illustration frame: u to the right, v down. */
  readonly image: readonly [number, number];
  /** The same feature on the delivered mesh, in model space. */
  readonly world: Vec3;
};
/** The dot screen that produced the canonical poster, as A0 measured it. */
export type AgamemnonHalftoneRecord = {
  readonly columns: number;
  readonly dotScale: number;
  readonly inkFloor: number;
  readonly gamma: number;
  readonly minimumCoverage: number;
  readonly shadow: readonly [number, number, number];
  readonly highlight: readonly [number, number, number];
  readonly background: readonly [number, number, number];
};
/**
 * Fractions are of the 2:3 frame's diagonal; luma is encoded 0–255 inside the
 * illustration silhouette; shares are fractions of that silhouette.
 */
export const AGAMEMNON_TOLERANCE_RANGES = {
  landmarkRmsDiagonal: [0.001, 0.05],
  landmarkMaxDiagonal: [0.001, 0.1],
  silhouetteIoU: [0.5, 1],
  silhouetteBoundaryP95Diagonal: [0.001, 0.1],
  maskedLumaMean: [0.5, 32],
  brightShareAbove80: [0.001, 0.2],
  pitchRelativeError: [0.001, 0.2],
} as const;
export type AgamemnonReferenceTolerances = Partial<Record<keyof typeof AGAMEMNON_TOLERANCE_RANGES, number>>;

/**
 * The fitted match to the user's selected artwork. Its camera frames the whole
 * 2:3 illustration in its frustum, so landmarks project straight into the frame.
 */
export type AgamemnonReference = {
  readonly poster: { readonly url: string; readonly sha256: string };
  readonly illustration: { readonly url: string; readonly sha256: string };
  readonly camera: { readonly position: Vec3; readonly target: Vec3; readonly fovDegrees: number };
  /** The unfiltered source render from that camera, kept outside public/. */
  readonly render: { readonly path: string; readonly sha256: string; readonly width: number; readonly height: number };
  readonly landmarks: readonly AgamemnonLandmark[];
  /** Review targets agreed after A0 measured the reference (docs/agamemnon-source-reference.md). */
  readonly tolerances?: AgamemnonReferenceTolerances;
  readonly halftone?: AgamemnonHalftoneRecord;
};
export type AgamemnonProvenance = {
  readonly kind: "original-sculpt" | "licensed-source" | "temporary-fixture";
  readonly authors: readonly string[];
  readonly license: string;
  readonly adaptationRights: string;
  readonly sourceUrl?: string;
  readonly attribution?: string;
  readonly sourceFiles: readonly { readonly path: string; readonly sha256: string }[];
  readonly tools: readonly { readonly name: string; readonly version: string }[];
  readonly createdAt: string;
  readonly notice?: string;
};
export type AgamemnonManifest = {
  readonly schema: typeof AGAMEMNON_MANIFEST_SCHEMA;
  readonly version: typeof AGAMEMNON_MANIFEST_VERSION;
  readonly status: "fixture" | "delivery";
  readonly label: string;
  readonly frame: { readonly up: "+Y"; readonly front: "+Z"; readonly units: "metre" };
  readonly bounds: AgamemnonBox;
  readonly ground: { readonly y: number };
  readonly regions: Readonly<Record<AgamemnonInspectionRegion, AgamemnonBox>> & Partial<Record<AgamemnonRegionName, AgamemnonBox>>;
  readonly camera: AgamemnonCamera;
  readonly materials: readonly AgamemnonMaterial[];
  readonly reveal: {
    readonly attribute: typeof AGAMEMNON_PATCH_ATTRIBUTE;
    readonly totalArea: number;
    readonly patches: { readonly areas: readonly number[]; readonly names?: readonly string[] };
  };
  readonly profiles: Readonly<Record<AgamemnonQuality, AgamemnonProfile>>;
  readonly environments: Readonly<Record<string, AgamemnonEnvironment>>;
  readonly lookDevelopment: AgamemnonLookDevelopment;
  /** Optional renderer-derived replacement posters; the canonical poster stays the fallback. */
  readonly posters: readonly AgamemnonPoster[];
  /** Required for a delivery; a fixture may omit it. */
  readonly reference: AgamemnonReference | null;
  readonly provenance: AgamemnonProvenance;
};

/** Defaults follow the previous viewer's opening camera and dark ground. */
export const AGAMEMNON_DEFAULT_CAMERA: AgamemnonCamera = {
  fovDegrees: 36,
  azimuth: 0.18,
  polar: 1.36,
  minPolar: 0.3,
  maxPolar: Math.PI / 2 - 0.06,
  zoom: { min: 0.5, max: 1.8 },
};

/** A broad warm key, weaker cool fill and a rear rim; restrained, not flooding. */
export const AGAMEMNON_DEFAULT_LOOK: AgamemnonLookDevelopment = {
  toneMapping: "aces",
  exposure: 1,
  environmentIntensity: 0.6,
  environmentRotationY: 0,
  background: "#0b0a08",
  lights: [
    { color: "#ffe6c4", intensity: 2.6, direction: [0.55, 0.75, 0.62], castShadow: true },
    { color: "#c9d2e2", intensity: 0.7, direction: [-0.7, 0.35, 0.45], castShadow: false },
    { color: "#d6dceb", intensity: 1.1, direction: [-0.35, 0.6, -0.8], castShadow: false },
  ],
  shadowMapSize: 1024,
};

export class AgamemnonManifestError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`Invalid Agamemnon asset manifest: ${problems.slice(0, 6).join("; ")}${problems.length > 6 ? ` (+${problems.length - 6} more)` : ""}`);
    this.name = "AgamemnonManifestError";
    this.problems = problems;
  }
}

/** RGBA8 with a full mip chain; matches what WebGL allocates for these images. */
export function decodedTextureBytes(width: number, height: number): number {
  return Math.ceil(width * height * 4 * 4 / 3);
}

/** Steady-state PMREM target that three.js builds from an equirectangular map. */
export function pmremBytes(equirectangularWidth: number): number {
  const cubeSize = 2 ** Math.floor(Math.log2(equirectangularWidth / 4));
  return 3 * Math.max(cubeSize, 16 * 7) * 4 * cubeSize * 8;
}

export type AgamemnonProfileCost = {
  readonly quality: AgamemnonQuality;
  readonly transferBytes: number;
  readonly decodedBytes: number;
  readonly triangles: number;
  readonly draws: number;
  readonly budget: (typeof AGAMEMNON_BUDGETS)[AgamemnonQuality];
};

export function agamemnonProfileCost(manifest: AgamemnonManifest, quality: AgamemnonQuality): AgamemnonProfileCost {
  const profile = manifest.profiles[quality];
  const environment = profile.environment ? manifest.environments[profile.environment] : null;
  const images = new Map<number, AgamemnonTexture>();
  for (const texture of profile.textures) images.set(texture.image, texture);
  const textureBytes = [...images.values()].reduce((sum, texture) => sum + decodedTextureBytes(texture.width, texture.height), 0);
  return {
    quality,
    transferBytes: profile.glb.bytes + (environment?.bytes ?? 0),
    decodedBytes: textureBytes + (environment ? pmremBytes(environment.width) : 0),
    triangles: profile.triangles,
    draws: profile.draws,
    budget: AGAMEMNON_BUDGETS[quality],
  };
}

/**
 * Fixed per mount: an explicit `?quality=` wins (audits), otherwise narrow
 * layouts receive the compact profile.
 */
export function selectAgamemnonQuality(search: string, innerWidth: number): AgamemnonQuality {
  const requested = new URLSearchParams(search).get("quality");
  if (requested === "compact" || requested === "detailed") return requested;
  return innerWidth < AGAMEMNON_DETAILED_MIN_WIDTH ? "compact" : "detailed";
}

// --- Validation helpers ----------------------------------------------------

type Problems = string[];
type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isPositiveInteger = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
const isPowerOfTwo = (value: number) => Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => typeof value === "string" && (values as readonly string[]).includes(value);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

function object(problems: Problems, value: unknown, path: string): Json {
  if (isObject(value)) return value;
  problems.push(`${path} must be an object`);
  return {};
}

function string(problems: Problems, value: unknown, path: string, { optional = false } = {}): string | undefined {
  if (value === undefined && optional) return undefined;
  if (typeof value === "string" && value.trim()) return value;
  problems.push(`${path} must be a non-empty string`);
  return undefined;
}

function number(problems: Problems, value: unknown, path: string, min = -Infinity, max = Infinity): number {
  if (isFiniteNumber(value) && value >= min && value <= max) return value;
  problems.push(`${path} must be a finite number in [${min}, ${max}]`);
  return Number.NaN;
}

function vec3(problems: Problems, value: unknown, path: string): Vec3 {
  if (Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)) return [value[0], value[1], value[2]];
  problems.push(`${path} must be three finite numbers`);
  return [Number.NaN, Number.NaN, Number.NaN];
}

function box(problems: Problems, value: unknown, path: string, minimumExtent = 0): AgamemnonBox {
  const source = object(problems, value, path);
  const min = vec3(problems, source.min, `${path}.min`);
  const max = vec3(problems, source.max, `${path}.max`);
  if (min.every(Number.isFinite) && max.every(Number.isFinite) && min.some((value, axis) => max[axis] - value < minimumExtent || max[axis] <= value)) {
    problems.push(`${path} must have max > min on every axis${minimumExtent ? ` by at least ${minimumExtent}` : ""}`);
  }
  return { min, max };
}

/** Bare public paths only, so `assetPath` can add the Pages base path. */
function publicUrl(problems: Problems, value: unknown, path: string, extensions: readonly string[]): string {
  const url = string(problems, value, path) ?? "";
  if (url && (!url.startsWith("/") || url.startsWith("//") || url.includes("..") || /[?#\\]/.test(url) || !extensions.some((extension) => url.toLowerCase().endsWith(extension)))) {
    problems.push(`${path} must be a bare public path ending in ${extensions.join(" or ")}`);
  }
  return url;
}

function file(problems: Problems, value: unknown, path: string, extensions: readonly string[]): AgamemnonFile {
  const source = object(problems, value, path);
  const url = publicUrl(problems, source.url, `${path}.url`, extensions);
  if (!isPositiveInteger(source.bytes)) problems.push(`${path}.bytes must be a positive integer`);
  if (typeof source.sha256 !== "string" || !SHA256.test(source.sha256)) problems.push(`${path}.sha256 must be 64 lowercase hex characters`);
  return { url, bytes: source.bytes as number, sha256: source.sha256 as string };
}

function texture(problems: Problems, value: unknown, path: string, maxEdge: number): AgamemnonTexture {
  const source = object(problems, value, path);
  if (!Number.isInteger(source.image) || (source.image as number) < 0) problems.push(`${path}.image must be a glTF image index`);
  const roles = Array.isArray(source.roles) ? source.roles : [];
  if (!roles.length || roles.some((role) => !isOneOf(Object.keys(AGAMEMNON_TEXTURE_ROLES) as AgamemnonTextureRole[], role))) {
    problems.push(`${path}.roles must list known texture roles`);
  }
  const colorSpace = source.colorSpace;
  if (colorSpace !== "srgb" && colorSpace !== "linear") problems.push(`${path}.colorSpace must be srgb or linear`);
  for (const role of roles) {
    if (isOneOf(Object.keys(AGAMEMNON_TEXTURE_ROLES) as AgamemnonTextureRole[], role) && AGAMEMNON_TEXTURE_ROLES[role] !== colorSpace) {
      problems.push(`${path}: role ${role} requires ${AGAMEMNON_TEXTURE_ROLES[role]} data, not ${String(colorSpace)}`);
    }
  }
  if (!isOneOf(AGAMEMNON_IMAGE_TYPES, source.mimeType)) problems.push(`${path}.mimeType must be PNG, JPEG or WebP`);
  for (const axis of ["width", "height"] as const) {
    const size = source[axis];
    if (!isPositiveInteger(size) || !isPowerOfTwo(size as number) || (size as number) > maxEdge) problems.push(`${path}.${axis} must be a power of two no larger than ${maxEdge}`);
  }
  if (!isPositiveInteger(source.bytes)) problems.push(`${path}.bytes must be a positive integer`);
  return {
    image: source.image as number,
    ...(typeof source.name === "string" ? { name: source.name } : {}),
    roles: roles as AgamemnonTextureRole[],
    colorSpace: colorSpace as AgamemnonColorSpace,
    mimeType: source.mimeType as AgamemnonImageType,
    width: source.width as number,
    height: source.height as number,
    bytes: source.bytes as number,
  };
}

function look(problems: Problems, value: unknown): AgamemnonLookDevelopment {
  if (value === undefined) return AGAMEMNON_DEFAULT_LOOK;
  const source = object(problems, value, "lookDevelopment");
  const toneMapping = source.toneMapping ?? AGAMEMNON_DEFAULT_LOOK.toneMapping;
  if (!isOneOf(["aces", "agx", "neutral", "none"] as const, toneMapping)) problems.push("lookDevelopment.toneMapping must be aces, agx, neutral or none");
  const background = source.background ?? AGAMEMNON_DEFAULT_LOOK.background;
  if (typeof background !== "string" || !HEX_COLOR.test(background)) problems.push("lookDevelopment.background must be #rrggbb");
  const lightsSource = source.lights ?? AGAMEMNON_DEFAULT_LOOK.lights;
  const lights: AgamemnonLight[] = [];
  if (!Array.isArray(lightsSource) || lightsSource.length < 1 || lightsSource.length > 4) problems.push("lookDevelopment.lights must list one to four directional lights");
  else lightsSource.forEach((entry, index) => {
    const path = `lookDevelopment.lights[${index}]`;
    const light = object(problems, entry, path);
    if (typeof light.color !== "string" || !HEX_COLOR.test(light.color)) problems.push(`${path}.color must be #rrggbb`);
    const direction = vec3(problems, light.direction, `${path}.direction`);
    if (direction.every(Number.isFinite) && Math.hypot(...direction) < 1e-3) problems.push(`${path}.direction must not be zero`);
    lights.push({ color: light.color as string, intensity: number(problems, light.intensity, `${path}.intensity`, 0, 20), direction, castShadow: light.castShadow === true });
  });
  if (lights.filter((light) => light.castShadow).length > 1) problems.push("lookDevelopment.lights may contain at most one shadow caster");
  const shadowMapSize = source.shadowMapSize ?? AGAMEMNON_DEFAULT_LOOK.shadowMapSize;
  if (![512, 1024, 2048].includes(shadowMapSize as number)) problems.push("lookDevelopment.shadowMapSize must be 512, 1024 or 2048");
  return {
    toneMapping: toneMapping as AgamemnonToneMapping,
    exposure: number(problems, source.exposure ?? AGAMEMNON_DEFAULT_LOOK.exposure, "lookDevelopment.exposure", 0.1, 4),
    environmentIntensity: number(problems, source.environmentIntensity ?? AGAMEMNON_DEFAULT_LOOK.environmentIntensity, "lookDevelopment.environmentIntensity", 0, 4),
    environmentRotationY: number(problems, source.environmentRotationY ?? AGAMEMNON_DEFAULT_LOOK.environmentRotationY, "lookDevelopment.environmentRotationY", -2 * Math.PI, 2 * Math.PI),
    background: background as string,
    lights,
    shadowMapSize: shadowMapSize as 512 | 1024 | 2048,
  };
}

function camera(problems: Problems, value: unknown): AgamemnonCamera {
  if (value === undefined) return AGAMEMNON_DEFAULT_CAMERA;
  const source = object(problems, value, "camera");
  const zoom = object(problems, source.zoom ?? AGAMEMNON_DEFAULT_CAMERA.zoom, "camera.zoom");
  const result: AgamemnonCamera = {
    fovDegrees: number(problems, source.fovDegrees ?? AGAMEMNON_DEFAULT_CAMERA.fovDegrees, "camera.fovDegrees", 20, 60),
    azimuth: number(problems, source.azimuth ?? AGAMEMNON_DEFAULT_CAMERA.azimuth, "camera.azimuth", -2 * Math.PI, 2 * Math.PI),
    polar: number(problems, source.polar ?? AGAMEMNON_DEFAULT_CAMERA.polar, "camera.polar", 0.05, Math.PI - 0.05),
    minPolar: number(problems, source.minPolar ?? AGAMEMNON_DEFAULT_CAMERA.minPolar, "camera.minPolar", 0.05, Math.PI - 0.05),
    maxPolar: number(problems, source.maxPolar ?? AGAMEMNON_DEFAULT_CAMERA.maxPolar, "camera.maxPolar", 0.05, Math.PI - 0.05),
    zoom: {
      min: number(problems, zoom.min, "camera.zoom.min", 0.2, 1),
      max: number(problems, zoom.max, "camera.zoom.max", 1, 3),
    },
  };
  if (!(result.minPolar < result.maxPolar) || result.polar < result.minPolar || result.polar > result.maxPolar) {
    problems.push("camera.polar must lie inside minPolar < maxPolar");
  }
  if (!(result.zoom.min < 1 && result.zoom.max > 1)) problems.push("camera.zoom must bracket the fitted distance (min < 1 < max)");
  return result;
}

function provenance(problems: Problems, value: unknown, status: "fixture" | "delivery" | undefined): AgamemnonProvenance {
  const source = object(problems, value, "provenance");
  const kind = source.kind;
  if (!isOneOf(["original-sculpt", "licensed-source", "temporary-fixture"] as const, kind)) problems.push("provenance.kind must be original-sculpt, licensed-source or temporary-fixture");
  if (status === "fixture" && kind !== "temporary-fixture") problems.push("A fixture manifest must declare provenance.kind temporary-fixture");
  if (status === "delivery" && kind === "temporary-fixture") problems.push("A delivery cannot declare temporary-fixture provenance");
  const authors = Array.isArray(source.authors) ? source.authors : [];
  if (!authors.length || authors.some((author) => typeof author !== "string" || !author.trim())) problems.push("provenance.authors must name at least one author");
  const license = string(problems, source.license, "provenance.license") ?? "";
  const adaptationRights = string(problems, source.adaptationRights, "provenance.adaptationRights") ?? "";
  const sourceUrl = string(problems, source.sourceUrl, "provenance.sourceUrl", { optional: kind !== "licensed-source" });
  const attribution = string(problems, source.attribution, "provenance.attribution", { optional: kind !== "licensed-source" });
  if (sourceUrl && !/^https:\/\//.test(sourceUrl)) problems.push("provenance.sourceUrl must be an https URL");
  const sourceFiles = Array.isArray(source.sourceFiles) ? source.sourceFiles : [];
  if (status === "delivery" && !sourceFiles.length) problems.push("provenance.sourceFiles must hash the editable source for a delivery");
  sourceFiles.forEach((entry, index) => {
    const item = object(problems, entry, `provenance.sourceFiles[${index}]`);
    const path = string(problems, item.path, `provenance.sourceFiles[${index}].path`) ?? "";
    if (/^\/?public\//.test(path)) problems.push(`provenance.sourceFiles[${index}].path must be outside public/`);
    if (typeof item.sha256 !== "string" || !SHA256.test(item.sha256)) problems.push(`provenance.sourceFiles[${index}].sha256 must be 64 lowercase hex characters`);
  });
  const tools = Array.isArray(source.tools) ? source.tools : [];
  if (!tools.length) problems.push("provenance.tools must record the authoring or generation tools");
  tools.forEach((entry, index) => {
    const item = object(problems, entry, `provenance.tools[${index}]`);
    string(problems, item.name, `provenance.tools[${index}].name`);
    string(problems, item.version, `provenance.tools[${index}].version`);
  });
  const createdAt = string(problems, source.createdAt, "provenance.createdAt") ?? "";
  if (createdAt && Number.isNaN(Date.parse(createdAt))) problems.push("provenance.createdAt must be an ISO date");
  const notice = string(problems, source.notice, "provenance.notice", { optional: status !== "fixture" });
  return {
    kind: kind as AgamemnonProvenance["kind"],
    authors: authors as string[],
    license,
    adaptationRights,
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(attribution ? { attribution } : {}),
    sourceFiles: sourceFiles as AgamemnonProvenance["sourceFiles"],
    tools: tools as AgamemnonProvenance["tools"],
    createdAt,
    ...(notice ? { notice } : {}),
  };
}

const inside = (inner: AgamemnonBox, outer: AgamemnonBox, tolerance: number) => inner.min.every((value, axis) => value >= outer.min[axis] - tolerance)
  && inner.max.every((value, axis) => value <= outer.max[axis] + tolerance);

function rgb(problems: Problems, value: unknown, path: string): readonly [number, number, number] {
  if (Array.isArray(value) && value.length === 3 && value.every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255)) return [value[0], value[1], value[2]];
  problems.push(`${path} must be three 0–255 integers`);
  return [0, 0, 0];
}

function reference(problems: Problems, value: unknown, bounds: AgamemnonBox, status: unknown): AgamemnonReference | null {
  if (value === undefined || value === null) {
    if (status === "delivery") problems.push("reference is required for a delivery: canonical artwork, fitted camera, unfiltered render and landmarks");
    return null;
  }
  const source = object(problems, value, "reference");
  const pinned = (key: "poster" | "illustration") => {
    const item = object(problems, source[key], `reference.${key}`);
    const expected = agamemnonCanonical[key];
    if (item.url !== expected.url || item.sha256 !== expected.sha256) problems.push(`reference.${key} must name the canonical ${expected.url} with sha256 ${expected.sha256}`);
    return { url: expected.url, sha256: expected.sha256 };
  };
  const poster = pinned("poster");
  const illustration = pinned("illustration");
  const cameraSource = object(problems, source.camera, "reference.camera");
  const position = vec3(problems, cameraSource.position, "reference.camera.position");
  const target = vec3(problems, cameraSource.target, "reference.camera.target");
  const fovDegrees = number(problems, cameraSource.fovDegrees, "reference.camera.fovDegrees", 10, 80);
  if (position.every(Number.isFinite) && target.every(Number.isFinite) && Math.hypot(...position.map((value, axis) => value - target[axis])) < 0.1) {
    problems.push("reference.camera.position must stand back from its target");
  }
  const renderSource = object(problems, source.render, "reference.render");
  const renderPath = string(problems, renderSource.path, "reference.render.path") ?? "";
  if (renderPath && (/^\/?public\//.test(renderPath) || !/\.(?:png|exr)$/i.test(renderPath))) problems.push("reference.render.path must be a PNG or EXR outside public/");
  if (typeof renderSource.sha256 !== "string" || !SHA256.test(renderSource.sha256)) problems.push("reference.render.sha256 must be 64 lowercase hex characters");
  // The render frames the whole 2:3 illustration, so its pixels must too.
  const renderWidth = renderSource.width;
  const renderHeight = renderSource.height;
  if (!isPositiveInteger(renderWidth) || !isPositiveInteger(renderHeight) || Math.abs((renderWidth as number) * 3 - (renderHeight as number) * 2) > 3) {
    problems.push("reference.render must be a 2:3 image matching the illustration frame");
  }
  const landmarkSource = Array.isArray(source.landmarks) ? source.landmarks : [];
  if (landmarkSource.length < AGAMEMNON_REQUIRED_LANDMARK_FEATURES.length) problems.push(`reference.landmarks must pin at least ${AGAMEMNON_REQUIRED_LANDMARK_FEATURES.length} features`);
  const diagonal = Math.hypot(...bounds.max.map((value, axis) => value - bounds.min[axis]));
  const grown = { min: bounds.min.map((value) => value - diagonal * 0.02) as unknown as Vec3, max: bounds.max.map((value) => value + diagonal * 0.02) as unknown as Vec3 };
  const landmarks: AgamemnonLandmark[] = landmarkSource.map((entry, index) => {
    const path = `reference.landmarks[${index}]`;
    const item = object(problems, entry, path);
    const name = string(problems, item.name, `${path}.name`) ?? "";
    if (!isOneOf(AGAMEMNON_LANDMARK_FEATURES, item.feature)) problems.push(`${path}.feature must be one of ${AGAMEMNON_LANDMARK_FEATURES.join(", ")}`);
    const image = item.image;
    if (!Array.isArray(image) || image.length !== 2 || !image.every((coordinate) => isFiniteNumber(coordinate) && coordinate >= 0 && coordinate <= 1)) {
      problems.push(`${path}.image must be a normalized [u, v] inside the illustration frame`);
    }
    const world = vec3(problems, item.world, `${path}.world`);
    if (world.every(Number.isFinite) && Number.isFinite(diagonal) && !inside({ min: world, max: world }, grown, 0)) problems.push(`${path}.world must lie on the sculpture, inside its bounds`);
    return { name, feature: item.feature as AgamemnonLandmarkFeature, image: (Array.isArray(image) ? [image[0], image[1]] : [0, 0]) as [number, number], world };
  });
  if (new Set(landmarks.map((landmark) => landmark.name)).size !== landmarks.length) problems.push("reference.landmarks must have unique names");
  for (const feature of AGAMEMNON_REQUIRED_LANDMARK_FEATURES) {
    if (landmarkSource.length && !landmarks.some((landmark) => landmark.feature === feature)) problems.push(`reference.landmarks must include a ${feature} landmark`);
  }
  let tolerances: AgamemnonReference["tolerances"];
  if (source.tolerances !== undefined) {
    const item = object(problems, source.tolerances, "reference.tolerances");
    const values: Record<string, number> = {};
    for (const key of Object.keys(item)) {
      if (!(key in AGAMEMNON_TOLERANCE_RANGES)) { problems.push(`reference.tolerances.${key} is not a known tolerance`); continue; }
      const [low, high] = AGAMEMNON_TOLERANCE_RANGES[key as keyof typeof AGAMEMNON_TOLERANCE_RANGES];
      values[key] = number(problems, item[key], `reference.tolerances.${key}`, low, high);
    }
    if (values.landmarkRmsDiagonal !== undefined && values.landmarkMaxDiagonal !== undefined && values.landmarkMaxDiagonal < values.landmarkRmsDiagonal) {
      problems.push("reference.tolerances.landmarkMaxDiagonal must not be below landmarkRmsDiagonal");
    }
    tolerances = values;
  }
  let halftone: AgamemnonHalftoneRecord | undefined;
  if (source.halftone !== undefined) {
    const item = object(problems, source.halftone, "reference.halftone");
    const columns = item.columns;
    if (!isPositiveInteger(columns) || (columns as number) < 32 || (columns as number) > 320) problems.push("reference.halftone.columns must be an integer from 32 to 320");
    halftone = {
      columns: columns as number,
      dotScale: number(problems, item.dotScale, "reference.halftone.dotScale", 0.2, 1),
      inkFloor: number(problems, item.inkFloor, "reference.halftone.inkFloor", 0, 0.5),
      gamma: number(problems, item.gamma, "reference.halftone.gamma", 0.3, 2),
      minimumCoverage: number(problems, item.minimumCoverage, "reference.halftone.minimumCoverage", 0, 1),
      shadow: rgb(problems, item.shadow, "reference.halftone.shadow"),
      highlight: rgb(problems, item.highlight, "reference.halftone.highlight"),
      background: rgb(problems, item.background, "reference.halftone.background"),
    };
  }
  return {
    poster,
    illustration,
    camera: { position, target, fovDegrees },
    render: { path: renderPath, sha256: renderSource.sha256 as string, width: renderWidth as number, height: renderHeight as number },
    landmarks,
    ...(tolerances ? { tolerances } : {}),
    ...(halftone ? { halftone } : {}),
  };
}

/** Validate untrusted JSON; returns a normalized manifest or throws with every problem. */
export function parseAgamemnonManifest(value: unknown): AgamemnonManifest {
  const problems: Problems = [];
  const source = object(problems, value, "manifest");
  if (source.schema !== AGAMEMNON_MANIFEST_SCHEMA) problems.push(`schema must be ${AGAMEMNON_MANIFEST_SCHEMA}`);
  if (source.version !== AGAMEMNON_MANIFEST_VERSION) problems.push(`version ${String(source.version)} is not supported; this runtime reads version ${AGAMEMNON_MANIFEST_VERSION}`);
  const status = source.status;
  if (status !== "fixture" && status !== "delivery") problems.push("status must be fixture or delivery");
  const label = string(problems, source.label, "label") ?? "";
  const frame = object(problems, source.frame, "frame");
  if (frame.up !== "+Y" || frame.front !== "+Z" || frame.units !== "metre") problems.push("frame must be { up: +Y, front: +Z, units: metre }");

  const bounds = box(problems, source.bounds, "bounds");
  const diagonal = Math.hypot(...bounds.max.map((value, axis) => value - bounds.min[axis]));
  const height = bounds.max[1] - bounds.min[1];
  const tolerance = Number.isFinite(diagonal) ? diagonal * 0.001 : 0;
  if (Number.isFinite(diagonal)) {
    const center = bounds.min.map((value, axis) => (value + bounds.max[axis]) / 2);
    if (center.some((value) => Math.abs(value) > tolerance)) problems.push("bounds must be centred on the origin (the orbit pivot)");
    if (height < 1 || height > 4) problems.push("bounds height must be 1–4 metres; check the export units");
  }
  const groundSource = object(problems, source.ground, "ground");
  const groundY = number(problems, groundSource.y, "ground.y");
  if (Number.isFinite(groundY) && Number.isFinite(height) && (groundY < bounds.min[1] - tolerance || groundY > bounds.min[1] + height * 0.02)) {
    problems.push("ground.y must lie within 2% of the figure height above bounds.min.y");
  }

  const regionSource = object(problems, source.regions, "regions");
  const regions: Partial<Record<AgamemnonRegionName, AgamemnonBox>> = {};
  for (const name of Object.keys(regionSource)) {
    if (!isOneOf([...AGAMEMNON_INSPECTION_REGIONS, ...AGAMEMNON_OPTIONAL_REGIONS], name)) problems.push(`regions.${name} is not a known region`);
  }
  for (const name of [...AGAMEMNON_INSPECTION_REGIONS, ...AGAMEMNON_OPTIONAL_REGIONS]) {
    if (regionSource[name] === undefined) {
      if (isOneOf(AGAMEMNON_INSPECTION_REGIONS, name)) problems.push(`regions.${name} is required`);
      continue;
    }
    const region = box(problems, regionSource[name], `regions.${name}`, 0.02);
    if (Number.isFinite(diagonal) && region.min.every(Number.isFinite) && region.max.every(Number.isFinite) && !inside(region, bounds, tolerance)) {
      problems.push(`regions.${name} must lie inside bounds`);
    }
    regions[name] = region;
  }

  const cameraValue = camera(problems, source.camera);

  const materialSource = Array.isArray(source.materials) ? source.materials : [];
  if (!materialSource.length || materialSource.length > 8) problems.push("materials must list one to eight slots");
  const materials: AgamemnonMaterial[] = materialSource.map((entry, index) => {
    const material = object(problems, entry, `materials[${index}]`);
    if (!isOneOf(AGAMEMNON_MATERIAL_SLOTS, material.slot)) problems.push(`materials[${index}].slot must be one of ${AGAMEMNON_MATERIAL_SLOTS.join(", ")}`);
    const alphaMode = material.alphaMode ?? "OPAQUE";
    if (alphaMode !== "OPAQUE" && alphaMode !== "MASK") problems.push(`materials[${index}].alphaMode must be OPAQUE or MASK`);
    return { slot: material.slot as AgamemnonMaterialSlot, alphaMode: alphaMode as "OPAQUE" | "MASK", doubleSided: material.doubleSided === true };
  });
  if (new Set(materials.map((material) => material.slot)).size !== materials.length) problems.push("materials must not repeat a slot");

  const revealSource = object(problems, source.reveal, "reveal");
  if (revealSource.attribute !== AGAMEMNON_PATCH_ATTRIBUTE) problems.push(`reveal.attribute must be ${AGAMEMNON_PATCH_ATTRIBUTE}`);
  const patchSource = object(problems, revealSource.patches, "reveal.patches");
  const areas = Array.isArray(patchSource.areas) ? patchSource.areas : [];
  if (areas.length < AGAMEMNON_PATCH_LIMITS.min || areas.length > AGAMEMNON_PATCH_LIMITS.max) {
    problems.push(`reveal.patches.areas must list ${AGAMEMNON_PATCH_LIMITS.min}–${AGAMEMNON_PATCH_LIMITS.max} patches`);
  }
  if (areas.some((area) => !isFiniteNumber(area) || area <= 0)) problems.push("reveal.patches.areas must be positive areas in square metres");
  const totalArea = number(problems, revealSource.totalArea, "reveal.totalArea", Number.MIN_VALUE);
  const summed = areas.reduce((sum: number, area) => sum + (isFiniteNumber(area) ? area : 0), 0);
  if (Number.isFinite(totalArea) && Math.abs(summed - totalArea) > totalArea * 1e-6) problems.push("reveal.totalArea must equal the sum of patch areas");
  const names = patchSource.names;
  if (names !== undefined && (!Array.isArray(names) || names.length !== areas.length || names.some((name) => typeof name !== "string" || !name))) {
    problems.push("reveal.patches.names must name every patch when present");
  }

  const environmentSource = object(problems, source.environments ?? {}, "environments");
  const environments: Record<string, AgamemnonEnvironment> = {};
  for (const [key, entry] of Object.entries(environmentSource)) {
    const path = `environments.${key}`;
    const item = object(problems, entry, path);
    const environmentFile = file(problems, entry, path, [".hdr"]);
    if (item.format !== "rgbe") problems.push(`${path}.format must be rgbe (Radiance .hdr)`);
    const width = item.width;
    const heightValue = item.height;
    if (!isPositiveInteger(width) || !isPowerOfTwo(width as number) || (width as number) < 64 || (width as number) > 2048 || heightValue !== (width as number) / 2) {
      problems.push(`${path} must be a 2:1 equirectangular map, power-of-two width 64–2048`);
    }
    environments[key] = { ...environmentFile, format: "rgbe", width: width as number, height: heightValue as number };
  }

  const profileSource = object(problems, source.profiles, "profiles");
  for (const key of Object.keys(profileSource)) if (!isOneOf(AGAMEMNON_QUALITIES, key)) problems.push(`profiles.${key} is not a quality profile`);
  const profiles = {} as Record<AgamemnonQuality, AgamemnonProfile>;
  for (const quality of AGAMEMNON_QUALITIES) {
    const path = `profiles.${quality}`;
    const item = object(problems, profileSource[quality], path);
    const budget = AGAMEMNON_BUDGETS[quality];
    const glb = file(problems, item.glb, `${path}.glb`, [".glb"]);
    if (!isPositiveInteger(item.triangles) || (item.triangles as number) > budget.triangles) problems.push(`${path}.triangles must be 1–${budget.triangles}`);
    if (!isPositiveInteger(item.draws) || (item.draws as number) > budget.draws) problems.push(`${path}.draws must be 1–${budget.draws}`);
    if (item.vertices !== undefined && !isPositiveInteger(item.vertices)) problems.push(`${path}.vertices must be a positive integer`);
    const textures = (Array.isArray(item.textures) ? item.textures : []).map((entry, index) => texture(problems, entry, `${path}.textures[${index}]`, budget.maxTextureEdge));
    if (!Array.isArray(item.textures)) problems.push(`${path}.textures must be a list (it may be empty)`);
    if (new Set(textures.map((entry) => entry.image)).size !== textures.length) problems.push(`${path}.textures must describe each image once`);
    const environment = item.environment ?? null;
    if (environment !== null && (typeof environment !== "string" || !environments[environment])) problems.push(`${path}.environment must name an entry in environments or be null`);
    profiles[quality] = {
      glb,
      triangles: item.triangles as number,
      ...(item.vertices !== undefined ? { vertices: item.vertices as number } : {}),
      draws: item.draws as number,
      textures,
      environment: environment as string | null,
    };
  }
  if (profiles.compact.glb.url && profiles.compact.glb.url === profiles.detailed.glb.url) problems.push("profiles must deliver distinct GLB files");

  const posterSource = Array.isArray(source.posters) ? source.posters : [];
  if (source.posters !== undefined && !Array.isArray(source.posters)) problems.push("posters must be a list");
  // The canonical poster is the fallback. A replacement is optional and must
  // first match it in pose, crop, palette and dots (reviewed, not schema-checked).
  if (posterSource.length === 1) problems.push("replacement posters must supply at least two editions or none");
  const posters: AgamemnonPoster[] = posterSource.map((entry, index) => {
    const path = `posters[${index}]`;
    const item = object(problems, entry, path);
    const poster = file(problems, entry, path, [".webp"]);
    if (isPositiveInteger(poster.bytes) && poster.bytes > AGAMEMNON_POSTER_BYTE_LIMIT) problems.push(`${path} exceeds the ${AGAMEMNON_POSTER_BYTE_LIMIT}-byte poster budget`);
    if (!isPositiveInteger(item.width) || !isPositiveInteger(item.height)) problems.push(`${path} must declare its pixel width and height`);
    return { ...poster, width: item.width as number, height: item.height as number };
  });
  if (new Set(posters.map((poster) => poster.width)).size !== posters.length) problems.push("poster editions must have distinct widths");
  if (posters.length > 1 && posters.some((poster) => Math.abs(poster.width / poster.height - posters[0].width / posters[0].height) > 0.005 * posters[0].width / posters[0].height)) {
    problems.push("poster editions must share one aspect ratio");
  }

  const lookDevelopment = look(problems, source.lookDevelopment);
  const referenceValue = reference(problems, source.reference, bounds, status);
  const provenanceValue = provenance(problems, source.provenance, status === "fixture" || status === "delivery" ? status : undefined);

  const manifest: AgamemnonManifest = {
    schema: AGAMEMNON_MANIFEST_SCHEMA,
    version: AGAMEMNON_MANIFEST_VERSION,
    status: status as "fixture" | "delivery",
    label,
    frame: { up: "+Y", front: "+Z", units: "metre" },
    bounds,
    ground: { y: groundY },
    regions: regions as AgamemnonManifest["regions"],
    camera: cameraValue,
    materials,
    reveal: {
      attribute: AGAMEMNON_PATCH_ATTRIBUTE,
      totalArea,
      patches: { areas: areas as number[], ...(Array.isArray(names) ? { names: names as string[] } : {}) },
    },
    profiles,
    environments,
    lookDevelopment,
    posters,
    reference: referenceValue,
    provenance: provenanceValue,
  };
  if (!problems.length) {
    for (const quality of AGAMEMNON_QUALITIES) {
      const cost = agamemnonProfileCost(manifest, quality);
      if (cost.transferBytes > cost.budget.transferBytes) problems.push(`profiles.${quality} transfers ${cost.transferBytes} bytes, over its ${cost.budget.transferBytes}-byte budget`);
      if (cost.decodedBytes > cost.budget.decodedBytes) problems.push(`profiles.${quality} decodes to ${cost.decodedBytes} texture bytes, over its ${cost.budget.decodedBytes}-byte budget`);
    }
  }
  if (problems.length) throw new AgamemnonManifestError(problems);
  return manifest;
}
