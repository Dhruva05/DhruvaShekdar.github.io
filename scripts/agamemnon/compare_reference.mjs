/** Compare an aligned sculpture render with A0. Never certifies visual fidelity.
 * node scripts/agamemnon/compare_reference.mjs --mask <white-foreground PNG>
 *   --landmarks <JSON: {landmarks:[{id,uv:[u,v]}]}> --out <evidence-directory>
 * Inputs must already use the reference camera/crop; no automatic image warping.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import path from "node:path";
import sharp from "sharp";

const REFERENCE = "audit-artifacts/agamemnon-realism/source/reference/reference.json";
const MASK = "audit-artifacts/agamemnon-realism/source/reference/illustration-silhouette.png";
const round = (n) => Number(n.toFixed(7));

// Exact squared Euclidean distance transform, separable lower envelopes.
function distanceLine(values) {
  const n = values.length;
  const sites = new Int32Array(n);
  const limits = new Float64Array(n + 1);
  const result = new Float64Array(n);
  let k = 0;
  sites[0] = 0;
  limits[0] = -Infinity;
  limits[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let intersection;
    do {
      const p = sites[k];
      intersection = ((values[q] + q * q) - (values[p] + p * p)) / (2 * (q - p));
      if (intersection > limits[k]) break;
      k--;
    } while (k >= 0);
    k++;
    sites[k] = q;
    limits[k] = intersection;
    limits[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (limits[k + 1] < q) k++;
    result[q] = (q - sites[k]) ** 2 + values[sites[k]];
  }
  return result;
}

function boundary(mask, width, height) {
  const result = new Uint8Array(mask.length);
  // Frame-edge pixels are omitted: the illustration deliberately crops the figure.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      result[i] = Number(Boolean(mask[i]) &&
        (!mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width]));
    }
  }
  return result;
}

function distances(boundaryMask, width, height) {
  const large = 4 * (width * width + height * height);
  const result = new Float64Array(boundaryMask.length);
  for (let y = 0; y < height; y++) {
    const row = Float64Array.from({ length: width }, (_, x) => boundaryMask[y * width + x] ? 0 : large);
    result.set(distanceLine(row), y * width);
  }
  for (let x = 0; x < width; x++) {
    const column = distanceLine(Float64Array.from({ length: height }, (_, y) => result[y * width + x]));
    for (let y = 0; y < height; y++) result[y * width + x] = column[y];
  }
  return result;
}

export function compareMasks(reference, candidate, width, height) {
  if (reference.length !== width * height || candidate.length !== reference.length) {
    throw new Error("Mask dimensions do not match");
  }
  let intersection = 0, union = 0, referenceArea = 0, candidateArea = 0;
  for (let i = 0; i < reference.length; i++) {
    const a = Boolean(reference[i]), b = Boolean(candidate[i]);
    intersection += a && b;
    union += a || b;
    referenceArea += a;
    candidateArea += b;
  }
  if (!referenceArea || !candidateArea) throw new Error("Both masks must contain foreground");
  const a = boundary(reference, width, height), b = boundary(candidate, width, height);
  const da = distances(a, width, height), db = distances(b, width, height);
  const errors = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i]) errors.push(Math.sqrt(db[i]));
    if (b[i]) errors.push(Math.sqrt(da[i]));
  }
  if (!errors.length) throw new Error("No internal silhouette boundary; check mask polarity");
  errors.sort((x, y) => x - y);
  const p95 = errors[Math.ceil(errors.length * 0.95) - 1];
  return {
    referenceArea, candidateArea, intersection, union,
    iou: round(intersection / union),
    symmetricBoundarySamples: errors.length,
    boundaryP95Pixels: round(p95),
    boundaryP95Diagonal: round(p95 / Math.hypot(width, height)),
    borderPolicy: "Omit outermost frame pixels from boundary sampling; retain all pixels for IoU",
  };
}

export function compareLandmarks(reference, candidate, width, height) {
  const byId = new Map();
  for (const point of candidate) {
    if (byId.has(point.id)) throw new Error(`Duplicate candidate landmark: ${point.id}`);
    if (!Array.isArray(point.uv) || point.uv.length !== 2 || !point.uv.every(Number.isFinite)) {
      throw new Error(`Invalid projected coordinates: ${point.id}`);
    }
    byId.set(point.id, point);
  }
  const missing = reference.filter((p) => !byId.has(p.id)).map((p) => p.id);
  const diagonal = Math.hypot(width, height);
  const points = reference.filter((p) => byId.has(p.id)).map((p) => {
    const actual = byId.get(p.id).uv;
    const dx = (actual[0] - p.uv[0]) * width, dy = (actual[1] - p.uv[1]) * height;
    return { id: p.id, expected: p.uv, projected: actual,
      errorPixels: round(Math.hypot(dx, dy)), errorDiagonal: round(Math.hypot(dx, dy) / diagonal) };
  });
  return {
    matched: points.length, expected: reference.length, missing,
    rmsDiagonal: points.length ? round(Math.sqrt(points.reduce((s, p) => s + p.errorDiagonal ** 2, 0) / points.length)) : null,
    maximumDiagonal: points.length ? Math.max(...points.map((p) => p.errorDiagonal)) : null,
    points,
  };
}

async function readMask(file, width, height) {
  const bytes = await readFile(file);
  const meta = await sharp(bytes).metadata();
  if (Math.abs(meta.width / meta.height - width / height) > 0.0001) {
    throw new Error(`${file}: expected a 2:3 reference frame, without cropping or stretching`);
  }
  const pixels = await sharp(bytes).removeAlpha().greyscale().resize(width, height, { kernel: "nearest" }).raw().toBuffer();
  return { mask: Uint8Array.from(pixels, (v) => Number(v >= 128)), sha256: createHash("sha256").update(bytes).digest("hex"), originalSize: [meta.width, meta.height] };
}

async function main() {
  const { values } = parseArgs({ options: {
    mask: { type: "string" }, landmarks: { type: "string" }, out: { type: "string" },
  } });
  if (!values.mask || !values.out) throw new Error("Required: --mask white-foreground.png --out evidence-directory [--landmarks projected.json]");
  const out = path.resolve(values.out);
  if (out === path.resolve("public") || out.startsWith(`${path.resolve("public")}${path.sep}`)) {
    throw new Error("Comparison evidence belongs outside public/");
  }
  const reference = JSON.parse(await readFile(REFERENCE, "utf8"));
  const width = 1024, height = 1536;
  const [a, b] = await Promise.all([readMask(MASK, width, height), readMask(values.mask, width, height)]);
  const silhouette = compareMasks(a.mask, b.mask, width, height);
  const candidate = values.landmarks ? JSON.parse(await readFile(values.landmarks, "utf8")) : { landmarks: [] };
  const landmarks = compareLandmarks(reference.landmarks, candidate.landmarks, width, height);
  const checks = {
    silhouetteIoU: silhouette.iou >= 0.9,
    silhouetteBoundaryP95: silhouette.boundaryP95Diagonal <= 0.02,
    allLandmarksPresent: landmarks.missing.length === 0,
    landmarkRms: landmarks.rmsDiagonal !== null && landmarks.rmsDiagonal <= 0.012,
    landmarkMaximum: landmarks.maximumDiagonal !== null && landmarks.maximumDiagonal <= 0.025,
  };
  const overlay = Buffer.alloc(width * height * 3);
  for (let i = 0; i < a.mask.length; i++) {
    const color = a.mask[i] && b.mask[i] ? [165, 174, 175] : a.mask[i] ? [20, 200, 240] : b.mask[i] ? [245, 90, 85] : [15, 15, 17];
    overlay.set(color, i * 3);
  }
  const report = {
    schema: "agamemnon-reference-comparison", version: 1,
    note: "Geometric measurements only. Ornament, anatomy, material, tone, rear construction and visual realism require rendered inspection.",
    image: { width, height, coordinates: "Normalized top-left; no fitted image transform" },
    inputs: { reference: { path: MASK, sha256: a.sha256 }, candidate: { path: values.mask, sha256: b.sha256, originalSize: b.originalSize }, landmarks: values.landmarks ?? null },
    silhouette, landmarks, checks, measuredTargetsPass: Object.values(checks).every(Boolean),
    overlayLegend: { cyan: "Reference only", red: "Candidate only", grey: "Overlap" },
  };
  await mkdir(out, { recursive: true });
  await sharp(overlay, { raw: { width, height, channels: 3 } }).png().toFile(path.join(out, "silhouette-overlay.png"));
  await writeFile(path.join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ out, silhouette, landmarks: { matched: landmarks.matched, rmsDiagonal: landmarks.rmsDiagonal, maximumDiagonal: landmarks.maximumDiagonal }, checks }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
