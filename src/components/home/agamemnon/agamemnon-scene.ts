/**
 * Turns verified delivery bytes into a renderable three.js model and releases
 * every GPU-backed object it created. Discovery state (O4) will live beside
 * this, never inside it, so disposing a model never resets what a visitor found.
 */

import {
  Box3,
  type BufferGeometry,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PMREMGenerator,
  type Scene,
  Sphere,
  Texture,
  Vector3,
  type WebGLRenderTarget,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import {
  AGAMEMNON_INSPECTION_REGIONS,
  type AgamemnonInspectionRegion,
  type AgamemnonManifest,
  type AgamemnonQuality,
} from "./agamemnon-manifest";

/** three.js lower-cases custom glTF attributes. */
export const PATCH_ATTRIBUTE = "_patch_id";

export type AgamemnonTextureRecord = { readonly material: string; readonly slot: string; readonly colorSpace: string; readonly width: number; readonly height: number };

export type AgamemnonModel = {
  readonly root: Object3D;
  readonly bounds: Box3;
  readonly regions: Readonly<Record<AgamemnonInspectionRegion, Box3>>;
  readonly triangles: number;
  readonly draws: number;
  readonly materials: readonly string[];
  readonly patchCount: number;
  readonly totalArea: number;
  readonly textures: readonly AgamemnonTextureRecord[];
};

export class AgamemnonModelError extends Error {
  constructor(message: string) {
    super(`The Agamemnon model does not match its manifest: ${message}`);
    this.name = "AgamemnonModelError";
  }
}

const MAP_KEYS = ["map", "normalMap", "aoMap", "roughnessMap", "metalnessMap", "emissiveMap", "sheenColorMap", "sheenRoughnessMap",
  "specularIntensityMap", "specularColorMap", "clearcoatMap", "clearcoatRoughnessMap", "clearcoatNormalMap", "alphaMap", "bumpMap"] as const;

export async function parseAgamemnonGlb(bytes: ArrayBuffer): Promise<Object3D> {
  const gltf = await new GLTFLoader().parseAsync(bytes, "");
  return gltf.scene;
}

/** Checks the parsed model against the manifest and prepares it for lighting. */
export function prepareAgamemnonModel(root: Object3D, manifest: AgamemnonManifest, quality: AgamemnonQuality): AgamemnonModel {
  root.updateMatrixWorld(true);
  const slots = new Set(manifest.materials.map((material) => material.slot as string));
  const materials = new Set<string>();
  const textures: AgamemnonTextureRecord[] = [];
  const seenTextures = new Set<Texture>();
  const patchIds = new Set<number>();
  let triangles = 0;
  let draws = 0;
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (Array.isArray(object.material)) throw new AgamemnonModelError(`mesh ${object.name} uses a material array`);
    const material = object.material as Material & Record<string, unknown>;
    if (!slots.has(material.name)) throw new AgamemnonModelError(`material ${material.name} is not a listed slot`);
    const geometry = object.geometry as BufferGeometry;
    const patches = geometry.getAttribute(PATCH_ATTRIBUTE);
    if (!patches) throw new AgamemnonModelError(`mesh ${object.name} has no reveal patch attribute`);
    for (let index = 0; index < patches.count; index += 1) patchIds.add(patches.getX(index));
    triangles += (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
    draws += 1;
    materials.add(material.name);
    object.castShadow = true;
    object.receiveShadow = true;
    // Sharpen surface micro-detail on sculpted slots.
    // Boost skin, leather, blade, armor, and gold normal maps so anatomical muscle
    // definition, veins, straps, and weapon edges remain crisp through the halftone pass.
    if (material instanceof MeshStandardMaterial && material.normalMap) {
      const scale = (material.name === "skin" || material.name === "leather")
        ? 2.2
        : (material.name === "armor" || material.name === "gold")
          ? 2.0
          : (material.name === "blade" ? 1.8 : 1.5);
      material.normalScale.set(scale, scale);
    }
    if (material instanceof MeshStandardMaterial) {
      // Prevent over-occlusion in baked ambient occlusion maps from crushing anatomical forms
      // into pitch black, particularly on muscular arms, neck, and torso crevices.
      material.aoMapIntensity = material.name === "skin" ? 0.35 : 0.65;
    }
    for (const key of MAP_KEYS) {
      const texture = material[key];
      if (!(texture instanceof Texture) || seenTextures.has(texture)) continue;
      seenTextures.add(texture);
      const image = texture.image as { width?: number; height?: number } | undefined;
      textures.push({ material: material.name, slot: key, colorSpace: texture.colorSpace, width: image?.width ?? 0, height: image?.height ?? 0 });
    }
  });
  const profile = manifest.profiles[quality];
  if (triangles !== profile.triangles) throw new AgamemnonModelError(`it draws ${triangles} triangles; the manifest says ${profile.triangles}`);
  if (draws !== profile.draws) throw new AgamemnonModelError(`it has ${draws} draws; the manifest says ${profile.draws}`);
  const bounds = new Box3().setFromObject(root, true);
  const expected = new Box3(new Vector3(...manifest.bounds.min), new Vector3(...manifest.bounds.max));
  const tolerance = expected.getSize(new Vector3()).length() * 0.002;
  const offAxis = (["x", "y", "z"] as const).some((axis) => Math.abs(bounds.min[axis] - expected.min[axis]) > tolerance || Math.abs(bounds.max[axis] - expected.max[axis]) > tolerance);
  if (bounds.isEmpty() || offAxis) throw new AgamemnonModelError("its bounds differ from the manifest's frame");
  const regions = Object.fromEntries(AGAMEMNON_INSPECTION_REGIONS.map((name) => [name,
    new Box3(new Vector3(...manifest.regions[name].min), new Vector3(...manifest.regions[name].max))])) as Record<AgamemnonInspectionRegion, Box3>;
  return {
    root,
    bounds,
    regions,
    triangles,
    draws,
    materials: [...materials],
    patchCount: patchIds.size,
    totalArea: manifest.reveal.totalArea,
    textures,
  };
}

/** Parses the delivered RGBE environment as a half-float equirectangular map. */
export function parseAgamemnonEnvironment(bytes: ArrayBuffer): Texture {
  const texture = new HDRLoader().setDataType(HalfFloatType).createDataTexture(bytes);
  texture.mapping = EquirectangularReflectionMapping;
  texture.name = "Agamemnon environment";
  return texture;
}

export type AgamemnonLighting = {
  readonly lights: readonly DirectionalLight[];
  readonly environment: WebGLRenderTarget | null;
  /** Pointer-driven grazing light, initially at intensity 0. Caller animates position and intensity. */
  readonly grazingLight: DirectionalLight;
};

/**
 * The manifest's look development: directional lights aimed at the pivot and
 * a prefiltered environment. One shadow caster, fitted to the model's bounds.
 * A fourth `grazingLight` starts at intensity 0 and is animated by the viewer
 * in response to pointer movement, adding a warm specular graze.
 */
export function applyAgamemnonLighting(scene: Scene, manifest: AgamemnonManifest, bounds: Box3, environment: Texture | null, pmrem: PMREMGenerator | null): AgamemnonLighting {
  const look = manifest.lookDevelopment;
  const radius = bounds.getBoundingSphere(new Sphere()).radius || 1;
  const lights = look.lights.map((entry) => {
    const light = new DirectionalLight(entry.color, entry.intensity);
    light.position.copy(new Vector3(...entry.direction).normalize().multiplyScalar(radius * 3));
    light.target.position.set(0, 0, 0);
    if (entry.castShadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(look.shadowMapSize, look.shadowMapSize);
      const extent = radius * 1.1;
      Object.assign(light.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: radius * 0.5, far: radius * 6 });
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.normalBias = radius * 0.004;
    }
    scene.add(light, light.target);
    return light;
  });
  // Grazing fill: warm bronze glancing light that rims arms and contours, animated by pointer in viewer.
  const grazingLight = new DirectionalLight(0xffe8b5, 0.45);
  grazingLight.name = "agamemnon-grazing";
  grazingLight.position.set(radius * 1.5, radius * 1.8, radius * 1.2);
  grazingLight.target.position.set(0, 0, 0);
  scene.add(grazingLight, grazingLight.target);
  // Anatomical fill: warm bronze key rim for the sword arm (-X) and lateral contours,
  // matching the warm vascular highlights in the canonical 2D artwork.
  const armLight = new DirectionalLight(0xffdfa8, 1.5);
  armLight.name = "agamemnon-arm-fill";
  armLight.position.set(-radius * 1.8, radius * 0.9, radius * 1.3);
  armLight.target.position.set(-0.35, -0.05, 0.05);
  scene.add(armLight, armLight.target);
  let target: WebGLRenderTarget | null = null;
  if (environment && pmrem) {
    target = pmrem.fromEquirectangular(environment);
    scene.environment = target.texture;
    scene.environmentIntensity = look.environmentIntensity;
    scene.environmentRotation.set(0, look.environmentRotationY, 0);
  }
  return { lights, environment: target, grazingLight };
}

export type AgamemnonDisposal = { geometries: number; materials: number; textures: number };

/** Disposes every geometry, material and texture under `root`, and closes decoded bitmaps. */
export function disposeAgamemnonObject(root: Object3D): AgamemnonDisposal {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((object) => {
    if (object instanceof Mesh) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
    if (object instanceof DirectionalLight) object.shadow.dispose();
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) {
    texture.dispose();
    const image = texture.image as { close?: () => void } | undefined;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
  }
  return { geometries: geometries.size, materials: materials.size, textures: textures.size };
}
