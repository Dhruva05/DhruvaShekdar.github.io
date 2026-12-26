/**
 * Validates a manifest together with the files it lists. File access is
 * injected, so the Vitest delivery test and `scripts/agamemnon-asset-check.mjs`
 * apply the same rules without this module importing Node APIs.
 */

import { compareGlbWithManifest, imageDimensions, inspectAgamemnonGlb, type AgamemnonGlbInspection } from "./agamemnon-glb";
import {
  AGAMEMNON_QUALITIES,
  AgamemnonManifestError,
  agamemnonProfileCost,
  parseAgamemnonManifest,
  type AgamemnonFile,
  type AgamemnonManifest,
  type AgamemnonProfileCost,
  type AgamemnonQuality,
} from "./agamemnon-manifest";

export type AgamemnonDeliveryFiles = {
  /** Bytes for a bare public path such as `/agamemnon/x.glb`, or null if absent. */
  read(url: string): Uint8Array | null;
  sha256(bytes: Uint8Array): string;
};

export type AgamemnonDeliveryReport = {
  readonly manifest: AgamemnonManifest | null;
  readonly problems: readonly string[];
  readonly profiles: Partial<Record<AgamemnonQuality, { inspection: AgamemnonGlbInspection; cost: AgamemnonProfileCost }>>;
};

/** Width and height from a Radiance RGBE header (`-Y height +X width`). */
export function rgbeDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.byteLength, 4096)));
  if (!/^#\?(?:RADIANCE|RGBE)\n/.test(head) || !/^FORMAT=32-bit_rle_rgbe$/m.test(head)) return null;
  const match = head.match(/\n\n-Y (\d+) \+X (\d+)\n/);
  return match ? { width: Number(match[2]), height: Number(match[1]) } : null;
}

export function checkAgamemnonDelivery(manifestJson: unknown, files: AgamemnonDeliveryFiles): AgamemnonDeliveryReport {
  const problems: string[] = [];
  let manifest: AgamemnonManifest;
  try {
    manifest = parseAgamemnonManifest(manifestJson);
  } catch (error) {
    if (error instanceof AgamemnonManifestError) return { manifest: null, problems: [...error.problems], profiles: {} };
    throw error;
  }
  const verify = (file: AgamemnonFile, label: string): Uint8Array | null => {
    const bytes = files.read(file.url);
    if (!bytes) { problems.push(`${label} ${file.url} is missing`); return null; }
    if (bytes.byteLength !== file.bytes) problems.push(`${label} ${file.url} is ${bytes.byteLength} bytes; the manifest says ${file.bytes}`);
    if (files.sha256(bytes) !== file.sha256) problems.push(`${label} ${file.url} does not match its sha256`);
    return bytes;
  };
  const profiles: AgamemnonDeliveryReport["profiles"] = {};
  for (const quality of AGAMEMNON_QUALITIES) {
    const bytes = verify(manifest.profiles[quality].glb, `profiles.${quality}.glb`);
    if (!bytes) continue;
    const inspection = inspectAgamemnonGlb(bytes, { patchCount: manifest.reveal.patches.areas.length });
    problems.push(...compareGlbWithManifest(inspection, manifest, quality));
    profiles[quality] = { inspection, cost: agamemnonProfileCost(manifest, quality) };
  }
  for (const [key, environment] of Object.entries(manifest.environments)) {
    const bytes = verify(environment, `environments.${key}`);
    if (!bytes) continue;
    const size = rgbeDimensions(bytes);
    if (!size) problems.push(`environments.${key} is not a Radiance RGBE file`);
    else if (size.width !== environment.width || size.height !== environment.height) problems.push(`environments.${key} is ${size.width}×${size.height}; the manifest says ${environment.width}×${environment.height}`);
  }
  manifest.posters.forEach((poster, index) => {
    const bytes = verify(poster, `posters[${index}]`);
    if (!bytes) return;
    const size = imageDimensions(bytes);
    if (size?.mimeType !== "image/webp") problems.push(`posters[${index}] is not a WebP image`);
    else if (size.width !== poster.width || size.height !== poster.height) problems.push(`posters[${index}] is ${size.width}×${size.height}; the manifest says ${poster.width}×${poster.height}`);
  });
  return { manifest, problems, profiles };
}
