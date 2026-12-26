import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeGlb, readGlb } from "./agamemnon-glb";
import { AgamemnonLoadError, loadAgamemnonAsset, resetAgamemnonRequests, selectAgamemnonFinish, type AgamemnonFetcher } from "./agamemnon-loader";

const root = process.cwd();
const FIXTURE_MANIFEST = "/agamemnon-fixture/manifest.json";
const fixtureFile = (url: string) => new Uint8Array(readFileSync(path.join(root, "public", url)));
const manifestJson = () => JSON.parse(readFileSync(path.join(root, "public", FIXTURE_MANIFEST), "utf8"));

/** Serves the shipped fixture, with optional overrides, and counts every request. */
function server(overrides: Record<string, Uint8Array | number> = {}) {
  const calls: string[] = [];
  const fetcher: AgamemnonFetcher = async (url) => {
    calls.push(url);
    const override = overrides[url];
    if (typeof override === "number") return { ok: false, status: override, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = override ?? fixtureFile(url.replace(/^\/base/, ""));
    return { ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer };
  };
  return { calls, fetcher };
}
const resolve = (url: string) => `/base${url}`;
const options = (fetcher: AgamemnonFetcher, extra: Partial<Parameters<typeof loadAgamemnonAsset>[0]> = {}) => ({
  manifestUrl: FIXTURE_MANIFEST, search: "", innerWidth: 1440, fetcher, resolve, ...extra,
});
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

afterEach(() => resetAgamemnonRequests());

describe("Agamemnon asset loader", () => {
  it("loads the manifest, then only the selected profile's mesh and environment, through the base path", async () => {
    const { calls, fetcher } = server();
    const asset = await loadAgamemnonAsset(options(fetcher));
    expect(asset.quality).toBe("detailed");
    expect(asset.glb.byteLength).toBe(asset.manifest.profiles.detailed.glb.bytes);
    expect(asset.environment?.byteLength).toBe(asset.manifest.environments.studio.bytes);
    expect(calls.sort()).toEqual([
      "/base/agamemnon-fixture/agamemnon-fixture-detailed.glb",
      "/base/agamemnon-fixture/agamemnon-fixture-studio.hdr",
      "/base/agamemnon-fixture/manifest.json",
    ]);
    expect(calls.some((url) => url.includes("compact"))).toBe(false);
  });

  it("picks compact below 1024 px and honours the audit override", async () => {
    const narrow = server();
    expect((await loadAgamemnonAsset(options(narrow.fetcher, { innerWidth: 390 }))).quality).toBe("compact");
    resetAgamemnonRequests();
    const override = server();
    expect((await loadAgamemnonAsset(options(override.fetcher, { innerWidth: 390, search: "?quality=detailed" }))).quality).toBe("detailed");
  });

  it("shares requests between a StrictMode double mount and a later remount", async () => {
    const { calls, fetcher } = server();
    const [first, second] = await Promise.all([loadAgamemnonAsset(options(fetcher)), loadAgamemnonAsset(options(fetcher))]);
    const third = await loadAgamemnonAsset(options(fetcher));
    expect(calls).toHaveLength(3);
    // Each mount still receives the bytes; parsing and GPU state stay per mount.
    expect(first.glb.byteLength).toBe(second.glb.byteLength);
    expect(third.manifest.label).toBe(first.manifest.label);
  });

  it("fails closed at the stage that broke, and forgets the failure so a retry fetches again", async () => {
    const missing = server({ "/base/agamemnon-fixture/manifest.json": 404 });
    await expect(loadAgamemnonAsset(options(missing.fetcher))).rejects.toMatchObject({ stage: "manifest" });
    const recovered = server();
    await expect(loadAgamemnonAsset(options(recovered.fetcher))).resolves.toMatchObject({ quality: "detailed" });
    expect(recovered.calls).toContain("/base/agamemnon-fixture/manifest.json");
  });

  it("rejects an invalid manifest with every contract problem", async () => {
    const broken = server({ "/base/agamemnon-fixture/manifest.json": encode({ ...manifestJson(), version: 7, status: "final" }) });
    const error = await loadAgamemnonAsset(options(broken.fetcher)).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AgamemnonLoadError);
    expect((error as AgamemnonLoadError).stage).toBe("manifest");
    expect((error as AgamemnonLoadError).problems.join()).toMatch(/version 7 is not supported.*status must be fixture or delivery/);
  });

  it("rejects a mesh whose length differs from the manifest or that needs an unsupported decoder", async () => {
    const detailed = "/base/agamemnon-fixture/agamemnon-fixture-detailed.glb";
    const truncated = server({ [detailed]: fixtureFile("/agamemnon-fixture/agamemnon-fixture-detailed.glb").subarray(0, 1000) });
    await expect(loadAgamemnonAsset(options(truncated.fetcher))).rejects.toMatchObject({ stage: "mesh", message: expect.stringMatching(/is 1000 bytes; the manifest says/) });
    resetAgamemnonRequests();
    const original = readGlb(fixtureFile("/agamemnon-fixture/agamemnon-fixture-detailed.glb"));
    const draco = writeGlb({ ...original.json, extensionsUsed: ["KHR_draco_mesh_compression"], extensionsRequired: ["KHR_draco_mesh_compression"] }, original.bin!);
    const manifest = manifestJson();
    manifest.profiles.detailed.glb = { ...manifest.profiles.detailed.glb, bytes: draco.byteLength, sha256: createHash("sha256").update(draco).digest("hex") };
    const compressed = server({ [detailed]: draco, "/base/agamemnon-fixture/manifest.json": encode(manifest) });
    await expect(loadAgamemnonAsset(options(compressed.fetcher))).rejects.toMatchObject({ stage: "mesh", message: expect.stringMatching(/KHR_draco_mesh_compression is outside contract v1/) });
  });

  it("reports a missing environment separately from the mesh", async () => {
    const broken = server({ "/base/agamemnon-fixture/agamemnon-fixture-studio.hdr": 500 });
    await expect(loadAgamemnonAsset(options(broken.fetcher))).rejects.toMatchObject({ stage: "environment" });
  });
});

describe("Agamemnon finish selection", () => {
  it("presents the halftone and keeps the PBR and reference views as audit diagnostics", () => {
    expect(selectAgamemnonFinish("")).toBe("halftone");
    expect(selectAgamemnonFinish("?finish=pbr")).toBe("pbr");
    expect(selectAgamemnonFinish("?finish=reference&quality=compact")).toBe("reference");
    expect(selectAgamemnonFinish("?finish=voxels")).toBe("halftone");
  });
});
