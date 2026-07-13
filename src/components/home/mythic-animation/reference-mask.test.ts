import { describe, expect, it } from "vitest";

import { classifyReferenceCell } from "./reference-particle-field";

describe("reference subject removal masks", () => {
  it("removes the complete Sisyphus boulder from the stationary plate", () => {
    const brightCenter = classifyReferenceCell(
      "sisyphus",
      { u: 0.644, v: 0.303 },
      255,
      0,
    );
    const quietEdge = classifyReferenceCell(
      "sisyphus",
      { u: 0.42, v: 0.303 },
      220,
      0,
    );

    expect(brightCenter).toEqual({
      role: "sisyphus-rock",
      drawInLayer: false,
    });
    expect(quietEdge?.role).toBe("sisyphus-rock");
    expect(
      classifyReferenceCell(
        "sisyphus",
        { u: 0.644, v: 0.303 },
        70,
        28,
        24,
        18,
      )?.drawInLayer,
    ).toBe(true);
  });

  it("separates subject removal from moving ink detail", () => {
    const figureBackground = classifyReferenceCell(
      "sisyphus",
      { u: 0.51, v: 0.62 },
      230,
      0,
    );
    const figureInk = classifyReferenceCell(
      "sisyphus",
      { u: 0.51, v: 0.62 },
      40,
      24,
    );

    expect(figureBackground?.role).toBe("sisyphus-character");
    expect(figureBackground?.drawInLayer).toBe(false);
    expect(figureInk?.drawInLayer).toBe(true);
  });

  it("gives both Sisyphus arms priority over the boulder mask", () => {
    const leftArm = classifyReferenceCell(
      "sisyphus",
      { u: 0.49, v: 0.53 },
      60,
      22,
    );
    const rightArm = classifyReferenceCell(
      "sisyphus",
      { u: 0.545, v: 0.54 },
      55,
      24,
    );

    expect(leftArm).toEqual({
      role: "sisyphus-character",
      drawInLayer: true,
    });
    expect(rightArm).toEqual({
      role: "sisyphus-character",
      drawInLayer: true,
    });
    expect(
      classifyReferenceCell(
        "sisyphus",
        { u: 0.49, v: 0.53 },
        225,
        0,
      )?.drawInLayer,
    ).toBe(false);
  });

  it("removes Icarus silhouettes even where they match the gray background", () => {
    const quietBody = classifyReferenceCell(
      "icarus",
      { u: 0.52, v: 0.56 },
      170,
      0,
    );
    const inkBody = classifyReferenceCell(
      "icarus",
      { u: 0.52, v: 0.56 },
      30,
      30,
    );

    expect(quietBody?.role).toBe("icarus-character");
    expect(quietBody?.drawInLayer).toBe(false);
    expect(inkBody?.drawInLayer).toBe(true);
  });

  it("keeps both Icarus arms and both legs in one coherent plate", () => {
    expect(
      classifyReferenceCell("icarus", { u: 0.405, v: 0.42 }, 170, 10),
    ).toEqual({ role: "icarus-character", drawInLayer: true });
    expect(
      classifyReferenceCell("icarus", { u: 0.65, v: 0.53 }, 170, 10),
    ).toEqual({ role: "icarus-character", drawInLayer: true });
    expect(
      classifyReferenceCell("icarus", { u: 0.52, v: 0.72 }, 170, 10),
    ).toEqual({ role: "icarus-character", drawInLayer: true });
    expect(
      classifyReferenceCell("icarus", { u: 0.62, v: 0.72 }, 170, 10),
    ).toEqual({ role: "icarus-character", drawInLayer: true });
  });

  it("rejects low-contrast background texture without dropping clear ink", () => {
    const quietTexture = classifyReferenceCell(
      "icarus",
      { u: 0.52, v: 0.56 },
      170,
      7,
      8,
    );
    const engravedLine = classifyReferenceCell(
      "icarus",
      { u: 0.52, v: 0.56 },
      170,
      12,
      8,
    );

    expect(quietTexture).toEqual({
      role: "icarus-character",
      drawInLayer: false,
    });
    expect(engravedLine).toEqual({
      role: "icarus-character",
      drawInLayer: true,
    });
  });

  it("leaves unrelated background cells stationary", () => {
    expect(
      classifyReferenceCell("sisyphus", { u: 0.1, v: 0.1 }, 80, 2),
    ).toBeNull();
    expect(
      classifyReferenceCell("icarus", { u: 0.95, v: 0.2 }, 160, 2),
    ).toBeNull();
  });
});
