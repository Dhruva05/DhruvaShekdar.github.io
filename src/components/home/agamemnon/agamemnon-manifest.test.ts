import { describe, expect, it } from "vitest";
import { agamemnonCanonical } from "@/content/agamemnon";
import {
  AGAMEMNON_BUDGETS,
  AGAMEMNON_DEFAULT_CAMERA,
  AGAMEMNON_DEFAULT_LOOK,
  AGAMEMNON_REQUIRED_LANDMARK_FEATURES,
  AgamemnonManifestError,
  agamemnonProfileCost,
  decodedTextureBytes,
  parseAgamemnonManifest,
  pmremBytes,
  selectAgamemnonQuality,
} from "./agamemnon-manifest";

const HASH = "a".repeat(64);
const areas = Array.from({ length: 24 }, (_, index) => 0.1 + index * 0.001);
const totalArea = areas.reduce((sum, area) => sum + area, 0);

/** A complete, valid delivery manifest; tests mutate structured clones of it. */
function delivery() {
  return {
    schema: "agamemnon-asset-manifest",
    version: 1,
    status: "delivery",
    label: "Test sculpture",
    frame: { up: "+Y", front: "+Z", units: "metre" },
    bounds: { min: [-0.6, -1, -0.4], max: [0.6, 1, 0.4] },
    ground: { y: -1 },
    regions: {
      helmet: { min: [-0.2, 0.6, -0.2], max: [0.2, 1, 0.2] },
      swordHand: { min: [-0.6, -0.1, -0.1], max: [-0.4, 0.1, 0.1] },
      shield: { min: [0.3, -0.3, -0.4], max: [0.6, 0.3, 0.4] },
    },
    camera: { ...AGAMEMNON_DEFAULT_CAMERA },
    materials: [{ slot: "armor", alphaMode: "OPAQUE", doubleSided: false }, { slot: "cloth" }],
    reveal: { attribute: "_PATCH_ID", totalArea, patches: { areas: [...areas] } },
    profiles: {
      compact: {
        glb: { url: "/agamemnon/agamemnon-compact.glb", bytes: 900_000, sha256: HASH },
        triangles: 40_000,
        draws: 4,
        textures: [
          { image: 0, roles: ["baseColor"], colorSpace: "srgb", mimeType: "image/webp", width: 1024, height: 1024, bytes: 200_000 },
          { image: 1, roles: ["occlusion", "metallicRoughness"], colorSpace: "linear", mimeType: "image/png", width: 1024, height: 512, bytes: 300_000 },
        ],
        environment: "studio",
      },
      detailed: {
        glb: { url: "/agamemnon/agamemnon-detailed.glb", bytes: 3_000_000, sha256: HASH },
        triangles: 110_000,
        draws: 6,
        textures: [{ image: 0, roles: ["normal"], colorSpace: "linear", mimeType: "image/png", width: 2048, height: 2048, bytes: 1_500_000 }],
        environment: "studio",
      },
    },
    environments: { studio: { url: "/agamemnon/env/studio.hdr", bytes: 400_000, sha256: HASH, format: "rgbe", width: 512, height: 256 } },
    posters: [
      { url: "/agamemnon/posters/agamemnon-640.webp", bytes: 60_000, sha256: HASH, width: 640, height: 960 },
      { url: "/agamemnon/posters/agamemnon-960.webp", bytes: 120_000, sha256: HASH, width: 960, height: 1440 },
    ],
    reference: {
      poster: { url: agamemnonCanonical.poster.url, sha256: agamemnonCanonical.poster.sha256 },
      illustration: { url: agamemnonCanonical.illustration.url, sha256: agamemnonCanonical.illustration.sha256 },
      camera: { position: [0.9, 0.2, 4.4], target: [0, 0, 0], fovDegrees: 30 },
      render: { path: "audit-artifacts/agamemnon-realism/source/a0/reference-unfiltered.png", sha256: HASH, width: 1024, height: 1536 },
      landmarks: AGAMEMNON_REQUIRED_LANDMARK_FEATURES.map((feature, index) => ({
        name: `${feature}-1`, feature, image: [0.2 + index * 0.08, 0.1 + index * 0.1], world: [-0.4 + index * 0.1, 0.9 - index * 0.25, 0.2],
      })),
    },
    provenance: {
      kind: "original-sculpt",
      authors: ["GPT-6 Astra"],
      license: "All rights reserved by the portfolio owner",
      adaptationRights: "Original work for this portfolio",
      sourceFiles: [{ path: "docs/agamemnon-masters/agamemnon.blend", sha256: HASH }],
      tools: [{ name: "Blender", version: "4.5" }],
      createdAt: "2026-10-03T12:00:00Z",
    },
  };
}
type Draft = ReturnType<typeof delivery> & Record<string, unknown>;
const variant = (mutate: (draft: Draft) => void) => {
  const draft = structuredClone(delivery()) as Draft;
  mutate(draft);
  return draft;
};
const problemsOf = (value: unknown): string[] => {
  try {
    parseAgamemnonManifest(value);
    return [];
  } catch (error) {
    expect(error).toBeInstanceOf(AgamemnonManifestError);
    return [...(error as AgamemnonManifestError).problems];
  }
};

describe("Agamemnon asset manifest v1", () => {
  it("accepts a complete delivery and fills restrained look-development defaults", () => {
    const manifest = parseAgamemnonManifest(delivery());
    expect(manifest.status).toBe("delivery");
    expect(manifest.lookDevelopment).toEqual(AGAMEMNON_DEFAULT_LOOK);
    expect(manifest.materials[1]).toEqual({ slot: "cloth", alphaMode: "OPAQUE", doubleSided: false });
    expect(manifest.regions.helmet.max).toEqual([0.2, 1, 0.2]);
    expect(AGAMEMNON_DEFAULT_LOOK.lights.filter((light) => light.castShadow)).toHaveLength(1);
  });

  it("rejects an unknown schema, version, status or frame without guessing", () => {
    expect(problemsOf(variant((draft) => { draft.schema = "gltf"; }))).toContain("schema must be agamemnon-asset-manifest");
    expect(problemsOf(variant((draft) => { draft.version = 2; })).join()).toMatch(/version 2 is not supported/);
    expect(problemsOf(variant((draft) => { draft.status = "approved"; }))).toContain("status must be fixture or delivery");
    expect(problemsOf(variant((draft) => { draft.frame = { up: "+Z", front: "-Y", units: "centimetre" }; })).join()).toMatch(/frame must be/);
  });

  it("freezes a centred metre-scale frame with a known ground plane", () => {
    expect(problemsOf(variant((draft) => { draft.bounds = { min: [-0.6, 0, -0.4], max: [0.6, 2, 0.4] }; })).join()).toMatch(/centred on the origin/);
    expect(problemsOf(variant((draft) => { draft.bounds = { min: [-60, -100, -40], max: [60, 100, 40] }; })).join()).toMatch(/1–4 metres/);
    expect(problemsOf(variant((draft) => { draft.ground = { y: -0.5 }; })).join()).toMatch(/ground\.y/);
    expect(problemsOf(variant((draft) => { draft.bounds = { min: [0.6, -1, -0.4], max: [-0.6, 1, 0.4] }; })).join()).toMatch(/max > min/);
  });

  it("requires the three inspection regions inside the sculpture bounds", () => {
    expect(problemsOf(variant((draft) => { delete (draft.regions as Record<string, unknown>).shield; }))).toContain("regions.shield is required");
    expect(problemsOf(variant((draft) => { draft.regions.helmet = { min: [-0.2, 0.8, -0.2], max: [0.2, 1.4, 0.2] }; }))).toContain("regions.helmet must lie inside bounds");
    expect(problemsOf(variant((draft) => { draft.regions.swordHand = { min: [-0.5, 0, 0], max: [-0.49, 0.1, 0.1] }; })).join()).toMatch(/at least 0\.02/);
    expect(problemsOf(variant((draft) => { (draft.regions as Record<string, unknown>).face = draft.regions.helmet; }))).toContain("regions.face is not a known region");
    expect(parseAgamemnonManifest(variant((draft) => { (draft.regions as Record<string, unknown>).cloak = { min: [-0.5, -1, -0.4], max: [0.5, 0.5, -0.1] }; })).regions.cloak).toBeDefined();
  });

  it("bounds the camera to a sensible lens, polar range and zoom bracket", () => {
    expect(problemsOf(variant((draft) => { draft.camera = { ...AGAMEMNON_DEFAULT_CAMERA, fovDegrees: 90 }; })).join()).toMatch(/fovDegrees/);
    expect(problemsOf(variant((draft) => { draft.camera = { ...AGAMEMNON_DEFAULT_CAMERA, polar: 0.2 }; }))).toContain("camera.polar must lie inside minPolar < maxPolar");
    expect(problemsOf(variant((draft) => { draft.camera = { ...AGAMEMNON_DEFAULT_CAMERA, zoom: { min: 1, max: 1.8 } }; })).join()).toMatch(/zoom must bracket/);
  });

  it("allows at most eight named, opaque or masked material slots", () => {
    expect(problemsOf(variant((draft) => { draft.materials = [{ slot: "plastic" }] as Draft["materials"]; })).join()).toMatch(/slot must be one of/);
    expect(problemsOf(variant((draft) => { draft.materials = [{ slot: "armor" }, { slot: "armor" }]; }))).toContain("materials must not repeat a slot");
    expect(problemsOf(variant((draft) => { (draft as Record<string, unknown>).materials = [{ slot: "gold", alphaMode: "BLEND" }]; }))).toContain("materials[0].alphaMode must be OPAQUE or MASK");
    expect(problemsOf(variant((draft) => { draft.materials = Array.from({ length: 9 }, () => ({ slot: "armor" })); })).join()).toMatch(/one to eight slots/);
  });

  it("weights reveal progress by positive source areas that sum to the total", () => {
    expect(problemsOf(variant((draft) => { draft.reveal.patches.areas = areas.slice(0, 15); draft.reveal.totalArea = areas.slice(0, 15).reduce((sum, area) => sum + area, 0); })).join()).toMatch(/16–4096 patches/);
    expect(problemsOf(variant((draft) => { draft.reveal.patches.areas[3] = 0; })).join()).toMatch(/positive areas/);
    expect(problemsOf(variant((draft) => { draft.reveal.totalArea = totalArea * 1.01; }))).toContain("reveal.totalArea must equal the sum of patch areas");
    expect(problemsOf(variant((draft) => { (draft.reveal.patches as Record<string, unknown>).names = ["one"]; }))).toContain("reveal.patches.names must name every patch when present");
    expect(problemsOf(variant((draft) => { draft.reveal.attribute = "PATCH"; })).join()).toMatch(/_PATCH_ID/);
  });

  it("enforces per-profile triangle, draw, transfer and decoded-texture budgets", () => {
    expect(problemsOf(variant((draft) => { draft.profiles.compact.triangles = AGAMEMNON_BUDGETS.compact.triangles + 1; }))).toContain("profiles.compact.triangles must be 1–60000");
    expect(problemsOf(variant((draft) => { draft.profiles.detailed.draws = 9; }))).toContain("profiles.detailed.draws must be 1–8");
    expect(problemsOf(variant((draft) => { draft.profiles.compact.glb.bytes = 3 * 1024 * 1024; })).join()).toMatch(/compact transfers .* over its 3145728-byte budget/);
    expect(problemsOf(variant((draft) => {
      draft.profiles.compact.textures = Array.from({ length: 6 }, (_, image) => ({ image, roles: ["baseColor"], colorSpace: "srgb", mimeType: "image/png", width: 1024, height: 1024, bytes: 1000 }));
    })).join()).toMatch(/compact decodes to .* over its 33554432-byte budget/);
    expect(problemsOf(variant((draft) => { draft.profiles.compact.textures[0].width = 2048; })).join()).toMatch(/power of two no larger than 1024/);
    expect(problemsOf(variant((draft) => { draft.profiles.compact.textures[1].height = 500; })).join()).toMatch(/power of two/);
    expect(problemsOf(variant((draft) => { draft.profiles.detailed.glb.url = draft.profiles.compact.glb.url; }))).toContain("profiles must deliver distinct GLB files");
  });

  it("ties each texture role to its glTF colour space", () => {
    expect(problemsOf(variant((draft) => { draft.profiles.compact.textures[0].colorSpace = "linear"; })).join()).toMatch(/role baseColor requires srgb data/);
    expect(problemsOf(variant((draft) => { draft.profiles.detailed.textures[0].colorSpace = "srgb"; })).join()).toMatch(/role normal requires linear data/);
    expect(problemsOf(variant((draft) => { draft.profiles.compact.textures[0].roles = ["albedo"]; })).join()).toMatch(/known texture roles/);
    expect(problemsOf(variant((draft) => { draft.profiles.compact.textures[0].mimeType = "image/ktx2"; })).join()).toMatch(/PNG, JPEG or WebP/);
  });

  it("accepts only bare public paths with hashes, never other origins or traversal", () => {
    for (const url of ["agamemnon/a.glb", "https://cdn.example/a.glb", "//cdn.example/a.glb", "/agamemnon/../secret.glb", "/agamemnon/a.glb?v=2", "/agamemnon/a.gltf"]) {
      expect(problemsOf(variant((draft) => { draft.profiles.compact.glb.url = url; })).join()).toMatch(/bare public path/);
    }
    expect(problemsOf(variant((draft) => { draft.profiles.compact.glb.sha256 = "ABC"; })).join()).toMatch(/sha256/);
    expect(problemsOf(variant((draft) => { draft.profiles.compact.glb.bytes = 0; })).join()).toMatch(/bytes must be a positive integer/);
  });

  it("requires a named 2:1 RGBE environment when a profile references one", () => {
    expect(problemsOf(variant((draft) => { draft.profiles.compact.environment = "night"; })).join()).toMatch(/must name an entry in environments/);
    expect(problemsOf(variant((draft) => { draft.environments.studio.height = 512; })).join()).toMatch(/2:1 equirectangular/);
    expect(problemsOf(variant((draft) => { draft.environments.studio.format = "exr"; })).join()).toMatch(/rgbe/);
    expect(parseAgamemnonManifest(variant((draft) => { draft.profiles.compact.environment = null as unknown as string; })).profiles.compact.environment).toBeNull();
  });

  it("keeps optional replacement posters within budget, in one aspect ratio and in pairs", () => {
    expect(problemsOf(variant((draft) => { draft.posters[1].bytes = 150 * 1024 + 1; })).join()).toMatch(/poster budget/);
    expect(problemsOf(variant((draft) => { draft.posters[1].height = 1000; }))).toContain("poster editions must share one aspect ratio");
    expect(problemsOf(variant((draft) => { draft.posters = draft.posters.slice(0, 1); }))).toContain("replacement posters must supply at least two editions or none");
    expect(problemsOf(variant((draft) => { draft.posters[1].width = 640; draft.posters[1].height = 960; }))).toContain("poster editions must have distinct widths");
    // The canonical poster stays the fallback, so a delivery need not replace it.
    expect(parseAgamemnonManifest(variant((draft) => { draft.posters = []; })).posters).toEqual([]);
  });

  it("requires a delivery to pin the canonical artwork, a fitted camera, an unfiltered render and landmarks", () => {
    expect(problemsOf(variant((draft) => { delete (draft as Record<string, unknown>).reference; })).join()).toMatch(/reference is required for a delivery/);
    expect(problemsOf(variant((draft) => { (draft.reference.poster as { sha256: string }).sha256 = HASH; })).join()).toMatch(/reference\.poster must name the canonical/);
    expect(problemsOf(variant((draft) => { (draft.reference.illustration as { url: string }).url = "/agamemnon/other.webp"; })).join()).toMatch(/reference\.illustration must name the canonical/);
    expect(problemsOf(variant((draft) => { draft.reference.camera.position = [0, 0, 0.05]; })).join()).toMatch(/stand back from its target/);
    expect(problemsOf(variant((draft) => { draft.reference.render.path = "public/agamemnon/reference.png"; })).join()).toMatch(/outside public/);
    expect(problemsOf(variant((draft) => { draft.reference.render.height = 1024; })).join()).toMatch(/2:3 image/);
    const manifest = parseAgamemnonManifest(delivery());
    expect(manifest.reference?.landmarks.map((landmark) => landmark.feature)).toEqual([...AGAMEMNON_REQUIRED_LANDMARK_FEATURES]);
  });

  it("checks every compared feature has a landmark inside the frame and on the sculpture", () => {
    expect(problemsOf(variant((draft) => { draft.reference.landmarks = draft.reference.landmarks.filter((landmark) => landmark.feature !== "shield"); })).join()).toMatch(/at least 7 features|must include a shield landmark/);
    expect(problemsOf(variant((draft) => { draft.reference.landmarks[0].image = [1.2, 0.5]; })).join()).toMatch(/inside the illustration frame/);
    expect(problemsOf(variant((draft) => { draft.reference.landmarks[0].world = [0, 3, 0]; })).join()).toMatch(/inside its bounds/);
    expect(problemsOf(variant((draft) => { draft.reference.landmarks[1].name = draft.reference.landmarks[0].name; })).join()).toMatch(/unique names/);
    expect(problemsOf(variant((draft) => { (draft.reference.landmarks[0] as Record<string, unknown>).feature = "cape"; })).join()).toMatch(/feature must be one of/);
  });

  it("accepts agreed tolerances and A0's measured halftone record", () => {
    const manifest = parseAgamemnonManifest(variant((draft) => {
      Object.assign(draft.reference, {
        // Astra's A0 proposal (docs/agamemnon-source-reference.md).
        tolerances: { landmarkRmsDiagonal: 0.012, landmarkMaxDiagonal: 0.025, silhouetteIoU: 0.9, silhouetteBoundaryP95Diagonal: 0.02, maskedLumaMean: 5, brightShareAbove80: 0.015, pitchRelativeError: 0.05 },
        halftone: { columns: 106, dotScale: 0.66, inkFloor: 0.08, gamma: 0.85, minimumCoverage: 0.42, shadow: [20, 18, 16], highlight: [245, 215, 157], background: [11, 10, 8] },
      });
    }));
    expect(manifest.reference?.halftone?.columns).toBe(106);
    expect(manifest.reference?.tolerances?.silhouetteIoU).toBe(0.9);
    expect(manifest.reference?.tolerances?.landmarkMaxDiagonal).toBe(0.025);
    expect(problemsOf(variant((draft) => { Object.assign(draft.reference, { tolerances: { landmarkFrameFraction: 0.01 } }); })).join()).toMatch(/landmarkFrameFraction is not a known tolerance/);
    expect(problemsOf(variant((draft) => { Object.assign(draft.reference, { tolerances: { landmarkRmsDiagonal: 0.02, landmarkMaxDiagonal: 0.01 } }); })).join()).toMatch(/must not be below landmarkRmsDiagonal/);
    expect(problemsOf(variant((draft) => { Object.assign(draft.reference, { tolerances: { silhouetteIoU: 1.5 } }); })).join()).toMatch(/silhouetteIoU must be a finite number in \[0\.5, 1\]/);
    expect(problemsOf(variant((draft) => { Object.assign(draft.reference, { halftone: { columns: 106, dotScale: 0.66, inkFloor: 0.08, gamma: 0.85, minimumCoverage: 0.42, shadow: [20, 18, 300], highlight: [245, 215, 157], background: [11, 10, 8] } }); })).join()).toMatch(/shadow must be three 0–255 integers/);
  });

  it("records rights and source hashes, with masters kept outside public/", () => {
    expect(problemsOf(variant((draft) => { draft.provenance.sourceFiles = []; }))).toContain("provenance.sourceFiles must hash the editable source for a delivery");
    expect(problemsOf(variant((draft) => { draft.provenance.sourceFiles[0].path = "public/agamemnon/master.blend"; })).join()).toMatch(/outside public/);
    expect(problemsOf(variant((draft) => { draft.provenance.kind = "licensed-source"; })).join()).toMatch(/sourceUrl/);
    expect(problemsOf(variant((draft) => { draft.provenance.authors = []; })).join()).toMatch(/authors/);
    expect(problemsOf(variant((draft) => { draft.provenance.tools = []; })).join()).toMatch(/tools/);
    expect(problemsOf(variant((draft) => { draft.provenance.kind = "temporary-fixture"; }))).toContain("A delivery cannot declare temporary-fixture provenance");
  });

  it("lets a labelled fixture omit posters, source masters and the reference, but not its notice", () => {
    const fixture = variant((draft) => {
      draft.status = "fixture";
      draft.posters = [];
      delete (draft as Record<string, unknown>).reference;
      draft.provenance = { ...draft.provenance, kind: "temporary-fixture", sourceFiles: [], notice: "Temporary geometry fixture" } as Draft["provenance"];
    });
    expect(parseAgamemnonManifest(fixture).provenance.notice).toBe("Temporary geometry fixture");
    expect(parseAgamemnonManifest(fixture).reference).toBeNull();
    expect(problemsOf({ ...fixture, provenance: { ...fixture.provenance, notice: undefined } })).toContain("provenance.notice must be a non-empty string");
    expect(problemsOf({ ...fixture, provenance: { ...fixture.provenance, kind: "original-sculpt" } })).toContain("A fixture manifest must declare provenance.kind temporary-fixture");
  });

  it("validates look-development lights, tone mapping and colours", () => {
    expect(problemsOf(variant((draft) => { draft.lookDevelopment = { lights: [] }; })).join()).toMatch(/one to four directional lights/);
    expect(problemsOf(variant((draft) => { draft.lookDevelopment = { lights: [AGAMEMNON_DEFAULT_LOOK.lights[0], AGAMEMNON_DEFAULT_LOOK.lights[0]] }; }))).toContain("lookDevelopment.lights may contain at most one shadow caster");
    expect(problemsOf(variant((draft) => { draft.lookDevelopment = { toneMapping: "filmic" }; })).join()).toMatch(/toneMapping/);
    expect(problemsOf(variant((draft) => { draft.lookDevelopment = { background: "black" }; })).join()).toMatch(/background/);
    expect(problemsOf(variant((draft) => { draft.lookDevelopment = { lights: [{ color: "#ffffff", intensity: 1, direction: [0, 0, 0] }] }; })).join()).toMatch(/direction must not be zero/);
    const custom = parseAgamemnonManifest(variant((draft) => { draft.lookDevelopment = { toneMapping: "agx", exposure: 0.8 }; }));
    expect(custom.lookDevelopment.toneMapping).toBe("agx");
    expect(custom.lookDevelopment.lights).toEqual(AGAMEMNON_DEFAULT_LOOK.lights);
  });

  it("reports every problem at once instead of the first", () => {
    const problems = problemsOf(variant((draft) => {
      draft.schema = "x";
      draft.profiles.compact.triangles = 0;
      draft.reference.render.height = 10;
    }));
    expect(problems.length).toBeGreaterThanOrEqual(3);
    expect(() => parseAgamemnonManifest(null)).toThrow(AgamemnonManifestError);
  });
});

describe("Agamemnon profile cost and selection", () => {
  it("counts RGBA8 mip chains once per image and the PMREM target three.js allocates", () => {
    expect(decodedTextureBytes(1024, 1024)).toBe(Math.ceil(1024 * 1024 * 4 * 4 / 3));
    // three.js PMREM: cube size 2^floor(log2(w/4)), target 3*max(c,112) x 4c, RGBA half float.
    expect(pmremBytes(256)).toBe(3 * 112 * 256 * 8);
    expect(pmremBytes(512)).toBe(3 * 128 * 512 * 8);
    expect(pmremBytes(1024)).toBe(3 * 256 * 1024 * 8);
    const manifest = parseAgamemnonManifest(delivery());
    const compact = agamemnonProfileCost(manifest, "compact");
    expect(compact.transferBytes).toBe(900_000 + 400_000);
    expect(compact.decodedBytes).toBe(decodedTextureBytes(1024, 1024) + decodedTextureBytes(1024, 512) + pmremBytes(512));
    expect(compact.budget).toBe(AGAMEMNON_BUDGETS.compact);
  });

  it("fixes quality from an explicit audit override or the 1024 px layout breakpoint", () => {
    expect(selectAgamemnonQuality("", 390)).toBe("compact");
    expect(selectAgamemnonQuality("", 1023)).toBe("compact");
    expect(selectAgamemnonQuality("", 1024)).toBe("detailed");
    expect(selectAgamemnonQuality("?quality=detailed", 320)).toBe("detailed");
    expect(selectAgamemnonQuality("?quality=compact", 1440)).toBe("compact");
    expect(selectAgamemnonQuality("?quality=ultra", 1440)).toBe("detailed");
  });
});
