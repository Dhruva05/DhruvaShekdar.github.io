import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { agamemnonPosters, agamemnonRoute, agamemnonScene } from "./agamemnon";

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const sha256 = (file: string) => createHash("sha256").update(readFileSync(path.join(root, file))).digest("hex");

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(relative);
    return /\.(?:tsx?|css|mjs)$/.test(entry.name) ? [relative] : [];
  });
}

describe("single Agamemnon shell route", () => {
  it("serves one noindexed development route that is absent from the sitemap", () => {
    expect(agamemnonRoute.path).toBe("/agamemnon/");
    expect(agamemnonRoute.metadata.robots).toEqual({ index: false, follow: false });
    const page = read("src/app/agamemnon/page.tsx");
    expect(page).toContain("export const metadata: Metadata = agamemnonRoute.metadata;");
    expect(page).toContain("<AgamemnonHome />");
    const urls = sitemap().map((entry) => new URL(entry.url).pathname);
    expect(urls.some((url) => /\/(?:agamemnon|field)\b/.test(url))).toBe(false);
    expect(urls).toHaveLength(3);
  });

  it("retires the FIELD preview routes instead of redirecting them", () => {
    expect(existsSync(path.join(root, "src/app/field"))).toBe(false);
    // A static export cannot redirect on the server, and a client redirect
    // would keep the old URLs alive; they are expected 404s.
    expect(read("next.config.mjs")).not.toMatch(/redirects|rewrites/);
  });

  it("keeps FIELD, its palette switch and the keyboard specimen out of application code", () => {
    const offenders = sourceFiles("src").filter((file) => file !== path.join("src", "content", "agamemnon-route.test.ts"))
      .flatMap((file) => {
        const text = read(file);
        return ["home/field/", "field-preview", "keyboard-preview", "field-home", "data-field-", "--field-", "palette="]
          .filter((needle) => text.includes(needle)).map((needle) => `${file}: ${needle}`);
      });
    expect(offenders).toEqual([]);
  });

  it("deletes only the keyboard deliveries and FIELD-only tooling", () => {
    expect(readdirSync(path.join(root, "public/fields")).filter((file) => file !== ".DS_Store").sort())
      .toEqual(["agamemnon-compact.bin", "agamemnon-detailed.bin"]);
    for (const retired of ["scripts/fields/keyboard-preview.mjs", "scripts/field-spike-audit.mjs", "scripts/field-preview-audit.mjs", "src/content/field-preview.ts"]) {
      expect(existsSync(path.join(root, retired)), retired).toBe(false);
    }
  });

  it("builds the shell from the shared portfolio content rather than restating it", () => {
    const shell = read("src/components/home/agamemnon/agamemnon-home.tsx");
    expect(shell).toContain('from "@/content/home"');
    expect(shell).toContain("homeIntro.paragraphs.map");
    expect(shell).toContain("homeIntro.links.map");
    expect(shell).not.toMatch(/useSearchParams|history\.pushState|popstate/);
  });
});

describe("canonical Agamemnon artwork", () => {
  // plan.md pins these as the selected appearance and design references. The
  // poster is also the live fallback, so regenerating it is a visible change.
  const canonical = {
    "public/images/odyssey/agamemnon-bronze-poster-960.webp": "0a0c46d228819c795c1ab99d85992931793b1ca17313457564f46799ca543ea3",
    "public/images/odyssey/agamemnon-bronze.webp": "20ed4bf3238d277d50c8bc658834a4f7b7391a8f9a2a0cf2e221798a2bb0b01f",
    "audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png": "2b6d299ed18d1533bb6f822a382399a97dcf602a27de7cf008db776b5dd2a601",
    // Same artwork at the smaller fallback width, pinned for the same reason.
    "public/images/odyssey/agamemnon-bronze-poster-640.webp": "d63e766e14a02b88ed76cffd2885e5365e1836fcb234a50cdf96ccaad8175d47",
    "public/images/odyssey/agamemnon-bronze-640.webp": "3d7d941977a42f3d3565f467e9c9217baee02fd9656d932c6cb6b3e5ceedfcbd",
  } as const;

  it("preserves the pinned poster, illustration and master byte for byte", () => {
    for (const [file, expected] of Object.entries(canonical)) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
      expect(sha256(file), file).toBe(expected);
    }
  });

  it("uses the canonical poster editions as the shell fallback", () => {
    expect(agamemnonPosters).toEqual(["/images/odyssey/agamemnon-bronze-poster-640.webp", "/images/odyssey/agamemnon-bronze-poster-960.webp"]);
    expect(agamemnonScene.editions.map((edition) => edition.src)).toContain("/images/odyssey/agamemnon-bronze.webp");
    for (const poster of agamemnonPosters) expect(statSync(path.join(root, "public", poster)).size).toBeLessThanOrEqual(150 * 1024);
  });
});
