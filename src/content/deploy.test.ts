import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("GitHub Pages deployment workflow", () => {
  it("sets up Pages without rewriting the Next.js configuration", () => {
    const workflow = readFileSync(
      path.join(process.cwd(), ".github/workflows/deploy.yml"),
      "utf8",
    );

    expect(workflow).toContain("uses: actions/configure-pages@v5");
    expect(workflow).not.toContain("static_site_generator: next");
  });

  it("keeps ESLint isolated from enclosing worktree configurations", () => {
    const eslintConfig = readFileSync(
      path.join(process.cwd(), "eslint.config.mjs"),
      "utf8",
    );

    expect(eslintConfig).toContain("export default defineConfig");
    expect(eslintConfig).toContain('globalIgnores([".next/**"');
  });

  it("hides the Next.js development indicator", () => {
    const nextConfig = readFileSync(
      path.join(process.cwd(), "next.config.mjs"),
      "utf8",
    );

    expect(nextConfig).toContain("devIndicators: false");
  });

  it("ships compact, original mythic layers without runtime pixel analysis", () => {
    const generatedLayers = [
      "sisyphus-atlas.webp",
      "icarus-body.webp",
      "icarus-wings-atlas.webp",
    ];
    let totalBytes = 0;

    for (const image of generatedLayers) {
      const imagePath = path.join(
        process.cwd(),
        "public",
        "images",
        "mythic",
        image,
      );
      expect(existsSync(imagePath)).toBe(true);
      const bytes = statSync(imagePath).size;
      totalBytes += bytes;
      expect(bytes).toBeLessThan(300 * 1024);
    }
    expect(totalBytes).toBeLessThan(750 * 1024);

    for (const image of [
      "mythic-sisyphus-reference.png",
      "mythic-icarus-reference.png",
    ]) {
      expect(
        existsSync(path.join(process.cwd(), "public", "images", image)),
      ).toBe(false);
    }

    const bitmapRuntimeSource = readFileSync(
      path.join(
        process.cwd(),
        "src/components/home/mythic-animation/reference-bitmap-field.ts",
      ),
      "utf8",
    );
    expect(bitmapRuntimeSource).toContain("assetPath(");
    expect(bitmapRuntimeSource).not.toContain("getImageData");
    expect(bitmapRuntimeSource).not.toContain("createPrintCells");
  });
});
