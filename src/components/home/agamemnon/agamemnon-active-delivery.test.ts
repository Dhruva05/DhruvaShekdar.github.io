import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agamemnonAsset } from "@/content/agamemnon";
import { checkAgamemnonDelivery } from "./agamemnon-delivery-check";

const root = process.cwd();
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("selected Agamemnon delivery", () => {
  it("validates both profiles and their assets from the active manifest on disk", () => {
    const manifest = JSON.parse(readFileSync(path.join(root, "public", agamemnonAsset.manifest), "utf8"));
    const report = checkAgamemnonDelivery(manifest, {
      read: (url) => { try { return new Uint8Array(readFileSync(path.join(root, "public", url))); } catch { return null; } },
      sha256,
    });
    expect(report.problems).toEqual([]);
    expect(Object.keys(report.profiles).sort()).toEqual(["compact", "detailed"]);
    // A real delivery also pins the canonical artwork and an authored source render.
    // This verifies file integrity, not whether that render meets fidelity targets.
    if (report.manifest?.reference) {
      const { poster, illustration, render } = report.manifest.reference;
      for (const file of [poster, illustration]) {
        expect(sha256(readFileSync(path.join(root, "public", file.url)))).toBe(file.sha256);
      }
      expect(sha256(readFileSync(path.join(root, render.path)))).toBe(render.sha256);
    }
  });
});
