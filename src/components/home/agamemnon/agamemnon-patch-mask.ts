/** One small, persistent mask shared by the unchanged PBR and shadow shaders. */
import {
  DataTexture, type Material, Mesh, MeshDepthMaterial, MeshDistanceMaterial,
  NearestFilter, NoColorSpace, type Object3D, RedFormat, RGBADepthPacking, UnsignedByteType,
} from "three";
import type { PatchDiscoveryState } from "./agamemnon-discovery";

export type PatchShader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, unknown> };

/** Inject only the visibility test: retain Three's complete normal/ORM/lighting pipeline. */
export function patchDiscoveryShader(shader: PatchShader, texture: DataTexture, count: number): void {
  if (!shader.vertexShader.includes("#include <begin_vertex>") || !shader.fragmentShader.includes("#include <clipping_planes_fragment>")) {
    throw new Error("The sculpture material cannot apply the shared surface mask");
  }
  shader.uniforms.agamemnonPatchMask = { value: texture };
  shader.uniforms.agamemnonPatchCount = { value: count };
  shader.vertexShader = "attribute float _patch_id;\nvarying float vAgamemnonPatch;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAgamemnonPatch = _patch_id;");
  shader.fragmentShader = "uniform sampler2D agamemnonPatchMask;\nuniform float agamemnonPatchCount;\nvarying float vAgamemnonPatch;\n" + shader.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (texture2D(agamemnonPatchMask, vec2((vAgamemnonPatch + 0.5) / agamemnonPatchCount, 0.5)).r < 0.5) discard;");
}

export class AgamemnonPatchMask {
  readonly texture: DataTexture;
  uploads = 0;
  private version = -1;
  private disposed = false;
  private readonly restore: (() => void)[] = [];

  constructor(root: Object3D, private readonly state: PatchDiscoveryState) {
    this.texture = new DataTexture(state.mask, state.mask.length, 1, RedFormat, UnsignedByteType);
    this.texture.name = "Agamemnon discovered surface patches";
    this.texture.colorSpace = NoColorSpace;
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.unpackAlignment = 1;
    const materials = new Set<Material>();
    const attach = (material: Material) => {
      if (materials.has(material)) return;
      materials.add(material);
      const compile = material.onBeforeCompile;
      const key = material.customProgramCacheKey;
      const previousKey = key.call(material);
      material.onBeforeCompile = (shader, renderer) => { compile.call(material, shader, renderer); patchDiscoveryShader(shader, this.texture, state.mask.length); };
      material.customProgramCacheKey = () => `${previousKey}|agamemnon-surface-mask-v1`;
      material.needsUpdate = true;
      this.restore.push(() => { material.onBeforeCompile = compile; material.customProgramCacheKey = key; });
    };
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) attach(material);
      const oldDepth = object.customDepthMaterial;
      const oldDistance = object.customDistanceMaterial;
      const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
      const distance = new MeshDistanceMaterial();
      // WebGLShadowMap copies map/alphaTest/displacement/side from the source
      // material onto these, preserving cutouts as well as our patch visibility.
      attach(depth);
      attach(distance);
      object.customDepthMaterial = depth;
      object.customDistanceMaterial = distance;
      this.restore.push(() => {
        object.customDepthMaterial = oldDepth;
        object.customDistanceMaterial = oldDistance;
        depth.dispose();
        distance.dispose();
      });
    });
  }

  /** A revisited angle changes neither texture version nor GPU upload requests. */
  sync(): boolean {
    if (this.disposed || this.version === this.state.version) return false;
    this.texture.needsUpdate = true;
    this.version = this.state.version;
    this.uploads += 1;
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const restore of this.restore) restore();
    this.texture.dispose();
  }
}
