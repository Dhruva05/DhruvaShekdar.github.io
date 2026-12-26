import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { MYTHIC_ASSETS } from "@/components/home/halftone/mythic-rig";
import { SCENE_DURATION } from "@/components/home/halftone/mythic-scene";
import {
  AUTOMATA_IDLE_SCENE,
  PORTRAIT_TONE,
  automataSceneCopy,
  automataScenes,
  homeIntro,
  marks,
  mythicScenes,
  portraitControls,
  portraitScenes,
} from "./home";
import { profile } from "./portfolio";

const publicPath = (assetPath: string) =>
  path.join(process.cwd(), "public", assetPath.replace(/^\//, ""));

/**
 * Reads a WebP's canvas size from its RIFF header.
 *
 * The declared dimensions in `src/content/home.ts` drive the contain fit, so a
 * re-encode that changed the aspect ratio has to fail here rather than silently
 * letterbox the artwork at runtime. Only the header is parsed; nothing decodes
 * the image.
 */
const webpDimensions = (
  file: Buffer,
): { width: number; height: number } | null => {
  if (file.toString("ascii", 0, 4) !== "RIFF") return null;
  if (file.toString("ascii", 8, 12) !== "WEBP") return null;

  const format = file.toString("ascii", 12, 16);

  if (format === "VP8X") {
    return {
      width: file.readUIntLE(24, 3) + 1,
      height: file.readUIntLE(27, 3) + 1,
    };
  }

  if (format === "VP8L") {
    const bits = file.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  if (format === "VP8 ") {
    // Key frame: a 3-byte tag, the 0x9d012a sync code, then 14-bit dimensions.
    const sync = file.indexOf(Buffer.from([0x9d, 0x01, 0x2a]), 20);
    if (sync < 0) return null;
    return {
      width: file.readUInt16LE(sync + 3) & 0x3fff,
      height: file.readUInt16LE(sync + 5) & 0x3fff,
    };
  }

  return null;
};

const allSegments = homeIntro.paragraphs.flat();

describe("home intro copy", () => {
  it("uses the shared profile identity rather than a second source of truth", () => {
    expect(homeIntro.name).toBe(profile.name);
  });

  it("reads as prose: every paragraph starts and ends with text", () => {
    for (const paragraph of homeIntro.paragraphs) {
      expect(paragraph.length).toBeGreaterThan(0);
      expect(paragraph[0].kind).toBe("text");
      const last = paragraph[paragraph.length - 1];
      expect(last.kind).toBe("text");
      if (last.kind === "text") {
        // A paragraph ending mid-sentence means a segment was dropped.
        expect(last.text.trimEnd()).toMatch(/[.!?]$/);
      }
    }
  });

  it("never places two text segments back to back", () => {
    for (const paragraph of homeIntro.paragraphs) {
      for (let i = 1; i < paragraph.length; i += 1) {
        const adjacentText =
          paragraph[i].kind === "text" && paragraph[i - 1].kind === "text";
        expect(adjacentText).toBe(false);
      }
    }
  });

  it("keeps the spacing that surrounds each entity", () => {
    homeIntro.paragraphs.forEach((paragraph) => {
      paragraph.forEach((segment, index) => {
        if (segment.kind !== "entity") return;

        const before = paragraph[index - 1];
        if (before?.kind === "text") {
          // Without this the mark collides with the preceding word.
          expect(before.text).toMatch(/[\s(]$/);
        }

        const after = paragraph[index + 1];
        if (after?.kind === "text") {
          expect(after.text).toMatch(/^[\s.,;:)]/);
        }
      });
    });
  });

  it("gives every entity a non-empty label", () => {
    for (const segment of allSegments) {
      if (segment.kind !== "entity") continue;
      expect(segment.label.trim().length).toBeGreaterThan(0);
    }
  });

  it("links only to absolute URLs, mail, or in-site routes", () => {
    for (const segment of allSegments) {
      if (segment.kind !== "entity" || !segment.href) continue;
      expect(segment.href).toMatch(/^(https:\/\/|mailto:|\/)/);
    }
  });

  it("mentions each organization from the portfolio experience list", () => {
    const prose = homeIntro.paragraphs
      .flat()
      .map((segment) => (segment.kind === "text" ? segment.text : segment.label))
      .join(" ");

    expect(prose).toContain("Ford");
    expect(prose).toContain("Critical ML");
    expect(prose).toContain("RBC Capital Markets");
    expect(prose).toContain("Debt Capital Markets");
    expect(prose).toContain("Risk Solutions Group");
    expect(prose).toContain("Senior Relationship Management");
    expect(prose).toContain("Tesla");
    expect(prose).toContain("WATonomous");
  });
});

describe("profile links", () => {
  it("offers github, linkedin, resume, and email", () => {
    expect(homeIntro.links.map((link) => link.label)).toEqual([
      "github",
      "linkedin",
      "resume",
      "email",
    ]);
  });

  it("labels links in lowercase, matching the visual style", () => {
    for (const link of homeIntro.links) {
      expect(link.label).toBe(link.label.toLowerCase());
    }
  });

  it("points email at the address in the shared profile", () => {
    const email = homeIntro.links.find((link) => link.label === "email");
    expect(email?.href).toBe(`mailto:${profile.email}`);
  });
});

describe("inline marks", () => {
  it("ships every referenced mark as a small local asset", () => {
    for (const mark of Object.values(marks)) {
      const file = publicPath(mark.src);
      expect(existsSync(file), `${mark.src} is missing`).toBe(true);
      // Marks render at 18px; anything large is an unoptimized original.
      expect(statSync(file).size).toBeLessThan(8 * 1024);
    }
  });

  it("gives every mark descriptive alternative text", () => {
    for (const mark of Object.values(marks)) {
      expect(mark.alt.trim().length).toBeGreaterThan(1);
    }
  });

  it("only uses marks that are declared in the mark registry", () => {
    const registered = new Set(Object.values(marks).map((mark) => mark.src));
    for (const segment of allSegments) {
      if (segment.kind !== "entity" || !segment.mark) continue;
      expect(registered.has(segment.mark.src)).toBe(true);
    }
  });
});

describe("mythic scenes", () => {
  it("provides more than one scene so the refresh control does something", () => {
    expect(mythicScenes.length).toBeGreaterThan(1);
  });

  it("gives every scene a short label for the monospace rail", () => {
    for (const scene of mythicScenes) {
      expect(scene.label.trim().length).toBeGreaterThan(0);
      // The rail is one flex line at 10px with wide tracking; a long label
      // squeezes the rule out or wraps.
      expect(scene.label.length).toBeLessThanOrEqual(14);
    }
  });

  it("labels each scene distinctly, since the rail is the only cue", () => {
    const labels = mythicScenes.map((scene) => scene.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("describes each animation for users who cannot see the canvas", () => {
    for (const scene of mythicScenes) {
      expect(scene.alt.length).toBeGreaterThan(20);
      // The description must convey motion, not just a static subject.
      expect(scene.alt.toLowerCase()).toContain("animated");
    }
  });

  it("has no duplicate scenes", () => {
    const ids = mythicScenes.map((scene) => scene.scene);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("holds a reduced-motion pose inside the scene's own loop", () => {
    for (const scene of mythicScenes) {
      expect(scene.stillTime).toBeGreaterThanOrEqual(0);
      expect(scene.stillTime).toBeLessThan(SCENE_DURATION[scene.scene]);
    }
  });

  it("keeps any exposure override inside a usable range", () => {
    for (const scene of mythicScenes) {
      if (!scene.exposure) continue;
      const { inkFloor, gamma, desaturation } = scene.exposure;
      if (inkFloor !== undefined) {
        expect(inkFloor).toBeGreaterThanOrEqual(0);
        // A floor at or above 1 discards the whole image.
        expect(inkFloor).toBeLessThan(0.9);
      }
      if (gamma !== undefined) {
        expect(gamma).toBeGreaterThan(0);
        expect(gamma).toBeLessThanOrEqual(3);
      }
      if (desaturation !== undefined) {
        expect(desaturation).toBeGreaterThanOrEqual(0);
        expect(desaturation).toBeLessThanOrEqual(1);
      }
    }
  });

  it("ships every layer sheet the scenes draw from", () => {
    for (const src of Object.values(MYTHIC_ASSETS)) {
      const file = publicPath(src);
      expect(existsSync(file), `${src} is missing`).toBe(true);
      expect(statSync(file).size).toBeLessThan(300 * 1024);
    }
  });
});

describe("portrait scenes", () => {
  it("cycles Athena, Sisyphus, Icarus, Atlas", () => {
    expect(portraitScenes.map((scene) => scene.id)).toEqual([
      "athena",
      "sisyphus",
      "icarus",
      "atlas",
    ]);
  });

  it("has no duplicate scene, label, or asset", () => {
    const ids = portraitScenes.map((scene) => scene.id);
    expect(new Set(ids).size).toBe(ids.length);

    const labels = portraitScenes.map((scene) => scene.label);
    expect(new Set(labels).size).toBe(labels.length);

    const sources = portraitScenes.flatMap((scene) =>
      scene.editions.map((edition) => edition.src),
    );
    expect(new Set(sources).size).toBe(sources.length);
  });

  it("keeps rail text short enough for one 10px tracked line", () => {
    for (const scene of portraitScenes) {
      expect(scene.label.trim().length).toBeGreaterThan(0);
      expect(scene.label.length).toBeLessThanOrEqual(14);
      expect(scene.caption.trim().length).toBeGreaterThan(0);
      expect(scene.caption.length).toBeLessThanOrEqual(18);
      // The caption has to say something the label does not.
      expect(scene.caption.toLowerCase()).not.toBe(scene.label.toLowerCase());
    }
  });

  it("describes the subject and the motion the renderer actually performs", () => {
    for (const scene of portraitScenes) {
      expect(scene.alt.length).toBeGreaterThan(40);
      expect(scene.alt.toLowerCase()).toContain("halftone");
      // Drift and re-screening are what a still image can honestly do.
      expect(scene.alt.toLowerCase()).toMatch(/drift|screen/);
      // The figure has to be named, or the description could belong to any scene.
      expect(scene.alt.toLowerCase()).toContain(scene.label.toLowerCase());
    }
  });

  it("never claims the articulated action the layered scenes used to animate", () => {
    // Wingbeats, walking, and falling need authored layers. Describing them over
    // a drifting still is a false promise to a screen reader user.
    const forbidden = /beating|beats|wingbeat|walking|tumbl|falls|pushing up/i;
    for (const scene of portraitScenes) {
      expect(scene.alt, scene.id).not.toMatch(forbidden);
    }
  });

  it("names both controls without repeating the word button", () => {
    const names = [
      ...portraitScenes.map((scene) => scene.advanceLabel),
      ...Object.values(portraitControls),
    ];
    for (const name of names) {
      expect(name.trim().length).toBeGreaterThan(4);
      expect(name).not.toMatch(/button/i);
      // Accessible names read as a phrase, so they start with a capital.
      expect(name[0]).toBe(name[0].toUpperCase());
    }
    expect(portraitControls.pause).not.toBe(portraitControls.resume);
  });

  it("gives every scene a small and a full edition at 2:3", () => {
    for (const scene of portraitScenes) {
      const [small, full] = scene.editions;
      expect(small.width).toBeLessThan(full.width);
      for (const edition of scene.editions) {
        expect(edition.width / edition.height).toBeCloseTo(2 / 3, 6);
      }
      // A 35vw panel on a 1440px viewport at the capped 2x ratio needs about
      // 1008 device pixels, so the full edition has to reach 1024.
      expect(full.width).toBeGreaterThanOrEqual(1008);
    }
  });

  it("stores bare public paths so assetPath can prefix them", () => {
    for (const scene of portraitScenes) {
      for (const edition of scene.editions) {
        expect(edition.src.startsWith("/images/")).toBe(true);
        // A stored base path works locally and 404s on GitHub Pages.
        expect(edition.src).not.toContain("DhruvaShekdar.github.io");
      }
    }
  });

  it("ships every edition as a WebP within its budget", () => {
    let totalBytes = 0;

    for (const scene of portraitScenes) {
      for (const edition of scene.editions) {
        expect(edition.src.endsWith(".webp"), edition.src).toBe(true);
        const file = publicPath(edition.src);
        expect(existsSync(file), `${edition.src} is missing`).toBe(true);
        const bytes = statSync(file).size;
        totalBytes += bytes;
        // Only one edition of one scene is decoded at a time, so the per-file
        // budget is what a visitor actually pays.
        expect(bytes, edition.src).toBeLessThan(512 * 1024);
      }
    }

    // The whole published portrait set, against the 13.1 MB the generated
    // directory held before the masters were moved out.
    expect(totalBytes).toBeLessThan(2.5 * 1024 * 1024);
  });

  it("matches the declared dimensions to the real files", () => {
    for (const scene of portraitScenes) {
      for (const edition of scene.editions) {
        const header = readFileSync(publicPath(edition.src));
        const dimensions = webpDimensions(header);
        expect(dimensions, edition.src).toEqual({
          width: edition.width,
          height: edition.height,
        });
      }
    }
  });

  it("keeps a portrait tone distinct from the line-art exposure", () => {
    // Reusing INK_EXPOSURE flattens the illustrations' own shading and discards
    // the colour they were generated for.
    expect(PORTRAIT_TONE.gamma).toBeGreaterThan(0.7);
    expect(PORTRAIT_TONE.inkFloor).toBeGreaterThan(0.1);
    expect(PORTRAIT_TONE.desaturation).toBeLessThan(0.5);
  });
});

describe("static export asset budget", () => {
  const generatedDir = path.join(
    process.cwd(),
    "public",
    "images",
    "mythic",
    "generated",
  );
  // The live automata set, plus the retired portraits that stay published until
  // task G10 removes them. Anything else in the directory is an accident.
  const publishedScenes = [...portraitScenes, ...automataScenes];

  it("publishes no PNG master", () => {
    for (const scene of publishedScenes) {
      const master = path.join(generatedDir, `${scene.id}-cobalt.png`);
      expect(existsSync(master), `${master} would be published`).toBe(false);
    }
  });

  it("publishes no generated preview page or manifest", () => {
    // An index.html under public/ becomes a routable page in the export.
    for (const name of ["index.html", "manifest.json"]) {
      expect(existsSync(path.join(generatedDir, name)), name).toBe(false);
    }
  });

  it("publishes only the WebP editions the scenes reference", () => {
    const referenced = new Set(
      publishedScenes.flatMap((scene) =>
        scene.editions.map((edition) => path.basename(edition.src)),
      ),
    );
    const published = readdirSync(generatedDir);
    expect(new Set(published)).toEqual(referenced);
  });

  it("keeps the automata editions inside their budgets", () => {
    let totalBytes = 0;
    for (const scene of automataScenes) {
      const [small, full] = scene.editions;
      const smallBytes = statSync(publicPath(small.src)).size;
      const fullBytes = statSync(publicPath(full.src)).size;
      totalBytes += smallBytes + fullBytes;
      // A phone decodes the small edition on its first screen.
      expect(smallBytes, small.src).toBeLessThan(200 * 1024);
      expect(fullBytes, full.src).toBeLessThan(512 * 1024);
    }
    // All four scenes, both editions. A visitor pays for one edition per scene
    // they actually summon; this caps the worst case.
    expect(totalBytes).toBeLessThan(1.5 * 1024 * 1024);
  });
});

describe("automata scenes: prose mapping", () => {
  const linked = allSegments.flatMap((segment) =>
    segment.kind === "entity" && segment.scene
      ? [{ label: segment.label, scene: segment.scene }]
      : [],
  );

  it("maps each v1 entity to the scene named in the plan", () => {
    expect(linked).toEqual([
      { label: "Ford", scene: "talos" },
      { label: "Critical ML Lab", scene: "athena" },
      { label: "WATonomous", scene: "kourai" },
      { label: "Mini-DLSS", scene: "lynceus" },
    ]);
  });

  it("summons every registered scene from the prose", () => {
    expect(new Set(linked.map((entry) => entry.scene))).toEqual(
      new Set(automataScenes.map((scene) => scene.id)),
    );
  });

  it("cycles the control in the order the prose reads", () => {
    // Stepping the numbered control and reading the paragraph visit the scenes
    // in the same order, so neither path feels shuffled against the other.
    expect(automataScenes.map((scene) => scene.id)).toEqual(
      linked.map((entry) => entry.scene),
    );
  });

  it("idles on Talos, the scene that states the thesis", () => {
    expect(AUTOMATA_IDLE_SCENE).toBe("talos");
    expect(automataScenes[0].id).toBe(AUTOMATA_IDLE_SCENE);
  });
});

describe("automata scenes: content contract", () => {
  const registered = new Map(automataScenes.map((scene) => [scene.id, scene]));

  it("registers at least one scene and no duplicates", () => {
    expect(automataScenes.length).toBeGreaterThan(0);
    expect(registered.size).toBe(automataScenes.length);
  });

  it("idles on a registered scene", () => {
    expect(registered.has(AUTOMATA_IDLE_SCENE)).toBe(true);
  });

  it("links every entity scene to a registered scene", () => {
    for (const segment of allSegments) {
      if (segment.kind !== "entity" || !segment.scene) continue;
      expect(registered.has(segment.scene), segment.label).toBe(true);
    }
  });

  it("links each scene from at most one entity, so a word means one picture", () => {
    const linked = allSegments.flatMap((segment) =>
      segment.kind === "entity" && segment.scene ? [segment.scene] : [],
    );
    expect(new Set(linked).size).toBe(linked.length);
  });

  it("takes its words from the shared copy table", () => {
    for (const scene of automataScenes) {
      const copy = automataSceneCopy[scene.id];
      expect(scene.label).toBe(copy.label);
      expect(scene.caption).toBe(copy.caption);
      expect(scene.alt).toBe(copy.alt);
      expect(scene.advanceLabel).toBe(copy.advanceLabel);
      expect(scene.annotation.label).toBe(copy.overlayLabel);
    }
  });

  it("ships the editions each registered scene declares", () => {
    for (const scene of automataScenes) {
      for (const edition of scene.editions) {
        const file = publicPath(edition.src);
        expect(existsSync(file), edition.src).toBe(true);
        expect(webpDimensions(readFileSync(file)), edition.src).toEqual({
          width: edition.width,
          height: edition.height,
        });
      }
    }
  });

  describe.each(automataScenes.map((scene) => [scene.id, scene] as const))(
    "%s annotation",
    (_id, scene) => {
      const { box, keypoints, bones } = scene.annotation;
      const inUnit = (value: number) => value >= 0 && value <= 1;

      it("keeps the box inside the asset", () => {
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        expect(inUnit(box.x) && inUnit(box.y)).toBe(true);
        expect(box.x + box.width).toBeLessThanOrEqual(1);
        expect(box.y + box.height).toBeLessThanOrEqual(1);
      });

      it("places every keypoint inside the box", () => {
        const points = Object.entries(keypoints);
        expect(points.length).toBeGreaterThanOrEqual(3);
        for (const [name, point] of points) {
          expect(point.x, name).toBeGreaterThanOrEqual(box.x);
          expect(point.x, name).toBeLessThanOrEqual(box.x + box.width);
          expect(point.y, name).toBeGreaterThanOrEqual(box.y);
          expect(point.y, name).toBeLessThanOrEqual(box.y + box.height);
        }
      });

      it("draws a single tree outward from its root", () => {
        expect(bones.length).toBeGreaterThan(0);
        const drawn = new Set([bones[0][0]]);
        const children = new Set<string>();
        for (const [parent, child] of bones) {
          expect(keypoints[parent], parent).toBeDefined();
          expect(keypoints[child], child).toBeDefined();
          // The parent is already on screen, so each stroke extends the pose.
          expect(drawn.has(parent), `${parent} → ${child}`).toBe(true);
          // One parent per joint: a second would close a loop.
          expect(children.has(child), child).toBe(false);
          expect(drawn.has(child), child).toBe(false);
          children.add(child);
          drawn.add(child);
        }
        // Every keypoint is reached; an orphan would render as a stray dot.
        expect(drawn).toEqual(new Set(Object.keys(keypoints)));
      });
    },
  );
});

describe("automata scenes: copy", () => {
  const copies = Object.entries(automataSceneCopy);

  it("keeps rail text on one tracked line", () => {
    for (const [id, copy] of copies) {
      expect(copy.label.length, id).toBeGreaterThan(0);
      expect(copy.label.length, id).toBeLessThanOrEqual(14);
      expect(copy.label, id).not.toMatch(/\s/);
      expect(copy.caption.length, id).toBeLessThanOrEqual(18);
      expect(copy.caption.toLowerCase()).not.toBe(copy.label.toLowerCase());
    }
  });

  it("gives every scene a distinct label and caption", () => {
    const labels = copies.map(([, copy]) => copy.label);
    const captions = copies.map(([, copy]) => copy.caption);
    expect(new Set(labels).size).toBe(labels.length);
    expect(new Set(captions).size).toBe(captions.length);
  });

  it("writes overlay labels as two or three upper-case words with no numbers", () => {
    for (const [id, copy] of copies) {
      const words = copy.overlayLabel.split(/\s+·\s+|\s+/);
      expect(words.length, id).toBeGreaterThanOrEqual(2);
      expect(words.length, id).toBeLessThanOrEqual(3);
      expect(copy.overlayLabel, id).toBe(copy.overlayLabel.toUpperCase());
      // A number in the overlay reads as a score, and there is no model to
      // produce one.
      expect(copy.overlayLabel, id).not.toMatch(/[0-9%]/);
      expect(copy.overlayLabel.length, id).toBeLessThanOrEqual(20);
      expect(copy.overlayLabel, id).toContain(copy.label.toUpperCase());
    }
  });

  it("describes the figure and calls the overlay stylised", () => {
    for (const [id, copy] of copies) {
      const alt = copy.alt.toLowerCase();
      expect(alt, id).toContain(copy.label.toLowerCase());
      expect(alt, id).toContain("halftone");
      expect(alt, id).toContain("stylised");
      expect(alt, id).toMatch(/detection box/);
      expect(alt, id).toMatch(/skeleton/);
    }
  });

  it("claims no metric and no motion a still cannot perform", () => {
    const metric = /[0-9%]|confiden|accura|latency|precision|score/i;
    const motion = /walking|walks|flying|flies|falls|tumbl|beating|strikes|swings/i;
    for (const [id, copy] of copies) {
      expect(copy.alt, id).not.toMatch(metric);
      expect(copy.alt, id).not.toMatch(motion);
    }
  });

  it("names the advance control as a phrase that includes the figure", () => {
    for (const [id, copy] of copies) {
      expect(copy.advanceLabel, id).toMatch(/^Show /);
      expect(copy.advanceLabel, id).toContain(copy.label);
      expect(copy.advanceLabel, id).not.toMatch(/button/i);
    }
  });
});
