import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkAgamemnonDelivery } from "../agamemnon-delivery-check";
import { readAccessor, readGlb } from "../agamemnon-glb";
import { parseAgamemnonManifest } from "../agamemnon-manifest";
import { rgbeDimensions } from "../agamemnon-delivery-check";
import { buildAgamemnonFixture, FIXTURE_DIRECTORY, FIXTURE_NOTICE } from "./agamemnon-fixture";
import { encodePng, rgbeEncode } from "./agamemnon-encoders";

const root = process.cwd();
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const shipped = (url: string) => new Uint8Array(readFileSync(path.join(root, "public", url)));
const built = buildAgamemnonFixture(sha256);

describe("temporary Agamemnon fixture", () => {
  it("ships exactly the bytes its generator produces", () => {
    const names = readdirSync(path.join(root, "public", FIXTURE_DIRECTORY)).filter((name) => name !== ".DS_Store").sort();
    expect(names).toEqual([...built.files.keys()].map((url) => path.basename(url)).sort());
    for (const [url, bytes] of built.files) expect(sha256(shipped(url)), url).toBe(sha256(bytes));
  });

  it("passes the full asset contract from the files on disk", () => {
    const manifest = JSON.parse(readFileSync(path.join(root, "public", FIXTURE_DIRECTORY, "manifest.json"), "utf8"));
    const report = checkAgamemnonDelivery(manifest, { read: (url) => { try { return shipped(url); } catch { return null; } }, sha256 });
    expect(report.problems).toEqual([]);
    expect(report.profiles.compact!.inspection.triangles).toBeLessThan(report.profiles.detailed!.inspection.triangles);
    expect(report.profiles.compact!.inspection.draws).toBeLessThanOrEqual(8);
  });

  it("can never pass for the finished sculpture", () => {
    const manifest = parseAgamemnonManifest(built.manifest);
    expect(manifest.status).toBe("fixture");
    expect(manifest.provenance.kind).toBe("temporary-fixture");
    expect(manifest.provenance.notice).toBe(FIXTURE_NOTICE);
    expect(manifest.label).toMatch(/not the Agamemnon sculpture/);
    expect(manifest.reference).toBeNull();
    for (const quality of ["compact", "detailed"] as const) {
      const document = readGlb(shipped(manifest.profiles[quality].glb.url));
      expect(document.json.asset?.generator).toMatch(/temporary fixture/);
      expect(document.json.nodes?.[0].name).toMatch(/not the sculpture/);
    }
  });

  it("faces every surface outward and keeps each inspection region on its shapes", () => {
    const manifest = parseAgamemnonManifest(built.manifest);
    const document = readGlb(shipped(manifest.profiles.compact.glb.url));
    let agreeing = 0;
    let total = 0;
    for (const primitive of document.json.meshes![0].primitives) {
      const positions = readAccessor(document, primitive.attributes.POSITION).values;
      const normals = readAccessor(document, primitive.attributes.NORMAL).values;
      const indices = readAccessor(document, primitive.indices!).values;
      for (let offset = 0; offset < indices.length; offset += 3) {
        const [a, b, c] = [indices[offset], indices[offset + 1], indices[offset + 2]];
        const edge1 = [0, 1, 2].map((axis) => positions[b * 3 + axis] - positions[a * 3 + axis]);
        const edge2 = [0, 1, 2].map((axis) => positions[c * 3 + axis] - positions[a * 3 + axis]);
        const face = [edge1[1] * edge2[2] - edge1[2] * edge2[1], edge1[2] * edge2[0] - edge1[0] * edge2[2], edge1[0] * edge2[1] - edge1[1] * edge2[0]];
        if (Math.hypot(...face) < 1e-12) continue;
        const normal = [0, 1, 2].map((axis) => normals[a * 3 + axis] + normals[b * 3 + axis] + normals[c * 3 + axis]);
        total += 1;
        if (face[0] * normal[0] + face[1] * normal[1] + face[2] * normal[2] > 0) agreeing += 1;
      }
    }
    // Winding and smooth normals agree, so back-face culling never opens a hole.
    expect(agreeing).toBe(total);
    const { regions, bounds } = manifest;
    expect(regions.helmet.min[1]).toBeGreaterThan(bounds.max[1] - 0.45);
    expect(regions.shield.max[0]).toBeGreaterThan(0.2);
    expect(regions.swordHand.min[0]).toBeLessThan(-0.2);
  });

  it("encodes PNG and Radiance data that standard readers accept", () => {
    const png = encodePng(3, 2, (x, y) => [x * 80, y * 120, 7, 255]);
    expect([...png.subarray(1, 4)].map((byte) => String.fromCharCode(byte)).join("")).toBe("PNG");
    expect(new DataView(png.buffer).getUint32(16)).toBe(3);
    expect(rgbeEncode(0, 0, 0)).toEqual([0, 0, 0, 0]);
    const [red, , , exponent] = rgbeEncode(3, 1, 0.5);
    // three.js decodes value / 255 × 2^(E − 128).
    expect(red / 255 * 2 ** (exponent - 128)).toBeCloseTo(3, 1);
    const environment = shipped(`${FIXTURE_DIRECTORY}/agamemnon-fixture-studio.hdr`);
    expect(rgbeDimensions(environment)).toEqual({ width: 128, height: 64 });
  });
});
