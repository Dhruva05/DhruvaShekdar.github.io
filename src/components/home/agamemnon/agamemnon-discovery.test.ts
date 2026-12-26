import { describe, expect, it } from "vitest";
import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry } from "three";
import { PatchDiscoveryState } from "./agamemnon-discovery";
import { preparePatchVisibility } from "./agamemnon-patch-visibility";

function cube() {
  const geometry = new BoxGeometry(2, 2, 2);
  geometry.setAttribute("_patch_id", new BufferAttribute(Float32Array.from({ length: 24 }, (_, index) => Math.floor(index / 4)), 1));
  return new Mesh(geometry, new MeshStandardMaterial());
}
function cameraAt(x: number, y: number, z: number) {
  const camera = new PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe("source-area patch discovery", () => {
  it("accumulates distinct patches using source area rather than face or patch count", () => {
    const state = new PatchDiscoveryState([1, 4, 10]);
    expect(state.reveal([0, 0, 1])).toBe(true);
    expect(state.revealed).toBe(2);
    expect(state.revealedArea).toBe(5);
    expect(state.coverage).toBeCloseTo(1 / 3);
    const version = state.version;
    expect(state.reveal([1, 0])).toBe(false);
    expect(state.version).toBe(version);
    expect(state.showComplete()).toBe(true);
    expect(state.coverage).toBe(1);
    expect(state.revealedArea).toBe(state.totalArea);
    expect(state.showComplete()).toBe(false);
    expect(new PatchDiscoveryState(state.areas).revealed).toBe(0);
  });

  it("rejects invalid area definitions and unknown patches", () => {
    for (const areas of [[], [0], [-1], [Infinity], [NaN]]) expect(() => new PatchDiscoveryState(areas)).toThrow(RangeError);
    expect(() => new PatchDiscoveryState([1]).reveal([1])).toThrow(RangeError);
  });

  it("finds actual front, side and back surfaces and retains them on camera reset", () => {
    const visibility = preparePatchVisibility(cube());
    const state = new PatchDiscoveryState([1, 2, 3, 4, 5, 6]);
    const front = cameraAt(0, 0, 5);
    expect(visibility.discover(front, state)).toBe(true);
    expect([...state.mask]).toEqual([0, 0, 0, 0, 255, 0]);
    expect(state.revealedArea).toBe(5);
    const queries = visibility.queries;
    expect(visibility.discover(front, state)).toBe(false);
    expect(visibility.queries).toBe(queries);
    expect(visibility.discover(cameraAt(5, 0, 0), state)).toBe(true);
    expect(visibility.discover(cameraAt(0, 0, -5), state)).toBe(true);
    expect(state.revealed).toBe(3);
    const version = state.version;
    visibility.discover(front, state);
    expect(state.version).toBe(version);
    expect(state.revealedArea).toBe(12);
  });

  it("does not see through undiscovered geometry", () => {
    const root = new Group();
    root.add(cube());
    const cover = new PlaneGeometry(4, 4);
    cover.setAttribute("_patch_id", new BufferAttribute(new Float32Array(4).fill(6), 1));
    const occluder = new Mesh(cover, new MeshStandardMaterial());
    occluder.position.z = 1.5;
    root.add(occluder);
    const state = new PatchDiscoveryState([1, 1, 1, 1, 1, 1, 1]);
    preparePatchVisibility(root).discover(cameraAt(0, 0, 5), state);
    expect([...state.mask]).toEqual([0, 0, 0, 0, 0, 0, 255]);
  });

  it("respects the authored crop and real node transforms", () => {
    const mesh = cube();
    mesh.rotation.y = Math.PI;
    const visibility = preparePatchVisibility(mesh);
    const state = new PatchDiscoveryState([1, 1, 1, 1, 1, 1]);
    const camera = cameraAt(0, 0, 5);
    expect(visibility.discover(camera, state, { left: 0.9, right: 1, bottom: -1, top: 1 })).toBe(false);
    visibility.discover(camera, state);
    expect([...state.mask]).toEqual([0, 0, 0, 0, 0, 255]);
  });

  it("keeps camera inspection and complete state independent", () => {
    const visibility = preparePatchVisibility(cube());
    const state = new PatchDiscoveryState([1, 1, 1, 1, 1, 1]);
    state.showComplete();
    visibility.discover(cameraAt(5, 2, -4), state);
    expect(visibility.queries).toBe(0);
    expect(state.complete).toBe(true);
  });
});
