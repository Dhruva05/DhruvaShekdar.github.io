import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  BITMAP_ASSETS,
  BITMAP_RIG_MANIFESTS,
  HUMAN_ANATOMY_ROLES,
  ICARUS_ANATOMY_ROLES,
  resolveBitmapRigJoints,
} from "./rig-manifest";

describe("bitmap rig manifests", () => {
  it("declares every required human part for both figures", () => {
    expect(BITMAP_RIG_MANIFESTS.sisyphus.anatomy).toEqual(
      HUMAN_ANATOMY_ROLES,
    );
    expect(BITMAP_RIG_MANIFESTS.icarus.anatomy).toEqual(
      ICARUS_ANATOMY_ROLES,
    );
    expect(BITMAP_RIG_MANIFESTS.icarus.anatomy).toContain("left-wing");
    expect(BITMAP_RIG_MANIFESTS.icarus.anatomy).toContain("right-wing");
  });

  it("keeps every crop, pivot, and bound finite and normalized", () => {
    for (const manifest of Object.values(BITMAP_RIG_MANIFESTS)) {
      expect(manifest.layers.length).toBeGreaterThanOrEqual(2);
      for (const layer of manifest.layers) {
        expect(Object.values(layer.source).every(Number.isFinite)).toBe(true);
        expect(layer.source.width).toBeGreaterThan(0);
        expect(layer.source.height).toBeGreaterThan(0);
        expect(layer.pivot.x).toBeGreaterThanOrEqual(0);
        expect(layer.pivot.x).toBeLessThanOrEqual(1);
        expect(layer.pivot.y).toBeGreaterThanOrEqual(0);
        expect(layer.pivot.y).toBeLessThanOrEqual(1);
        expect(Object.values(layer.bounds).every(Number.isFinite)).toBe(true);
        expect(layer.bounds.minX).toBeLessThan(layer.bounds.maxX);
        expect(layer.bounds.minY).toBeLessThan(layer.bounds.maxY);
      }
    }
  });

  it("connects every declared anatomical role to a valid rigid joint", () => {
    for (const manifest of Object.values(BITMAP_RIG_MANIFESTS)) {
      const roles = new Set(manifest.joints.map((joint) => joint.role));
      expect(roles.size).toBe(manifest.anatomy.length);
      expect([...roles].sort()).toEqual([...manifest.anatomy].sort());

      for (const joint of manifest.joints) {
        expect(joint.position.x).toBeGreaterThanOrEqual(0);
        expect(joint.position.x).toBeLessThanOrEqual(1);
        expect(joint.position.y).toBeGreaterThanOrEqual(0);
        expect(joint.position.y).toBeLessThanOrEqual(1);
        if (joint.parent) expect(roles.has(joint.parent)).toBe(true);
      }
    }
  });

  it("preserves every parent-child limb length through sampled rotations", () => {
    for (const kind of ["sisyphus", "icarus"] as const) {
      const poses = [-0.42, -0.1, 0.24, 0.61].map((rotation) =>
        resolveBitmapRigJoints(kind, { x: 160, y: 220 }, 0.42, rotation),
      );
      const baseline = poses[0];
      for (const pose of poses.slice(1)) {
        for (const baselineJoint of baseline) {
          if (!baselineJoint.parent) continue;
          const baselineParent = baseline.find(
            (joint) => joint.role === baselineJoint.parent,
          );
          const joint = pose.find(
            (candidate) => candidate.role === baselineJoint.role,
          );
          const parent = pose.find(
            (candidate) => candidate.role === baselineJoint.parent,
          );
          expect(baselineParent).toBeDefined();
          expect(joint).toBeDefined();
          expect(parent).toBeDefined();
          if (!baselineParent || !joint || !parent) continue;

          const baselineLength = Math.hypot(
            baselineJoint.x - baselineParent.x,
            baselineJoint.y - baselineParent.y,
          );
          const sampledLength = Math.hypot(
            joint.x - parent.x,
            joint.y - parent.y,
          );
          expect(sampledLength).toBeCloseTo(baselineLength, 8);
        }
      }
    }
  });

  it("ships only compact base-path-ready WebP layers", () => {
    let totalBytes = 0;
    for (const asset of Object.values(BITMAP_ASSETS)) {
      expect(asset.path).toMatch(/^\/images\/mythic\/.+\.webp$/);
      const filePath = path.join(process.cwd(), "public", asset.path);
      expect(existsSync(filePath)).toBe(true);
      const bytes = statSync(filePath).size;
      totalBytes += bytes;
      expect(bytes).toBeLessThan(300 * 1024);
    }
    expect(totalBytes).toBeLessThan(750 * 1024);
  });

  it("keeps runtime compositing free of full-frame pixel reads", () => {
    const source = readFileSync(
      path.join(
        process.cwd(),
        "src/components/home/mythic-animation/reference-bitmap-field.ts",
      ),
      "utf8",
    );
    expect(source).not.toContain("getImageData");
    expect(source).not.toContain("createPrintCells");
    expect(source).not.toContain("Uint8ClampedArray");
  });

  it("clears the entire logical canvas before drawing each pose", () => {
    const renderer = readFileSync(
      path.join(
        process.cwd(),
        "src/components/home/mythic-animation/renderer.ts",
      ),
      "utf8",
    );
    const baseRenderer = renderer.slice(
      renderer.indexOf("export function renderMythicSceneBase"),
      renderer.indexOf("export function renderMythicScene("),
    );
    expect(baseRenderer).toContain("context.setTransform(1, 0, 0, 1, 0, 0)");
    expect(baseRenderer).toContain(
      "context.fillRect(0, 0, state.width, state.height)",
    );
  });
});
