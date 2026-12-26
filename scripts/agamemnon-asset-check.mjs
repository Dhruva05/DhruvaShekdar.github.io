#!/usr/bin/env node
/**
 * Pre-handoff check for Agamemnon deliveries (docs/agamemnon-asset-contract.md).
 *
 *   node scripts/agamemnon-asset-check.mjs --manifest public/agamemnon/manifest.json
 *
 * Applies the same TypeScript rules as `agamemnon-delivery.test.ts` through
 * Vite's module runner. Manifest URLs are bare public paths, resolved against
 * `--public` (default `public`). Prints a JSON summary and exits non-zero on any
 * contract problem. Read-only: it never writes into public/.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runnerImport } from "vite";
import { parseArgs } from "./scene-strip.mjs";

const args = parseArgs(process.argv, { manifest: "public/agamemnon/manifest.json", public: "public" });
const root = process.cwd();
const config = { configFile: false, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const { module } = await runnerImport(path.join(root, "src/components/home/agamemnon/agamemnon-delivery-check.ts"), config);
const publicRoot = path.resolve(args.public);
const files = {
  read(url) {
    const file = path.resolve(publicRoot, `.${url}`);
    if (!file.startsWith(`${publicRoot}${path.sep}`)) return null;
    try {
      return new Uint8Array(readFileSync(file));
    } catch {
      return null;
    }
  },
  sha256: (bytes) => createHash("sha256").update(bytes).digest("hex"),
};
const manifestJson = JSON.parse(readFileSync(args.manifest, "utf8"));
const report = module.checkAgamemnonDelivery(manifestJson, files);
const summary = {
  manifest: args.manifest,
  status: report.manifest?.status ?? null,
  label: report.manifest?.label ?? null,
  passed: report.problems.length === 0,
  problems: report.problems,
  profiles: Object.fromEntries(Object.entries(report.profiles).map(([quality, { inspection, cost }]) => [quality, {
    triangles: inspection.triangles,
    vertices: inspection.vertices,
    draws: inspection.draws,
    materials: inspection.materials.map((material) => material.name),
    images: inspection.images.map((image) => `${image.index}:${image.mimeType}:${image.width}x${image.height}:${image.roles.join("+")}`),
    patches: inspection.patches.areas.length,
    splitPatches: inspection.patches.components.filter((count) => count > 1).length,
    deliveredArea: Number(inspection.totalArea.toFixed(6)),
    transferBytes: cost.transferBytes,
    transferBudget: cost.budget.transferBytes,
    decodedBytes: cost.decodedBytes,
    decodedBudget: cost.budget.decodedBytes,
  }])),
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.passed) process.exitCode = 1;
