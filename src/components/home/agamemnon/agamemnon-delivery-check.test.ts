import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agamemnonCanonical } from "@/content/agamemnon";
import { checkAgamemnonDelivery, rgbeDimensions } from "./agamemnon-delivery-check";
import { AGAMEMNON_REQUIRED_LANDMARK_FEATURES } from "./agamemnon-manifest";
import { cuboid, webpExtended } from "./agamemnon-test-assets";

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const rgbe = (width: number, height: number) => {
  const header = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const bytes = new Uint8Array(header.byteLength + width * height * 4);
  bytes.set(header);
  return bytes;
};

/** A cuboid manifest whose listed files exist in memory with correct hashes. */
function delivery() {
  const asset = cuboid();
  const environment = rgbe(64, 32);
  const posters = [webpExtended(640, 960), webpExtended(960, 1440)];
  const store = new Map<string, Uint8Array>([
    ["/agamemnon-test/compact.glb", asset.glb],
    ["/agamemnon-test/detailed.glb", asset.glb],
    ["/agamemnon-test/studio.hdr", environment],
    ["/agamemnon-test/poster-640.webp", posters[0]],
    ["/agamemnon-test/poster-960.webp", posters[1]],
  ]);
  const manifest = {
    ...asset.manifest,
    status: "delivery",
    profiles: Object.fromEntries(Object.entries(asset.manifest.profiles).map(([quality, profile]) => [quality, {
      ...profile, glb: { ...profile.glb, sha256: sha256(asset.glb) }, environment: "studio",
    }])),
    environments: { studio: { url: "/agamemnon-test/studio.hdr", bytes: environment.byteLength, sha256: sha256(environment), format: "rgbe", width: 64, height: 32 } },
    posters: posters.map((bytes, index) => ({ url: `/agamemnon-test/poster-${[640, 960][index]}.webp`, bytes: bytes.byteLength, sha256: sha256(bytes), width: [640, 960][index], height: [960, 1440][index] })),
    reference: {
      poster: { url: agamemnonCanonical.poster.url, sha256: agamemnonCanonical.poster.sha256 },
      illustration: { url: agamemnonCanonical.illustration.url, sha256: agamemnonCanonical.illustration.sha256 },
      camera: { position: [0.5, 0.1, 5], target: [0, 0, 0], fovDegrees: 28 },
      render: { path: "audit-artifacts/agamemnon-realism/source/test.png", sha256: sha256(environment), width: 512, height: 768 },
      landmarks: AGAMEMNON_REQUIRED_LANDMARK_FEATURES.map((feature, index) => ({ name: feature, feature, image: [0.5, 0.1 + index * 0.1], world: [0, 0.9 - index * 0.25, 0.2] })),
    },
    provenance: { ...asset.manifest.provenance, kind: "original-sculpt", sourceFiles: [{ path: "docs/masters/test.blend", sha256: sha256(asset.glb) }] },
  };
  return { manifest, store, files: { read: (url: string) => store.get(url) ?? null, sha256 } };
}

describe("Agamemnon delivery check", () => {
  it("passes a manifest whose files, hashes, GLB contents, environment and posters agree", () => {
    const { manifest, files } = delivery();
    const report = checkAgamemnonDelivery(manifest, files);
    expect(report.problems).toEqual([]);
    expect(report.manifest?.status).toBe("delivery");
    expect(report.profiles.compact?.inspection.triangles).toBe(48);
    expect(report.profiles.detailed?.cost.transferBytes).toBe(manifest.profiles.detailed.glb.bytes + manifest.environments.studio.bytes);
  });

  it("fails closed on missing, resized or altered files", () => {
    const missing = delivery();
    missing.store.delete("/agamemnon-test/studio.hdr");
    expect(checkAgamemnonDelivery(missing.manifest, missing.files).problems.join()).toMatch(/environments\.studio \/agamemnon-test\/studio\.hdr is missing/);
    const altered = delivery();
    const glb = altered.store.get("/agamemnon-test/compact.glb")!.slice();
    glb[glb.byteLength - 1] ^= 1;
    altered.store.set("/agamemnon-test/compact.glb", glb);
    expect(checkAgamemnonDelivery(altered.manifest, altered.files).problems.join()).toMatch(/compact\.glb does not match its sha256/);
    const resized = delivery();
    resized.store.set("/agamemnon-test/poster-640.webp", webpExtended(600, 900));
    const problems = checkAgamemnonDelivery(resized.manifest, resized.files).problems.join("\n");
    expect(problems).toMatch(/posters\[0\] is 600×900; the manifest says 640×960/);
    expect(problems).toMatch(/posters\[0\] .* does not match its sha256/);
  });

  it("returns manifest problems without touching any file", () => {
    const { manifest } = delivery();
    let reads = 0;
    const report = checkAgamemnonDelivery({ ...manifest, version: 9 }, { read: () => { reads += 1; return null; }, sha256 });
    expect(report.manifest).toBeNull();
    expect(report.problems.join()).toMatch(/version 9 is not supported/);
    expect(reads).toBe(0);
  });

  it("reads Radiance headers and rejects other formats", () => {
    expect(rgbeDimensions(rgbe(512, 256))).toEqual({ width: 512, height: 256 });
    expect(rgbeDimensions(new TextEncoder().encode("#?RADIANCE\nFORMAT=32-bit_rle_xyze\n\n-Y 2 +X 4\n"))).toBeNull();
    expect(rgbeDimensions(new Uint8Array(64))).toBeNull();
  });
});
