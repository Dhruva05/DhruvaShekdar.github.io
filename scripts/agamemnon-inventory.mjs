#!/usr/bin/env node
/**
 * Node inventory of the original Agamemnon sculpture and its pixel field.
 *
 * Loads the TypeScript modules through Vite's module runner, so no build step
 * or test harness is involved. Records source triangles and meshes by part,
 * cells by material, part and detail level, voxel-output hashes, completed-
 * sculpture exposure, reveal coverage, Node preparation timing, and the world-
 * space detail regions that agamemnon-3d-audit.mjs --pass detail crops.
 *
 * node scripts/agamemnon-inventory.mjs \
 *   --out audit-artifacts/odyssey/agamemnon-detail-baseline/inventory.json
 *
 * Timing here is single-threaded Node on this machine. It separates source
 * construction from sampling; it does not measure browser startup or drawing.
 */

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { runnerImport } from "vite";
import { parseArgs, requireNewReport } from "./scene-strip.mjs";

const args = parseArgs(process.argv, {
  out: "audit-artifacts/odyssey/agamemnon-inventory/inventory.json",
  runs: 7,
  label: "unlabelled",
});
await requireNewReport(args.out);

const root = process.cwd();
const config = { configFile: false, logLevel: "error", resolve: { alias: { "@": path.join(root, "src") } } };
const load = async (file) => (await runnerImport(path.join(root, file), config)).module;
const modelModule = await load("src/components/home/agamemnon/voxel/agamemnon-3d-model.ts");
const voxelModule = await load("src/components/home/agamemnon/voxel/agamemnon-voxel-model.ts");
const THREE = await import("three");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};
const round = (value, digits = 3) => Number(value.toFixed(digits));
const boxJson = (box) => ({ min: box.min.toArray().map((v) => round(v, 4)), max: box.max.toArray().map((v) => round(v, 4)) });

function disposeModel(model) {
  const materials = new Set();
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry.dispose();
    (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => materials.add(material));
  });
  materials.forEach((material) => material.dispose());
}

function triangleCount(geometry) {
  return (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
}

/** Source triangles and meshes by top-level part, sub-part and material. */
function modelInventory() {
  const model = modelModule.createAgamemnonModel();
  model.updateMatrixWorld(true);
  const parts = new Map();
  const materials = new Map();
  let triangles = 0;
  let meshes = 0;
  model.traverse((object) => {
    if (!object.isMesh) return;
    let top = object;
    while (top.parent && top.parent !== model) top = top.parent;
    const count = triangleCount(object.geometry);
    triangles += count;
    meshes += 1;
    const partName = object.userData.part ?? top.name;
    const part = parts.get(partName) ?? { group: top.name, meshes: 0, triangles: 0, bounds: new THREE.Box3(), meshNames: new Map(), detail: new Map() };
    part.meshes += 1;
    part.triangles += count;
    part.bounds.expandByObject(object);
    part.meshNames.set(object.name, (part.meshNames.get(object.name) ?? 0) + 1);
    const detail = object.userData.detail ?? "unspecified";
    part.detail.set(detail, (part.detail.get(detail) ?? 0) + count);
    parts.set(partName, part);
    const material = object.material.name;
    const entry = materials.get(material) ?? { meshes: 0, triangles: 0 };
    entry.meshes += 1;
    entry.triangles += count;
    materials.set(material, entry);
  });
  const regions = detailRegions(model);
  const result = {
    recipe: model.userData.recipe,
    triangles,
    meshes,
    userData: { triangleCount: model.userData.triangleCount, meshCount: model.userData.meshCount },
    bounds: boxJson(new THREE.Box3().setFromObject(model)),
    parts: Object.fromEntries([...parts].map(([name, part]) => [name, {
      group: part.group,
      meshes: part.meshes,
      triangles: part.triangles,
      bounds: boxJson(part.bounds),
      detailTriangles: Object.fromEntries(part.detail),
      meshNames: Object.fromEntries(part.meshNames),
    }])),
    materials: Object.fromEntries(materials),
    regions,
  };
  disposeModel(model);
  return result;
}

/** Explicit metadata when present; otherwise the original group and mesh names. */
function detailRegions(model) {
  if (Array.isArray(model.userData.detailRegions)) {
    return Object.fromEntries(model.userData.detailRegions.map((region) => [region.id, { label: region.label, min: region.min, max: region.max }]));
  }
  const union = (predicate) => {
    const box = new THREE.Box3();
    model.traverse((object) => { if (object.isMesh && predicate(object)) box.expandByObject(object); });
    return box.isEmpty() ? null : boxJson(box);
  };
  const within = (object, name) => {
    for (let parent = object.parent; parent; parent = parent.parent) if (parent.name === name) return true;
    return false;
  };
  return {
    helmet: { label: "Helmet", ...union((object) => within(object, "Crested closed helmet")) },
    swordHand: { label: "Sword hand", ...union((object) => within(object, "Sword arm") && /gauntlet|hand|finger|thumb/i.test(object.name)) },
    shield: { label: "Shield", ...union((object) => within(object, "Round domed command shield")) },
  };
}

const levelOf = (voxel) => voxel.level ?? 0;
const sizeOf = (voxel, pitch) => voxel.size ?? pitch;

/** Integer coordinates on a grid at half the coarse pitch. */
function fineCells(voxel) {
  if (levelOf(voxel) > 0) return [voxel.cell];
  const [x, y, z] = voxel.cell;
  const cells = [];
  for (let dx = 0; dx < 2; dx += 1) for (let dy = 0; dy < 2; dy += 1) for (let dz = 0; dz < 2; dz += 1) cells.push([x * 2 + dx, y * 2 + dy, z * 2 + dz]);
  return cells;
}

function fibonacciDirections(count) {
  const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let index = 0; index < count; index += 1) {
    const y = 1 - (index + 0.5) / count * 2;
    const radius = Math.sqrt(1 - y * y);
    directions.push([Math.cos(golden * index) * radius, y, Math.sin(golden * index) * radius]);
  }
  return directions;
}

/**
 * A completed-sculpture cell is exposed when at least one of 70 directions
 * leaves the occupied grid without meeting another cube. Gaps between the
 * 0.92-scale cubes are ignored. During construction, unbuilt occluders can
 * still expose a cell that is hidden here, so this does not license removal.
 */
function exposure(voxels, pitch) {
  const fine = pitch / 2;
  const owners = voxels.map((voxel) => fineCells(voxel));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  owners.flat().forEach((cell) => cell.forEach((value, axis) => { min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value); }));
  const origin = min.map((value) => value - 1);
  const size = max.map((value, axis) => value - origin[axis] + 2);
  const grid = new Int32Array(size[0] * size[1] * size[2]);
  const at = (x, y, z) => (x * size[1] + y) * size[2] + z;
  owners.forEach((cells, index) => cells.forEach(([x, y, z]) => { grid[at(x - origin[0], y - origin[1], z - origin[2])] = index + 1; }));
  const directions = fibonacciDirections(64);
  const exposed = new Uint8Array(voxels.length);
  voxels.forEach((voxel, index) => {
    const start = voxel.center.map((value, axis) => value / fine - origin[axis]);
    for (const direction of directions) {
      const cell = start.map(Math.floor);
      const step = direction.map(Math.sign);
      const delta = direction.map((value) => value === 0 ? Infinity : Math.abs(1 / value));
      const next = direction.map((value, axis) => value > 0 ? (cell[axis] + 1 - start[axis]) / value : value < 0 ? (start[axis] - cell[axis]) / -value : Infinity);
      let blocked = false;
      for (;;) {
        const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : (next[1] < next[2] ? 1 : 2);
        cell[axis] += step[axis];
        next[axis] += delta[axis];
        if (cell[axis] < 0 || cell[axis] >= size[axis]) break;
        const owner = grid[at(cell[0], cell[1], cell[2])];
        if (owner && owner !== index + 1) { blocked = true; break; }
      }
      if (!blocked) { exposed[index] = 1; break; }
    }
  });
  return { exposed, directions: directions.length };
}

function voxelInventory(field, label) {
  const pitch = field.pitch;
  const tally = (key) => {
    const result = {};
    field.voxels.forEach((voxel) => {
      const name = key(voxel);
      const entry = result[name] ?? { cells: 0, area: 0 };
      entry.cells += 1;
      entry.area += (sizeOf(voxel, pitch) / pitch) ** 2;
      result[name] = entry;
    });
    Object.values(result).forEach((entry) => { entry.area = round(entry.area, 2); });
    return result;
  };
  const totalArea = field.voxels.reduce((sum, voxel) => sum + (sizeOf(voxel, pitch) / pitch) ** 2, 0);
  const { exposed, directions } = exposure(field.voxels, pitch);
  const hidden = field.voxels.filter((_, index) => !exposed[index]);
  const hiddenBy = (key) => {
    const result = {};
    hidden.forEach((voxel) => { result[key(voxel)] = (result[key(voxel)] ?? 0) + 1; });
    return result;
  };
  const partMaterial = {};
  field.voxels.forEach((voxel) => {
    const part = voxel.part ?? "unattributed";
    partMaterial[part] ??= {};
    partMaterial[part][voxel.material] = (partMaterial[part][voxel.material] ?? 0) + 1;
  });
  const reveal = (directionsToVisit) => {
    const seen = new Set();
    return directionsToVisit.map(([name, direction]) => {
      voxelModule.revealAgamemnonVoxels(field.voxels, seen, direction);
      const area = [...seen].reduce((sum, index) => sum + (sizeOf(field.voxels[index], pitch) / pitch) ** 2, 0);
      return { name, cells: seen.size, cellCoverage: round(seen.size / field.voxels.length, 4), areaCoverage: round(area / totalArea, 4) };
    });
  };
  const camera = (azimuth, polar = 1.36) => [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  const orbit = Array.from({ length: 32 }, (_, step) => [`orbit ${step + 1}/32`, camera(step / 32 * Math.PI * 2, Math.PI / 2)]);
  const geometryHash = sha256(field.voxels.map((voxel) => `${voxel.cell.join(",")}|${levelOf(voxel)}|${voxel.material}`).join("\n"));
  const outputHash = sha256(JSON.stringify(field.voxels.map((voxel) => [voxel.cell, voxel.center, voxel.material, voxel.normals])));
  return {
    label,
    pitch,
    finePitch: field.finePitch ?? null,
    profile: field.profile ?? null,
    cells: field.voxels.length,
    area: round(totalArea, 2),
    limit: field.limit ?? voxelModule.AGAMEMNON_VOXEL_LIMIT,
    bounds: boxJson(field.bounds),
    geometryHash,
    outputHash,
    byMaterial: tally((voxel) => voxel.material),
    byLevel: tally((voxel) => `level ${levelOf(voxel)} (${round(sizeOf(voxel, pitch), 3)})`),
    byPart: tally((voxel) => voxel.part ?? "unattributed"),
    partMaterialCells: partMaterial,
    goldAreaShare: round((tally((voxel) => voxel.material).gold?.area ?? 0) / totalArea, 4),
    completedExposure: {
      method: `Voxel DDA from each cell center along ${directions} directions on a ${round(pitch / 2, 3)}-unit grid; cube gaps ignored`,
      hiddenCells: hidden.length,
      hiddenShare: round(hidden.length / field.voxels.length, 4),
      hiddenByMaterial: hiddenBy((voxel) => voxel.material),
      hiddenByPart: hiddenBy((voxel) => voxel.part ?? "unattributed"),
      caveat: "Hidden in the completed sculpture only. Before occluding cells are revealed, these cells can be visible while building.",
    },
    reveal: {
      viewerSequence: reveal([["helper front seed", [0, 0, 1]], ["default camera", camera(0.18)], ["profile +X", camera(Math.PI / 2 + 0.18)], ["rear", camera(Math.PI + 0.18)]]),
      completeHorizontalOrbit: reveal(orbit).at(-1),
    },
  };
}

function timeRuns(name, operation) {
  operation();
  const durations = [];
  for (let run = 0; run < args.runs; run += 1) {
    const started = performance.now();
    operation();
    durations.push(round(performance.now() - started, 2));
  }
  return { name, runs: durations, medianMs: round(median(durations), 2), minMs: Math.min(...durations), maxMs: Math.max(...durations) };
}

const profiles = voxelModule.AGAMEMNON_QUALITY_PROFILES ? Object.keys(voxelModule.AGAMEMNON_QUALITY_PROFILES) : [null];
const build = (profile) => (profile ? voxelModule.buildAgamemnonVoxels({ profile }) : voxelModule.buildAgamemnonVoxels());
const report = {
  kind: "Agamemnon source and voxel inventory",
  label: args.label,
  createdAt: new Date().toISOString(),
  environment: { node: process.version, platform: `${os.platform()} ${os.release()}`, cpu: os.cpus()[0]?.model, cores: os.cpus().length },
  sources: {},
  model: modelInventory(),
  fields: profiles.map((profile) => voxelInventory(build(profile), profile ?? "default")),
  timing: [
    timeRuns("createAgamemnonModel + dispose", () => disposeModel(modelModule.createAgamemnonModel())),
    ...profiles.map((profile) => timeRuns(`buildAgamemnonVoxels(${profile ?? "default"})`, () => build(profile))),
  ],
};
for (const file of ["src/components/home/agamemnon/voxel/agamemnon-3d-model.ts", "src/components/home/agamemnon/voxel/agamemnon-voxel-model.ts", "src/components/home/agamemnon/agamemnon-3d-viewer.tsx"]) {
  const { readFile } = await import("node:fs/promises");
  report.sources[file] = sha256(await readFile(path.join(root, file)));
}
await mkdir(path.dirname(args.out), { recursive: true });
await writeFile(args.out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  out: args.out,
  triangles: report.model.triangles,
  meshes: report.model.meshes,
  fields: report.fields.map((field) => ({ label: field.label, cells: field.cells, area: field.area, hidden: field.completedExposure.hiddenCells, gold: field.byMaterial.gold, goldAreaShare: field.goldAreaShare, outputHash: field.outputHash.slice(0, 16) })),
  timing: report.timing.map((entry) => `${entry.name}: ${entry.medianMs} ms median`),
}, null, 2));
