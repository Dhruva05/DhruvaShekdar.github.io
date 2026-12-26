import { describe, expect, it } from "vitest";
import { BoxGeometry, DataTexture, Mesh, MeshStandardMaterial, ShaderLib, Texture, type WebGLRenderer } from "three";
import { PatchDiscoveryState } from "./agamemnon-discovery";
import { AgamemnonPatchMask, patchDiscoveryShader } from "./agamemnon-patch-mask";

describe("shared PBR and shadow surface mask", () => {
  it("inserts the identical mask into physical, depth and distance shaders without removing normal/ORM processing", () => {
    const texture = new DataTexture();
    for (const name of ["physical", "depth", "distance"] as const) {
      const source = ShaderLib[name];
      const shader = { vertexShader: source.vertexShader, fragmentShader: source.fragmentShader, uniforms: {} };
      patchDiscoveryShader(shader, texture, 16);
      expect(shader.vertexShader).toContain("vAgamemnonPatch = _patch_id;");
      expect(shader.fragmentShader).toContain("if (texture2D(agamemnonPatchMask, vec2((vAgamemnonPatch + 0.5) / agamemnonPatchCount, 0.5)).r < 0.5) discard;");
      expect(shader.uniforms).toEqual({ agamemnonPatchMask: { value: texture }, agamemnonPatchCount: { value: 16 } });
      if (name === "physical") {
        for (const chunk of ["normal_fragment_maps", "roughnessmap_fragment", "metalnessmap_fragment", "lights_fragment_begin"]) expect(shader.fragmentShader).toContain(`#include <${chunk}>`);
      }
    }
  });

  it("uploads only a changed mask and disposes custom shadow resources exactly once", () => {
    const material = new MeshStandardMaterial({ normalMap: new Texture(), roughnessMap: new Texture() });
    const normal = material.normalMap;
    const compile = material.onBeforeCompile;
    const mesh = new Mesh(new BoxGeometry(), material);
    const state = new PatchDiscoveryState([1, 2, 3]);
    const mask = new AgamemnonPatchMask(mesh, state);
    let disposed = 0;
    mask.texture.addEventListener("dispose", () => { disposed += 1; });
    mesh.customDepthMaterial!.addEventListener("dispose", () => { disposed += 1; });
    mesh.customDistanceMaterial!.addEventListener("dispose", () => { disposed += 1; });
    expect(mask.sync()).toBe(true);
    const version = mask.texture.version;
    expect(mask.sync()).toBe(false);
    expect(mask.texture.version).toBe(version);
    state.reveal([1]);
    expect(mask.sync()).toBe(true);
    state.reveal([1]);
    expect(mask.sync()).toBe(false);
    expect(mask.uploads).toBe(2);
    expect(material.normalMap).toBe(normal);
    for (const target of [material, mesh.customDepthMaterial!, mesh.customDistanceMaterial!]) {
      const shader = { vertexShader: "#include <begin_vertex>", fragmentShader: "#include <clipping_planes_fragment>", uniforms: {} };
      target.onBeforeCompile(shader as Parameters<typeof target.onBeforeCompile>[0], {} as WebGLRenderer);
      expect(shader.uniforms).toHaveProperty("agamemnonPatchMask.value", mask.texture);
    }
    mask.dispose();
    mask.dispose();
    expect(disposed).toBe(3);
    expect(mesh.customDepthMaterial).toBeUndefined();
    expect(mesh.customDistanceMaterial).toBeUndefined();
    expect(material.onBeforeCompile).toBe(compile);
    expect(mask.sync()).toBe(false);
  });
});
