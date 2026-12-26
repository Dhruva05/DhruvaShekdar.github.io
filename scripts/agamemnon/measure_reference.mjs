/** A0 image measurements. Reads canonical assets; writes only source/reference evidence.
 * Run from repository root: node scripts/agamemnon/measure_reference.mjs
 * Requires the repository's locked sharp dependency. No browser or Blender required.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const out = path.join(root, "audit-artifacts/agamemnon-realism/source/reference");
await mkdir(out, { recursive: true });
const inputs = [
  ["poster", "public/images/odyssey/agamemnon-bronze-poster-960.webp"],
  ["illustration", "public/images/odyssey/agamemnon-bronze.webp"],
  ["master", "audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png"],
];
const round = (value, digits = 6) => Number(value.toFixed(digits));
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const decoded = {};
const files = [];
for (const [role, relative] of inputs) {
  const bytes = await readFile(path.join(root, relative));
  const metadata = await sharp(bytes).metadata();
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  decoded[role] = { data, ...info };
  files.push({ role, path: relative, width: info.width, height: info.height, channels: info.channels,
    bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
    hasAlpha: metadata.hasAlpha, format: metadata.format });
}

// Human-established semantic landmarks on the 1024 x 1536 illustration.
// These are observations, not outputs of a 3D fit. Radius is picking uncertainty.
const picks = [
  ["crest-apex", 485, 4, 8, "Upper crest edge; bristles make the exact tip ambiguous"],
  ["crest-forward-tip", 575, 35, 8, "Image-right foremost plume tip"],
  ["crest-trailing-tip", 303, 394, 10, "Longest visible trailing plume fibres"],
  ["helmet-opening", 547, 300, 8, "Centre of narrow dark frontal face opening, between cheek guards"],
  ["eye-slit-left", 466, 228, 5, "Image-left endpoint of narrow eye aperture"],
  ["eye-slit-right", 542, 245, 5, "Image-right endpoint of visible eye aperture"],
  ["helmet-chin", 558, 373, 6, "Lowest frontal helmet edge"],
  ["clasp-image-left", 342, 439, 6, "Round cloak clasp over sword-side chest"],
  ["clasp-image-right", 592, 418, 6, "Round cloak clasp over shield-side chest"],
  ["chest-creature-left", 378, 542, 10, "Centre of image-left winged creature relief"],
  ["chest-creature-right", 523, 529, 10, "Centre of image-right winged creature relief"],
  ["chest-medallion", 438, 592, 5, "Small round ornament below paired creatures"],
  ["belt-lion", 431, 772, 7, "Lion face centre on belt ornament"],
  ["sword-hand", 121, 1013, 9, "Centre of visible gripping knuckles"],
  ["sword-pommel", 69, 982, 6, "Round pommel centre"],
  ["sword-guard", 153, 1078, 7, "Guard centre at blade root"],
  ["blade-midline", 284, 1280, 6, "Blade centreline halfway down the visible blade"],
  ["blade-tip", 415, 1486, 5, "Point of lowered blade"],
  ["shield-top", 815, 532, 6, "Highest visible shield rim"],
  ["shield-bottom", 896, 1220, 6, "Lowest visible shield rim"],
  ["shield-image-left", 704, 807, 6, "Leftmost visible shield rim"],
  ["shield-image-right", 1008, 949, 6, "Rightmost visible shield rim"],
  ["shield-lion-face", 881, 745, 9, "Lion eye/muzzle mass on shield relief"],
  ["shield-centre", 856, 876, 12, "Centre of visible shield face, approximate ellipse centre"],
];
const landmarks = picks.map(([id, x, y, uncertaintyPx, label], index) => ({
  id, index: index + 1, label, pixel: [x, y], uv: [round(x / 1024), round(y / 1536)],
  uncertaintyPx, uncertaintyUv: [round(uncertaintyPx / 1024), round(uncertaintyPx / 1536)],
  method: "Manual visual annotation of detailed illustration; same normalized coordinates transferred to poster",
}));

function toneStats(image, mask) {
  const bins = Array(256).fill(0);
  const palette = new Map();
  let count = 0;
  const sum = [0, 0, 0];
  let sumLuma = 0;
  let below20 = 0;
  let above80 = 0;
  let above128 = 0;
  for (let p = 0; p < image.width * image.height; p++) {
    if (mask && !mask[p]) continue;
    const i = p * image.channels;
    const rgb = [image.data[i], image.data[i + 1], image.data[i + 2]];
    const value = luma(...rgb);
    bins[Math.round(value)]++;
    count++;
    sumLuma += value;
    rgb.forEach((channel, c) => { sum[c] += channel; });
    below20 += value < 20;
    above80 += value > 80;
    above128 += value > 128;
    const key = rgb.join(",");
    palette.set(key, (palette.get(key) ?? 0) + 1);
  }
  const quantile = (q) => {
    let accumulated = 0;
    for (let v = 0; v < 256; v++) { accumulated += bins[v]; if (accumulated >= q * count) return v; }
    return 255;
  };
  return { pixels: count, meanRgb: sum.map((v) => round(v / count)), meanEncodedRec601Luma: round(sumLuma / count),
    lumaQuantiles: Object.fromEntries([0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99].map((q) => [q, quantile(q)])),
    fractions: { below20: round(below20 / count), above80: round(above80 / count), above128: round(above128 / count) },
    uniqueRgbCount: palette.size,
    mostCommonRgb: [...palette].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([rgb, n]) => ({ rgb: rgb.split(",").map(Number), fraction: round(n / count) })) };
}

const source = decoded.illustration;
const mask = Buffer.alloc(source.width * source.height);
let minX = source.width, minY = source.height, maxX = 0, maxY = 0, area = 0;
for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
  const p = y * source.width + x;
  const i = p * source.channels;
  if (Math.min(source.data[i], source.data[i + 1], source.data[i + 2]) < 240) {
    mask[p] = 255; area++;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
}
await sharp(mask, { raw: { width: source.width, height: source.height, channels: 1 } }).png().toFile(path.join(out, "illustration-silhouette.png"));
const scanlines = [];
for (let v = 0.025; v < 1; v += 0.025) {
  const y = Math.floor(v * source.height);
  let left = source.width, right = -1;
  for (let x = 0; x < source.width; x++) if (mask[y * source.width + x]) { left = Math.min(left, x); right = x; }
  scanlines.push({ v: round(v), y, outerLeftU: round(left / source.width), outerRightU: round(right / source.width) });
}
const poster = decoded.poster;
const posterMask = await sharp(mask, { raw: { width: source.width, height: source.height, channels: 1 } })
  .resize(poster.width, poster.height, { kernel: "nearest" }).greyscale().raw().toBuffer();
if (posterMask.length !== poster.width * poster.height) throw new Error("Expected one-channel poster mask");
// High-pass luma makes this correlation primarily sensitive to the screen rather than body mass.
const blur = await sharp(poster.data, { raw: { width: poster.width, height: poster.height, channels: 3 } }).blur(3).raw().toBuffer();
const high = new Float32Array(poster.width * poster.height);
for (let p = 0; p < high.length; p++) high[p] = luma(...poster.data.subarray(3 * p, 3 * p + 3)) - luma(...blur.subarray(3 * p, 3 * p + 3));
const correlations = [];
for (let shift = 6; shift <= 13; shift++) {
  let numerator = 0, denominatorA = 0, denominatorB = 0;
  for (let y = 10; y < poster.height - 10; y++) for (let x = 10; x < poster.width - shift - 10; x++) {
    const p = y * poster.width + x;
    if (!posterMask[p] || !posterMask[p + shift]) continue;
    const a = high[p], b = high[p + shift];
    numerator += a * b; denominatorA += a * a; denominatorB += b * b;
  }
  correlations.push({ shift, correlation: round(numerator / Math.sqrt(denominatorA * denominatorB)) });
}
const peakIndex = correlations.reduce((best, item, i) => item.correlation > correlations[best].correlation ? i : best, 0);
const peak = correlations[peakIndex];
const prev = correlations[peakIndex - 1]?.correlation ?? peak.correlation;
const next = correlations[peakIndex + 1]?.correlation ?? peak.correlation;
const pitch = peak.shift + 0.5 * (prev - next) / (prev - 2 * peak.correlation + next);

const features = [
  { id: "helmet-crest", boxUv: [0.27, 0, 0.31, 0.265], required: "Swept plume, engraved shell, deep cheek guards and narrow eye aperture" },
  { id: "clasps-chest", boxUv: [0.285, 0.26, 0.35, 0.15], required: "Unequal projected clasp heights, paired winged creatures and central round medallion" },
  { id: "belt", boxUv: [0.30, 0.46, 0.34, 0.095], required: "Raised lion face belt ornament and overlapping straps" },
  { id: "sword-hand", boxUv: [0.03, 0.60, 0.20, 0.145], required: "Curled gripping knuckles, separate pommel, ornate guard, wrist connection" },
  { id: "shield", boxUv: [0.68, 0.34, 0.315, 0.465], required: "Long oblique oval, patterned rim, raised lion, physical edge thickness" },
  { id: "blade", boxUv: [0.13, 0.70, 0.285, 0.28], required: "Broad lowered blade crossing diagonally toward image centre" },
];
for (const feature of features) {
  const [u, v, w, h] = feature.boxUv;
  const pairs = [];
  for (const role of ["illustration", "poster"]) {
    const image = decoded[role];
    pairs.push(await sharp(image.data, { raw: { width: image.width, height: image.height, channels: image.channels } })
      .extract({ left: Math.round(u * image.width), top: Math.round(v * image.height), width: Math.round(w * image.width), height: Math.round(h * image.height) })
      .resize({ width: 360, height: Math.round(360 * h * 1.5 / w), fit: "fill" }).png().toBuffer());
  }
  const meta = await sharp(pairs[0]).metadata();
  await sharp({ create: { width: 720, height: meta.height, channels: 3, background: "#111111" } })
    .composite([{ input: pairs[0], left: 0, top: 0 }, { input: pairs[1], left: 360, top: 0 }]).png().toFile(path.join(out, `${feature.id}-comparison.png`));
}
const svg = Buffer.from(`<svg width="1024" height="1536" xmlns="http://www.w3.org/2000/svg">${landmarks.map((p) => `<g><circle cx="${p.pixel[0]}" cy="${p.pixel[1]}" r="9" fill="none" stroke="#00e5ff" stroke-width="2"/><text x="${Math.min(986, p.pixel[0] + 11)}" y="${Math.max(22, p.pixel[1] - 11)}" font-family="sans-serif" font-size="22" font-weight="bold" stroke="#000" stroke-width="3" paint-order="stroke" fill="#00e5ff">${p.index}</text></g>`).join("")}</svg>`);
await sharp(path.join(root, inputs[1][1])).composite([{ input: svg }]).png().toFile(path.join(out, "landmarks-illustration.png"));
await sharp(path.join(root, inputs[0][1])).resize(1024, 1536).composite([{ input: svg }]).png().toFile(path.join(out, "landmarks-poster.png"));

const reference = {
  schema: "agamemnon-source-reference", version: 1, status: "A0 measured reference only; no reconstruction acceptance claimed",
  command: "node scripts/agamemnon/measure_reference.mjs", runtime: { node: process.version, sharp: sharp.versions.sharp },
  coordinateConvention: "Top-left origin, u=x/imageWidth and v=y/imageHeight; image-right is character-left/shield side",
  files, landmarks, features,
  silhouette: { method: "Illustration foreground where minimum RGB channel < 240. White-paper segmentation; no model inference. Includes anti-aliased edge pixels and possible compression noise. Compare masks after one-dot-scale blur, not raw poster dots.",
    mask: "illustration-silhouette.png", pixels: area, fraction: round(area / mask.length), boundsPxInclusive: [minX, minY, maxX, maxY],
    boundsUv: [round(minX / 1024), round(minY / 1536), round((maxX + 1) / 1024), round((maxY + 1) / 1536)], outerScanlines: scanlines },
  tone: { units: "0–255 encoded sRGB Rec601 luma, not scene-linear luminance; source uses white ground and poster dark ground",
    posterFullFrame: toneStats(poster), posterInsideIllustrationSilhouette: toneStats(poster, posterMask),
    illustrationInsideSilhouette: toneStats(source, mask) },
  halftone: { columns: 106, rowsAtAspect: 159, expectedPitchPosterPx: round(960 / 106), measuredPitchPosterPx: round(pitch),
    measurement: "Horizontal normalized autocorrelation of luma minus Gaussian sigma3 blur inside illustration silhouette; integer shifts6–13, parabolic peak interpolation", correlations,
    displayPitch: "If the entire canonical poster is displayed at W CSS px without cropping, pitch = W/106 CSS px (multiply by DPR for device px). Runtime pitch clamps must be recorded separately.",
    sourceParameters: { dotScale: 0.66, inkFloor: 0.08, gamma: 0.85, minimumCoverage: 0.42, shadow: [20, 18, 16], highlight: [245, 215, 157], background: [11, 10, 8], encodedLumaWeights: [0.299, 0.587, 0.114], quantization: "round(channel), right shift4, multiply17", frameGutter: 0.06, railClearanceCssPx: 72 },
    sourceFiles: ["src/content/agamemnon.ts", "src/components/home/halftone/portrait-field.ts", "src/components/home/halftone/halftone-field.ts", "src/components/home/agamemnon/agamemnon-halftone.ts", "scripts/mythic-motion-audit.mjs"],
    caveat: "The stored poster was additionally resized, quantized to32 colors without dither and WebP encoded. Its encoded palette and peak pitch are measurements; coefficients alone do not reproduce identical pixels." },
  camera: { status: "Unfitted; hypotheses for first fitting pass, not recovered camera intrinsics", aspect: 2 / 3,
    projection: "Start with orthographic/long-lens perspective; fit projected landmarks before fixing FOV and distance",
    view: "Three-quarter view sees sword-side flank on image-left; face and breast centreline project right of the sword-side contours; shield occupies image-right",
    crop: "Crest meets top border. Lower greaves and cloak meet bottom; feet absent. Match this framing while full mesh continues below crop.",
    fittingOrder: ["crest and helmet/chin", "two clasps and chest medallion", "sword hand and blade tip", "shield rim four extrema", "cloak outer silhouette"],
    warning: "An image cannot uniquely determine lens, camera azimuth, elevation, pose or depth. Do not claim a camera match from an unverified azimuth guess." },
  inferredGeometry: [
    { region: "back", evidence: "Only cloak shoulder drape and side folds visible", inference: "Complete a coherent rear cloak, back armor and attachment hardware; no recovered rear engraving is claimed" },
    { region: "shield-reverse", evidence: "Front relief/rim and partial arm contact visible", inference: "Author grip/forearm straps, dished reverse and thickness consistent with the visible shield" },
    { region: "feet", evidence: "Lower greaves exit the image at v=1", inference: "Complete lower legs/feet with grounded stance, then keep canonical opening crop above them" },
    { region: "occluded-hand-anatomy", evidence: "Sword knuckles visible, shield gripping hand hidden", inference: "Build wrapped fingers/thumb and shield attachment plausibly in 3D; inspect from rear" },
  ],
  proposedReviewTargets: { status: "Targets for later independent review, NOT achieved results", registration: "Same2:3 frame, fit camera once then compare unwarped renders; no nonuniform image warp",
    landmarks: { rmsNormalizedByImageDiagonalMax: 0.012, anyPointNormalizedByImageDiagonalMax: 0.025, rationale: "At960×1440, RMS target~20.8px/2.3dots, individual cap43.3px/4.8dots. These allow manual pick uncertainty but reject gross pose errors. Report every point; averages cannot conceal missing equipment." },
    silhouette: { iouMin: 0.90, boundaryP95NormalizedByImageDiagonalMax: 0.02, rationale: "Use source white-paper mask versus clay coverage in canonical crop, ignoring clipped image border; threshold is proposed to expose missing plume/cloak/shield masses. Human review required for narrow blade and crest." },
    dotPitch: { relativeErrorMax: 0.05, rationale: "Pitch is known from grid and measured peak; 5% catches visibly coarser treatment without demanding identical resampling phase." },
    tone: { meanLumaAbsoluteDifferenceMax: 5, brightFractionAbove80AbsoluteDifferenceMax: 0.015, rationale: "Measure inside the same reference silhouette after matched sizing; low mean luma and sparse highlights define the poster. A1.5percentage-point allowance around the observed4.21% highlight fraction permits lighting variation while detecting broad overexposure. Global mean alone is insufficient; require region crops and dark-helmet readability." },
    review: "Required crest, face opening, both clasps, paired creatures, belt lion, shield lion, grip and blade must remain individually recognizable. Review full orbit for depth/attachments; matching this single image is insufficient." },
};
await writeFile(path.join(out, "reference.json"), `${JSON.stringify(reference, null, 2)}\n`);
console.log(JSON.stringify({ output: path.relative(root, out), files, silhouette: reference.silhouette.fraction, pitch, tone: reference.tone.posterInsideIllustrationSilhouette }, null, 2));
