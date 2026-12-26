/** Delivery encodings only; source bake PNGs remain available for inspection. */
import path from "node:path";
import sharp from "sharp";

const directory = process.argv[2];
if (!directory) throw new Error("Usage: node scripts/agamemnon/export_textures.mjs <atlas-directory>");
const results = {};
for (const [role, stem] of [["baseColor", "base-color"], ["normal", "normal"], ["orm", "orm"]]) {
  const destination = path.resolve(directory, `${stem}.webp`);
  const input = sharp(path.join(directory, `${stem}.png`)).removeAlpha();
  if (role === "baseColor") await input.webp({ quality: 92, effort: 6 }).toFile(destination);
  else await input.webp({ lossless: true, effort: 6 }).toFile(destination);
  if (role !== "baseColor") {
    const original = await sharp(path.join(directory, `${stem}.png`)).removeAlpha().raw().toBuffer();
    const decoded = await sharp(destination).removeAlpha().raw().toBuffer();
    if (!original.equals(decoded)) throw new Error(`${role}: lossless delivery changed decoded data values`);
  }
  results[role] = destination;
}
console.log(JSON.stringify(results));
