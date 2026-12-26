import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { homeIntro } from "./home";
import {
  agamemnonAestheticNote,
  agamemnonEntityRegions,
  agamemnonPosters,
  agamemnonScene,
  agamemnonStudies,
} from "./agamemnon";

describe("Agamemnon bronze scene delivery", () => {
  it("describes the animated print without claiming articulated action or inference", () => {
    expect(agamemnonScene.alt).toMatch(/Agamemnon.*shield.*sword/);
    expect(agamemnonScene.alt).toMatch(/whole portrait drifts/);
    expect(agamemnonScene.alt).not.toMatch(/\b(?:walking|fighting|swinging|confidence|accuracy|latency)\b/i);
  });

  it("explains the Odyssey and Agamemnon aesthetic inspiration concisely", () => {
    const fullNote = `${agamemnonAestheticNote.lead}${agamemnonAestheticNote.workTitle}${agamemnonAestheticNote.body}`;
    expect(agamemnonAestheticNote.workTitle).toBe("Odyssey");
    expect(fullNote).toMatch(/Homer/);
    expect(fullNote).toMatch(/Agamemnon/);
    expect(fullNote).toMatch(/bronze/i);
    expect(fullNote.length).toBeGreaterThan(120);
    expect(fullNote.length).toBeLessThan(420);
  });

  it("maps every inspectable sculpture region to verified prose entities without overlap", () => {
    expect(agamemnonStudies.items.map((item) => item.region)).toEqual(["helmet", "swordHand", "shield"]);
    const proseEntities = new Set(
      homeIntro.paragraphs.flat().flatMap((segment) => (segment.kind === "entity" ? [segment.label] : [])),
    );
    const mapped = agamemnonStudies.items.flatMap((item) => item.entities);
    expect(new Set(mapped).size).toBe(mapped.length);
    for (const item of agamemnonStudies.items) {
      expect(item.railTitle).toMatch(/Agamemnon/i);
      expect(item.personalContext.length).toBeGreaterThan(40);
      expect(item.stageNote.length).toBeGreaterThan(30);
      for (const entity of item.entities) {
        expect(proseEntities.has(entity), entity).toBe(true);
        expect(agamemnonEntityRegions[entity]).toBe(item.region);
      }
    }
  });

  it("ships bounded WebP editions and native-print fallback posters only", () => {
    const deliveries = [...agamemnonScene.editions.map((edition) => edition.src), ...agamemnonPosters];
    const directory = path.join(process.cwd(), "public/images/odyssey");
    expect(readdirSync(directory).sort()).toEqual(deliveries.map((src) => path.basename(src)).sort());
    for (const [index, src] of deliveries.entries()) {
      const file = path.join(process.cwd(), "public", src);
      const header = readFileSync(file).subarray(0, 12);
      expect(header.subarray(0, 4).toString()).toBe("RIFF");
      expect(header.subarray(8, 12).toString()).toBe("WEBP");
      const budget = [200, 500, 100, 180][index] * 1024;
      expect(statSync(file).size).toBeLessThanOrEqual(budget);
    }
  });
});
