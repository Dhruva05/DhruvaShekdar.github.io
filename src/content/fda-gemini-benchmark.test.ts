import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  fdaBenchmarkAssets,
  fdaBenchmarkLimitations,
  fdaBenchmarkMetrics,
  fdaBenchmarkResults,
  fdaBenchmarkStages,
} from "./fda-gemini-benchmark";

describe("FDA-Gemini benchmark case-study content", () => {
  it("locks the reviewed source-corpus and trial metrics", () => {
    expect(fdaBenchmarkMetrics).toEqual([
      { shortValue: "704", label: "FDA labels profiled" },
      { shortValue: "17,207", label: "source QA rows" },
      { shortValue: "12", label: "Harbor task suites" },
      { shortValue: "23", label: "scored hard-set trials" },
      { shortValue: "0.700", label: "mean fractional reward" },
    ]);
    expect(fdaBenchmarkResults).toHaveLength(7);
    expect(fdaBenchmarkResults.at(-1)).toMatchObject({
      task: "Near-miss refusal",
      meanReward: "0.897",
      passAtOne: "100%",
    });
  });

  it("documents the reproducible pipeline and benchmark boundary", () => {
    expect(fdaBenchmarkStages).toHaveLength(6);
    expect(fdaBenchmarkStages[0]?.title).toBe("Profile the corpus");
    expect(fdaBenchmarkStages.at(-1)?.title).toBe(
      "Analyze failure modes",
    );
    expect(fdaBenchmarkLimitations.join(" ")).toContain(
      "not a broad model leaderboard",
    );
    expect(fdaBenchmarkLimitations.join(" ")).toContain(
      "does not validate medical safety",
    );
  });

  it("references local evidence assets that exist", () => {
    for (const asset of Object.values(fdaBenchmarkAssets)) {
      expect(
        existsSync(path.join(process.cwd(), "public", asset)),
        `${asset} should exist in public`,
      ).toBe(true);
    }
  });
});
