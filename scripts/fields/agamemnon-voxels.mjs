#!/usr/bin/env node
/** Deterministic delivery fields; no sculpture sampling runs in the browser. */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { runnerImport } from "vite";

const root = process.cwd();
const config = { configFile: false, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const { module: voxel } = await runnerImport(path.join(root, "src/components/home/agamemnon/voxel/agamemnon-voxel-model.ts"), config);
const { module: codec } = await runnerImport(path.join(root, "src/components/home/agamemnon/voxel/agamemnon-voxel-buffer.ts"), config);
const deliveries = [];
await mkdir(path.join(root, "public/fields"), { recursive: true });
for (const profile of ["compact", "detailed"]) {
  const field = voxel.buildAgamemnonVoxels({ profile });
  const buffer = codec.encodeAgamemnonVoxelBuffer(field);
  const decoded = codec.decodeAgamemnonVoxelBuffer(buffer);
  const seen = new Set();
  for (let step = 0; step < 48; step += 1) {
    const angle = step * Math.PI / 24;
    voxel.revealAgamemnonVoxels(decoded.voxels, seen, [Math.sin(angle), 0, Math.cos(angle)]);
  }
  if (seen.size !== decoded.voxels.length) throw new Error("Quantized discovery lost a surface");
  const file = `agamemnon-${profile}.bin`;
  await writeFile(path.join(root, "public/fields", file), new Uint8Array(buffer));
  deliveries.push({ file, profile, cells: field.voxels.length, fineCells: field.voxels.filter((cell) => cell.level === 1).length,
    totalArea: field.totalArea, bytes: buffer.byteLength, sha256: createHash("sha256").update(new Uint8Array(buffer)).digest("hex") });
}
if (deliveries.reduce((sum, field) => sum + field.bytes, 0) > 1536 * 1024) throw new RangeError("Combined sculpture fields exceed their byte budget");
const report = { format: "AVX2", byteCapPerProfile: codec.AGAMEMNON_BUFFER_BYTE_LIMIT, byteCapCombined: 1536 * 1024, deliveries };
const reportDir = path.join(root, "audit-artifacts/odyssey/agamemnon-enhanced-pixels");
await mkdir(reportDir, { recursive: true });
await writeFile(path.join(reportDir, "buffers.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
