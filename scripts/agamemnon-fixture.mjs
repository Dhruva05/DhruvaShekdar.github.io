#!/usr/bin/env node
/**
 * Writes the temporary Agamemnon geometry fixture into public/agamemnon-fixture/
 * (plan task O2). The fixture is plain test shapes, labelled as such in its
 * manifest and in the viewer; it is not the sculpture and is replaced when
 * Astra's delivery lands in public/agamemnon/.
 *
 *   node scripts/agamemnon-fixture.mjs [--check yes]
 *
 * --check yes regenerates in memory and exits non-zero if any shipped file
 * differs, without writing. The same rules run in agamemnon-fixture.test.ts.
 */

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runnerImport } from "vite";
import { parseArgs } from "./scene-strip.mjs";

const args = parseArgs(process.argv, { check: "no" });
if (!["yes", "no"].includes(args.check)) throw new Error("--check must be yes or no");
const root = process.cwd();
const config = { configFile: false, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const load = async (file) => (await runnerImport(path.join(root, file), config)).module;
const fixture = await load("src/components/home/agamemnon/fixture/agamemnon-fixture.ts");
const delivery = await load("src/components/home/agamemnon/agamemnon-delivery-check.ts");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const { files, manifest } = fixture.buildAgamemnonFixture(sha256);

const report = delivery.checkAgamemnonDelivery(manifest, { read: (url) => files.get(url) ?? null, sha256 });
if (report.problems.length) throw new Error(`Generated fixture breaks the asset contract:\n${report.problems.join("\n")}`);

const directory = path.join(root, "public", fixture.FIXTURE_DIRECTORY);
const stale = [];
for (const [url, bytes] of files) {
  const file = path.join(root, "public", url);
  const existing = await readFile(file).catch(() => null);
  if (!existing || !Buffer.from(bytes).equals(existing)) stale.push(url);
}
const expected = new Set([...files.keys()].map((url) => path.basename(url)));
const extra = (await readdir(directory).catch(() => [])).filter((name) => !expected.has(name) && name !== ".DS_Store");

const summary = {
  directory: path.relative(root, directory),
  notice: fixture.FIXTURE_NOTICE,
  files: [...files].map(([url, bytes]) => ({ url, bytes: bytes.byteLength, sha256: sha256(bytes) })),
  profiles: Object.fromEntries(Object.entries(report.profiles).map(([quality, { inspection, cost }]) => [quality, {
    triangles: inspection.triangles, vertices: inspection.vertices, draws: inspection.draws,
    materials: inspection.materials.map((material) => material.name), patches: inspection.patches.areas.length,
    deliveredArea: Number(inspection.totalArea.toFixed(6)), transferBytes: cost.transferBytes, decodedBytes: cost.decodedBytes,
  }])),
  sourceArea: manifest.reveal.totalArea,
  stale,
  extra,
};

if (args.check === "yes") {
  console.log(JSON.stringify(summary, null, 2));
  if (stale.length || extra.length) process.exitCode = 1;
} else {
  await mkdir(directory, { recursive: true });
  for (const name of extra) await rm(path.join(directory, name));
  for (const [url, bytes] of files) await writeFile(path.join(root, "public", url), bytes);
  const evidence = path.join(root, "audit-artifacts/agamemnon-realism/browser/o2-fixture");
  await mkdir(evidence, { recursive: true });
  await writeFile(path.join(evidence, "fixture.json"), `${JSON.stringify({ ...summary, stale: [], written: stale }, null, 2)}\n`);
  console.log(JSON.stringify({ ...summary, written: stale }, null, 2));
}
