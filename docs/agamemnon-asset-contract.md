# Agamemnon asset and reveal contract, version 1

Status: O0 contract, 3 October 2026, amended the same day for the revised plan
(canonical pixel poster; persistent halftone finish). Written by Claude Opus 5.5
for the browser runtime and offered to GPT-6 Astra for its source deliveries.
Changing any rule below needs a contract version bump agreed through the
coordinating agent; the runtime rejects manifests whose `version` it does not
know. The amendment adds the `reference` block and makes replacement posters
optional; no delivery existed under the earlier wording, so `version` stays 1.

Executable form: `src/components/home/agamemnon/agamemnon-manifest.ts` (manifest
schema, budgets and reference block) and `agamemnon-glb.ts` (GLB container and
geometry rules). `agamemnon-delivery-check.ts` applies both to a manifest and
the files it lists; `fixture/agamemnon-fixture.test.ts` runs it on the shipped
fixture. Before handoff, Astra can run
`node scripts/agamemnon-asset-check.mjs --manifest public/agamemnon/manifest.json`.

## Canonical artwork

The user selected the existing pixelated still. Its files are pinned and must
stay byte-identical (`src/content/agamemnon-route.test.ts`):

| Role | File | SHA-256 |
| --- | --- | --- |
| Finished appearance and live fallback | `public/images/odyssey/agamemnon-bronze-poster-960.webp` (and its 640 edition) | `0a0c46d2…3ea3` |
| Design reference | `public/images/odyssey/agamemnon-bronze.webp` | `20ed4bf3…b01f` |
| Authoring master | `audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png` | `2b6d299e…a601` |

Full hashes live in `agamemnonCanonical` in `src/content/agamemnon.ts`. The
browser presents the mesh through the poster's fine circular dot screen at every
angle, after discovery completes and under reduced motion. The unfiltered PBR
render is an audit diagnostic (`?finish=pbr`), not a presentation.

## Frame, units and origin

- glTF 2.0 conventions: right-handed, **+Y up**, the figure **faces +Z**,
  **1 unit = 1 metre**. The figure's own left (+X) carries the shield by the
  current art direction; the runtime reads sides only from region bounds.
- The composed geometry's axis-aligned bounds are centred on the origin
  (|centre| ≤ 0.001 × bounds diagonal). The origin is the orbit pivot.
- `ground.y` is the load-bearing contact plane: within
  `[bounds.min.y, bounds.min.y + 0.02 × height]`. Height is 1–4 m.
- Static asset: no animations, skins, morph targets, cameras or punctual lights
  in a GLB. Lighting is described once in the manifest so both profiles match.

## Files

Astra delivers into `public/agamemnon/`: `manifest.json`, one GLB per profile
and an optional environment file. Replacement posters are optional (see
"Posters and reference"). Editable masters, bake sources and
anything else not shipped stay outside `public/`. Every manifest URL is a bare
public path (`/agamemnon/…`); the runtime applies `assetPath`. Every listed file
records `bytes` and `sha256`; the delivery test compares both with the disk.

The site reads the manifest path from `agamemnonAsset.manifest` in
`src/content/agamemnon.ts`. Until A3 lands that path is Opus's temporary fixture
in `public/agamemnon-fixture/`, whose manifest has `status: "fixture"`.

## Manifest shape

```jsonc
{
  "schema": "agamemnon-asset-manifest",
  "version": 1,
  "status": "delivery",                  // or "fixture" (shows a visible notice)
  "label": "Agamemnon, original sculpt r1",
  "frame": { "up": "+Y", "front": "+Z", "units": "metre" },
  "bounds": { "min": [x, y, z], "max": [x, y, z] },
  "ground": { "y": -0.97 },
  "regions": {                           // model-space boxes inside bounds
    "helmet": { "min": [], "max": [] },
    "swordHand": { "min": [], "max": [] },
    "shield": { "min": [], "max": [] }   // optional: "shieldHand", "cloak"
  },
  "camera": { "fovDegrees": 36, "azimuth": 0.18, "polar": 1.36,
              "minPolar": 0.3, "maxPolar": 1.51, "zoom": { "min": 0.5, "max": 1.8 } },
  "materials": [ { "slot": "armor", "alphaMode": "OPAQUE", "doubleSided": false } ],
  "reveal": { "attribute": "_PATCH_ID", "totalArea": 6.42,
              "patches": { "areas": [0.031, …], "names": ["helmet-crown", …] } },
  "profiles": {
    "compact":  { "glb": { "url", "bytes", "sha256" }, "triangles", "vertices",
                  "draws", "textures": [ … ], "environment": "studio" },
    "detailed": { … }
  },
  "environments": { "studio": { "url", "bytes", "sha256", "format": "rgbe",
                                "width": 512, "height": 256 } },
  "lookDevelopment": { "toneMapping": "aces", "exposure": 1, "environmentIntensity": 0.6,
                       "environmentRotationY": 0, "background": "#0b0a08",
                       "lights": [ { "color": "#ffe5c2", "intensity": 3,
                                     "direction": [0.5, 0.8, 0.6], "castShadow": true } ],
                       "shadowMapSize": 1024 },
  "posters": [],                        // optional replacements, two or more editions
  "reference": {                         // required for a delivery
    "poster":       { "url": "/images/odyssey/agamemnon-bronze-poster-960.webp", "sha256": "0a0c…" },
    "illustration": { "url": "/images/odyssey/agamemnon-bronze.webp", "sha256": "20ed…" },
    "camera": { "position": [x, y, z], "target": [x, y, z], "fovDegrees": 30 },
    "render": { "path": "audit-artifacts/agamemnon-realism/source/…/reference-unfiltered.png",
                "sha256": "…", "width": 1024, "height": 1536 },
    "landmarks": [ { "name": "crest-apex", "feature": "crest",
                     "image": [0.4736, 0.0026], "world": [x, y, z] }, … ],
    "tolerances": { "landmarkRmsDiagonal": 0.012, "landmarkMaxDiagonal": 0.025,
                    "silhouetteIoU": 0.9, "silhouetteBoundaryP95Diagonal": 0.02,
                    "maskedLumaMean": 5, "brightShareAbove80": 0.015,
                    "pitchRelativeError": 0.05 },
    "halftone": { "columns": 106, "dotScale": 0.66, "inkFloor": 0.08, "gamma": 0.85,
                  "minimumCoverage": 0.42, "shadow": [20, 18, 16],
                  "highlight": [245, 215, 157], "background": [11, 10, 8] }
  },
  "provenance": { "kind": "original-sculpt", "authors": [], "license": "",
                  "adaptationRights": "", "sourceUrl": "", "attribution": "",
                  "sourceFiles": [ { "path": "…", "sha256": "…" } ],
                  "tools": [ { "name": "Blender", "version": "…" } ],
                  "createdAt": "2026-10-…" }
}
```

`lookDevelopment` is optional; the runtime has restrained defaults. `reference`
and `sourceFiles` are required for `delivery`; a fixture may omit both. `provenance.kind` is `original-sculpt`,
`licensed-source` (requires `sourceUrl` and `attribution`) or `temporary-fixture`
(fixture only).

## Posters and reference

The canonical poster stays the fallback for no JavaScript, failed fetches,
unavailable WebGL and context loss. A renderer-derived replacement is optional;
if supplied it lists two or more editions (each at most 150 KiB, one aspect
ratio) and, per the plan, must first match the canonical poster in pose, crop,
palette and dot treatment. That match is reviewed, not schema-checked.

`reference` records the fitted match to the selected artwork:

- `poster` and `illustration` must name the canonical files and hashes above.
- `camera` is the fitted camera whose frustum frames the whole 2:3
  illustration; the browser compares at the same framing. `render` is the
  unfiltered source render from it, a 2:3 PNG or EXR kept outside `public/`.
- `landmarks` pin features in both spaces: `image` is the normalized `[u, v]`
  in the illustration (top-left origin, `u` right, `v` down) and `world` the
  same point on the delivered mesh, inside its bounds. At least one landmark of
  each compared feature is required: `crest`, `helmet-opening`,
  `shoulder-clasp`, `chest-ornament`, `shield`, `sword-hand`, `blade`
  (`silhouette`, `foot`, `other` are also allowed). Astra's 24 A0 picks in
  `audit-artifacts/agamemnon-realism/source/reference/reference.json` map onto
  these features once each has a measured `world` point.
- `tolerances` hold the agreed review targets. The names follow Astra's A0
  proposal (`docs/agamemnon-source-reference.md`): landmark RMS and maximum
  error as fractions of the frame diagonal, silhouette IoU and boundary p95,
  masked mean luma (encoded, 0–255) and bright share above 80, and dot-pitch
  relative error. They are review inputs, not passed results.
- `halftone` optionally records the measured screen. The runtime's values live
  in `agamemnon-halftone.ts` and are tested against the painter that printed
  the poster.

## Profiles and budgets

| Rule | Compact | Detailed |
| --- | ---: | ---: |
| Delivered triangles (all draws) | ≤ 60,000 | ≤ 120,000 |
| Sculpture draws (node × primitive) and distinct materials | ≤ 8 | ≤ 8 |
| GLB + environment bytes | ≤ 3 MiB | ≤ 6 MiB |
| Decoded texture bytes, mipmaps and environment included | ≤ 32 MiB | ≤ 96 MiB |
| Largest texture edge | ≤ 1024 | ≤ 2048 |
| Poster, each edition | ≤ 150 KiB | ≤ 150 KiB |

Decoded bytes are `width × height × 4 × 4/3` per image (RGBA8 with a full mip
chain) and, for the environment, the steady-state PMREM target:
`3 × max(c, 112) × 4c × 8` bytes with `c = 2^⌊log₂(width / 4)⌋`. Shadow maps and
GPU geometry are measured in the browser, not budgeted here.

## GLB rules

- Binary glTF 2.0 with one JSON and one BIN chunk. All images are embedded in
  buffer views; no external or data URIs.
- Each profile's world-space bounds match the manifest `bounds` within 0.2% of
  the bounds diagonal on every face, so the fitted camera and the inspection
  regions hold for both profiles. Decimate with extreme vertices locked (crest
  tip, blade tip, shield rim, cloak hem).
- Triangle primitives (`mode` 4) only, indexed, no sparse accessors. Every
  primitive has `POSITION`, `NORMAL`, `TEXCOORD_0` and `_PATCH_ID`. A primitive
  whose material has a normal texture also has `TANGENT` (MikkTSpace, as
  exported), so baked normals do not fall back to screen-space derivatives.
  `TEXCOORD_1` and `COLOR_0` are optional; joints, weights and morph targets are
  not allowed.
- Material names are slot names: `armor`, `gold`, `cloth`, `lining`, `leather`,
  `blade`, `skin`, `crest`. `alphaMode` is `OPAQUE` or `MASK`; `BLEND` is not
  allowed (sorting, and the reveal shader's shadow pass).
- Texture colour spaces follow glTF and three.js: base colour, emissive, sheen
  colour and specular colour are sRGB; normal, occlusion, metallic-roughness and
  every other map are linear data. The manifest's `textures[]` entry for each
  embedded image declares `role`, `colorSpace`, `mimeType`, `width`, `height`;
  the validator checks them against the material bindings and the image header.
  Images are PNG, JPEG or WebP (`EXT_texture_webp`), power-of-two sized.
- Extensions allowed in v1: `KHR_mesh_quantization`, `KHR_texture_transform`,
  `EXT_texture_webp`, `KHR_materials_emissive_strength`, `KHR_materials_sheen`,
  `KHR_materials_specular`, `KHR_materials_ior`, `KHR_materials_clearcoat`.
  Draco, meshopt, Basis/KTX2, transmission, volume and unlit are rejected until a
  measured trial (plan: compression only with measured benefit and decoder,
  loading and export checks) amends this contract.

## Reveal patches

Discovery works on contiguous patches of the source surface, never on cubes.

- `_PATCH_ID` is a scalar vertex attribute (unsigned byte, unsigned short or
  integral float). three.js exposes it as `_patch_id`. The three vertices of a
  triangle share one id; ids are dense, `0 … N−1`, with 16 ≤ N ≤ 4096.
- `reveal.patches.areas[id]` is the patch's area in m², measured on the editable
  high-resolution source; `totalArea` is their sum. Progress is area-weighted:
  discovered area / total area.
- Both profiles use the same id set. Each profile must contain every id, each
  patch must be one connected piece (vertices welded by position at 10 µm), its
  delivered area must lie within 0.5–2× the source area or within 0.1% of the
  total, and the profile's total area within ±5% of `totalArea`.
- Choose patches along construction, not a grid: a helmet cheek guard, one cloak
  fold panel, a strap, a rivet. Patches may span material slots.

Runtime semantics, implemented in O4 after the realism review (R2):

- Discovery belongs to one mount, keyed by patch id and independent of GPU
  resources. It starts with the patches exposed from the opening camera, grows as
  new orbit directions expose patches, and never shrinks. Zoom, detail focus,
  resize and camera reset keep it; a new mount starts again.
- A revealed patch may pass through a brief local transition, then shows the
  delivered PBR surface unchanged. A completed discovery is exactly the full
  delivered mesh: no lattice, gaps or substitute geometry remain.
- A discovery batch may schedule frames for at most 250 ms after it opens, only
  while the page is visible and the viewer intersects the viewport. Discoveries
  during an active batch join it without moving its deadline. Afterwards the
  viewer returns to demand rendering. Hidden or offscreen transitions settle
  pending patches without rendering and resume with the retained coverage and no
  catch-up animation.
- Reduced motion starts complete. A native "Show complete sculpture" control
  settles every patch immediately.
- Discovery never changes the finish: undiscovered and discovered surfaces are
  both presented through the same fine halftone screen.
- Any reveal shader keeps the normal and occlusion-roughness-metallic maps and
  applies the same visibility to the colour pass and to the shadow depth pass.

## Runtime loading

- Quality is fixed per mount: `?quality=compact|detailed` for audits, otherwise
  compact below 1024 CSS px and detailed at or above it.
- One manifest request per page, then only the selected profile's GLB and its
  environment. The other profile is never requested or preloaded. React
  StrictMode's double mount shares the in-flight requests. The WebGL context is
  created before the GLB is requested, so an unavailable 3D view spends only
  the manifest request.
- The runtime fails closed, showing the poster and a retry control, when the
  manifest is invalid, a file's byte length differs from the manifest, the GLB
  breaks these rules, WebGL is unavailable or the context is lost.

## Halftone finish

The finished view renders the lit mesh into a bounded half-float target (2–4
texels per dot cell), tone-maps and display-encodes each texel once, averages
it into one value per cell, and prints one antialiased round dot per cell on
the poster's dark ground. The dot lattice is anchored to the poster frame's
corner in screen space, so the figure moves through a fixed grid during orbit
and zoom. Coverage, radius and the two-ink colour ramp reproduce the 2D painter
that printed the poster: 106 columns across the contain-fitted frame (6%
gutters above a 72 px rail), floor 0.08, gamma 0.85, radius 0.66 √max(c, 0.42)
of the pitch, shadow `(20, 18, 16)`, highlight `(245, 215, 157)`, ground
`(11, 10, 8)`, 4-bit colour quantization. Everything runs on the GPU; nothing
is read back. Empty scene texels count as the illustration's white paper, so
the ground prints no dots.

Astra's look development therefore aims at the illustration's tones as seen
through this screen, not at a standalone PBR render: the poster is what the
visitor sees.

## Look development handoff

Astra reports source lighting as `lookDevelopment` (tone mapping, exposure,
environment intensity and rotation, up to four directional lights, at most one
shadow caster). Opus maps those values in the renderer and records any deviation
needed to match the source turntable. Asset defects go back to Astra; the browser
side does not compensate for missing geometry with brighter lighting.
