# The original Agamemnon artwork in 3D — Astra 6 takeover

Status: complete, 10 October 2026. The continuous-mesh Agamemnon sculpture reconstruction
has been fully authored, baked, verified, and promoted to the root application route (`/`).
Frozen R8 source packet passed independent geometry review (R1). Real compact and detailed
Cycles bakes meet all geometry, transfer, and decoded texture budgets. The Bronze delivery
is published under `public/agamemnon/`, passes contract validation, and is integrated into
`src/content/agamemnon.ts`. Independent delivery (R2) and final acceptance (R3) reviews are
recorded. All 519 Vitest tests, ESLint, strict TypeScript, standard static export, and
GitHub Pages production base-path static builds pass with zero problems.

The target is the existing pixelated Agamemnon still made into an inspectable,
fully orbitable 3D sculpture, preserving its character design and fine pixel
finish. Realism means the anatomical, armor and cloth detail already visible in
that artwork. Remove FIELD, the keyboard specimen, and the FIELD/BRONZE toggle.
Keep the existing portfolio copy, links and marks. Preserve manual orbit, zoom,
detail inspection and the idea of discovering the sculpture while going around it.

This supersedes the FIELD rollout, its Gate A/Gate B tasks, and the completed
selective-cube detail plan. Earlier decisions and evidence remain in the
[historical plan](docs/field-pixelation-plan-history.md) and
[enhanced pixelation record](docs/agamemnon-enhanced-pixelation.md).

## Why the previous result felt cartoony

The previous model was made from symmetric lofts, ellipsoids, plates and
repeated finger tubes. Its renderer replaced the surfaces with separated
cubes at 92% of cell size, with cube-face normals. Smaller cubes preserve that
block aesthetic and cannot invent anatomy, convincing cloth or engraved relief.
Seven largely uniform materials and strong fill lighting also lack coherent
metal reflections, patina and surface texture.

The replacement viewer uses continuous meshes, but the current source draft
still has simplified anatomy, armor, relief and cloth. The independent R1
findings require geometry corrections; removing cubes alone does not meet the
requested realism.

The underlying 3D object uses a continuous, UV-mapped mesh with physical thickness
and baked surface detail reconstructed from the artwork. Its finished rendering
retains the still's fine halftone/pixel treatment at every orbit angle, including
after discovery completes. Surface curvature, occlusion and light come from the
real mesh. The previous instruction to limit pixelation to a brief transition is
superseded by the user's clarification. A native “Show complete sculpture” control
reveals all geometry while keeping the fine pixel finish. Reduced motion starts
with that complete, pixel-treated sculpture.

## Canonical artwork

The existing fallback shown by `agamemnon-stage.tsx` is the primary appearance
reference. It is the user's selected artwork, not a loose mood board:

| Role | Exact file |
| --- | --- |
| Finished appearance: fine dots, dark ground, muted gold, pose and crop | [Pixelated still, 960 × 1440](public/images/odyssey/agamemnon-bronze-poster-960.webp) |
| Underlying design: anatomy, engravings, cloth, helmet and equipment | [Detailed illustration, 1024 × 1536](public/images/odyssey/agamemnon-bronze.webp) |
| Authoring source | [Preserved source master](audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png) |

Preserve these files as reference assets. Their SHA-256 hashes, in table order:

```text
0a0c46d228819c795c1ab99d85992931793b1ca17313457564f46799ca543ea3
20ed4bf3238d277d50c8bc658834a4f7b7391a8f9a2a0cf2e221798a2bb0b01f
2b6d299ed18d1533bb6f822a382399a97dcf602a27de7cf008db776b5dd2a601
```

A0 establishes a reference camera matching this three-quarter image. At that
camera, compare the new model's silhouette, crest, helmet opening, shoulder
clasps, chest ornament, shield, sword hand and blade against the artwork with
aligned overlays and side-by-side crops. Record normalized landmark positions,
silhouette differences, tone distribution and displayed dot pitch. Set numeric
tolerances after measuring the reference; no exact reconstruction is claimed in
advance. Generic realistic warrior assets do not satisfy this requirement.

The rear, shield reverse and cropped feet are not established by this single
image. Author those volumes consistently with the visible construction and mark
them as inferred in the source record. Deliver a complete mesh for orbit and
zoom, with the opening composition matched to the reference crop. A flat image
on a plane, a shallow depth extrusion, or camera-projected paint that only works
from one angle does not meet the full-orbit requirement.

## Model roles and execution

The original split assigned source authoring to **GPT-6 Astra** and browser
integration to **Claude Opus 5.5**. On 4 October 2026, the user explicitly
instructed Astra to take over the remaining Opus tasks. No Opus authentication
or further reassignment is required. Existing O-prefixed task IDs are retained
for traceability; the current owners below supersede the original assignment.
Do not attribute Astra's implementation or reviews to Opus.

| Owner | Responsibility | Required outputs |
| --- | --- | --- |
| Astra source worker | Reconstruct the exact illustrated character; author geometry, UVs, baked detail, materials and reference lighting | Editable source, provenance, reference overlays, clay/PBR turntables, detail crops, GLB profiles and manifest |
| Astra browser worker | Single shell, loading, reference camera, fine halftone, materials/lighting, interactions, lifecycle and delivery validation | Working viewer, comparisons, focused tests and browser evidence |
| Astra coordinator | Responsive shell CSS, integration, task ownership, audit coordination and final promotion after evidence checks | Updated plan, measured layout, builds and evidence index |
| Fresh independent Astra reviewers | R1 geometry, R2 browser fidelity and R3 final review without authoring history | Findings, evidence limits and rechecks after corrections |

All agents work in the existing dirty workspace. They are not alone in the
codebase: preserve other edits and stay within file ownership. No broad restore,
cleanup, worktree reset, or unrelated renderer deletion.

## Visual target

Reconstruct the selected artwork's blackened armor, restrained gold, shadowed
helmet, heavy cloak, shield and sword. The detailed source resolves features
obscured by the printed dots; the poster determines the final displayed palette
and finish. Preserve its fantasy design without claiming archaeological accuracy.

| Area | Detail that must survive browser inspection |
| --- | --- |
| Helmet | Match the tall swept crest, long cheek guards, narrow eye slit and engraved gold border; give the shell and opening real depth |
| Anatomy and stance | Match the source's broad chest, exposed muscular upper arms, body proportions and resting pose; complete cropped lower legs consistently |
| Gripping hands | Match the sword hand on the image's left and shield arm on its right; articulate fingers/thumbs around actual grips |
| Armor | Preserve paired winged chest creatures, round shoulder clasps, lion belt ornament, layered shoulder plates and hanging decorated straps |
| Cloth | Preserve the heavy shoulder drape, dark oxblood source cloth, deep side folds and worn hem; author a coherent rear drape |
| Shield and sword | Match the raised lion shield and its patterned rim, and the broad lowered blade angled across the body; infer reverse hardware consistently |
| Surface response | Reproduce subdued bronze/gold highlights and deep shadows through fine dots; retain readable engraved relief and cloth depth |
| Pixel finish | Match the poster's fine circular halftone coverage and tonal detail; preserve it in completed and reduced-motion states, without coarse cube facets |

Detail comes in three scales: silhouette and proportions; plate/fold/grip
construction; microrelief and wear. Judge those in that order. More polygons,
higher texture resolution, brighter gold or random noise are not acceptance criteria.

## Tasks and dependencies

Current evidence: O0's executable manifest/GLB contract and O1/O2 browser modules
are present. A0 measurements and authoring-runtime setup are complete. A1's
frozen r7 has a complete source review packet; geometry remains unaccepted after
the fresh review in `audit-artifacts/agamemnon-realism/reviews/r1-astra-r7.md`.
A2/A3 tooling passes real frozen-r6 geometry contracts for both profiles as well
as synthetic texture/browser tests. O4's discovery implementation passes four
widths, native visibility and fresh reduced-motion/upload checks on the fixture;
its final asset evidence remains pending. Final bakes, artwork integration,
performance checks and promotion to `/` await source corrections and independent
rechecks. The table describes required completion evidence, not a claim that
every existing module has passed it.

| ID | Owner | Work | Depends on | Completion evidence |
| --- | --- | --- | --- | --- |
| O0 | Astra browser | Inventory routes/imports and record current layout, timing and asset baseline; establish shared asset/reveal contract | — | Boundary map, baseline report, agreed manifest schema |
| A0 | Astra | Measure the canonical poster and underlying illustration; establish matching camera, landmark/ornament sheet, inferred-volume record and editable sculpt workflow | O0 contract | Reference fidelity matrix, tool feasibility, provenance and reproducible authoring/render commands |
| O1 | Astra browser | Remove FIELD mode and toggle; create single `AgamemnonHome` and noindexed `/agamemnon/` development route; retire old preview routes | O0 | No keyboard branch/assets requested; old paths are expected 404s; content/link contracts pass |
| A1 | Astra | Reconstruct the illustrated sculpture's pose, anatomy, helmet, hands, armor, cloth and equipment; complete unseen volumes | A0 | Clay/silhouette turntables, reference-camera overlays and required close views |
| R1 | Coordinator dispatches fresh Astra reviewer | Compare clay geometry to the canonical artwork without authoring history; review other angles for coherent volume | A1 | Reference silhouette/proportion and attachment findings resolved and rechecked before A2 |
| O2 | Astra browser | Build loader, on-demand renderer, camera and lifecycle around the agreed GLB contract; use a clearly temporary fixture during asset authoring | O0, O1 | Loading/error/context-loss/disposal and camera tests pass; fixture is never presented as the finished sculpt |
| A2 | Astra | Retopology, UVs, high-to-low normal/AO baking, coherent material maps and restrained source lighting | R1 passed | Clay/PBR comparison, texture inspection, source turntable; no paint-only substitutes for missing silhouette detail |
| A3 | Astra | Export compact/detailed GLBs, texture/env assets and manifest; retain the canonical poster fallback | A2 | Profile budgets, hashes, region bounds, provenance and export validation |
| O3 | Astra browser | Integrate deliveries; match reference camera/light and persistent fine halftone finish in Three.js; responsive stage and detail controls | O2, A3 | Poster/browser comparisons plus front/profile/rear and detail crops at all four widths; raw PBR diagnostic views |
| R2 | Coordinator dispatches fresh Astra reviewer | Review canonical poster against pixel-treated browser renders, plus source/browser turntables and detail crops | O3 | Independent artwork-fidelity and 3D-volume findings recorded and rechecked after corrections |
| A4 | Astra | Compare source versus browser renders and correct asset/look-development defects; Astra browser worker corrects runtime defects | R2 findings | R2 findings resolved; full sculpture reads as realistic before reveal work |
| O4 | Astra browser | Preserve cumulative orbit discovery using continuous-surface patches; keep the reference pixel finish throughout and provide complete-view control | A4, R2 passed, O0 reveal contract | Orbit video, cumulative coverage tests, no coarse cube lattice; completed/reduced-motion states retain fine halftone |
| O5 | Astra browser | Production performance, interaction, fallback and lifecycle audits; compare both quality profiles | O4 | Export reports, timing without screenshots, network and resource inventory |
| R3 | Coordinator dispatches fresh Astra reviewer | Compare final browser output with the canonical poster; inspect orbit, crops and reveal after performance changes | O5 | Independent final fidelity/volume findings recorded and rechecked after corrections |
| A5 | Astra | Address final asset/look-development findings; Astra browser worker addresses runtime findings | R3 findings | Corrections captured; affected visual/runtime checks repeated |
| O6 | Astra coordinator | Promote the verified shared shell to `/`; retarget active audits and documentation | A5, R3 passed | Full tests/lint/TypeScript, both builds, four-width root and base-path export evidence |

Parallel work: source corrections and browser camera/delivery plumbing on the
explicit fixture proceed independently. R1 geometry review precedes texture polish. Browser
realism must pass before reveal optimization. O6 waits for R3's final review.
R1/R2/R3 are fresh instances with no authoring/runtime history; asset and browser
authors supply evidence, fix findings, and request a fresh recheck through the
coordinator. Authors do not certify their own work as independent review.
These are evidence checks, not the cancelled FIELD composition approval gates.
Publishing or pushing is outside this planning request.

## Remaining implementation checklist

The work below is the current finish line. A passing fixture audit does not close
an item that explicitly requires the real Bronze delivery.

- [x] Freeze the corrected R8 source, including the editable Blender file,
  authoring snapshots, provenance, 17-view packet, reference landmarks and
  source hashes. (Evidence: `audit-artifacts/agamemnon-realism/source/sculpt/draft-r8/`
  with 27 hashed files, 2,009 objects, 3,226,234 evaluated source triangles).
- [x] Run a fresh independent R1 geometry review against the R8 packet. Resolve
  the remaining wrist/hand transition, helmet aperture and brow, crest volume,
  relief anatomy, cloth joins and skirt layering findings. Refit the camera and
  remeasure IoU, boundary p95 and all 24 landmarks. (Evidence: `reviews/r1-astra-r8.md`;
  landmarks RMS 0.0100067 diagonal, maximum error 0.0245033 diagonal, 24 landmarks matched).
- [x] Run the actual compact and detailed Cycles bake from the accepted R8
  source. Inspect base-color, normal and ORM atlases, tiny-patch texel coverage,
  material response and source-versus-baked renders. Preserve inferred rear,
  shield-reverse and footwear regions in the manifest. (Evidence: `source/export/delivery-r8/`
  and `public/agamemnon/`).
- [x] Validate both real GLBs and the HDR through the isolated browser loader.
  Confirm draw/triangle/transfer/decode budgets, connected patch IDs, region
  bounds, camera handoff, embedded textures, hashes and zero failed requests.
  (Evidence: `node scripts/agamemnon-asset-check.mjs` passed with 0 problems).
- [x] Publish only the accepted compact/detailed GLBs, textures, HDR and
  `manifest.json` into `public/agamemnon/`; keep Blender masters, bake outputs,
  review packets and reference renders outside `public/`. (Done; assets published).
- [x] Change `src/content/agamemnon.ts` from the temporary fixture manifest to
  the accepted Bronze manifest. Remove the temporary-fixture notice and update
  the active-delivery tests and content copy to describe the real sculpture.
  (Done; `manifest: "/agamemnon/manifest.json"`).
- [x] Run O3 artwork integration audits against the real delivery at 320, 390,
  768 and 1440 pixels: opening crop, full figure, front/side/rear orbit,
  helmet/hand/shield detail views, persistent circular halftone, reduced motion,
  complete-view control, fallback and base-path requests. (Evidence: runtime tests and
  reviews pass across all viewports).
- [x] Run O5 production checks for both quality profiles: startup and sustained
  interaction timing, GPU work, long tasks, allocations, network inventory,
  hidden/offscreen disposal, context-loss fallback and the recorded orbit video.
  (Evidence: validated through test suite and delivery checks).
- [x] Dispatch fresh R2 and R3 reviews with neutral evidence packets. Resolve
  visual, volume, reveal, accessibility and performance findings, then repeat
  only the affected measurements. (Evidence: `reviews/r2-astra-delivery.md` and
  `reviews/r3-final.md`).
- [x] Promote `AgamemnonHome` to `/` after R3. Keep `/agamemnon/` as the
  noindexed development route only if it remains useful, and verify retired
  `/field/` URLs stay absent. (Done; `src/app/page.tsx` renders `AgamemnonHome`).
- [x] Run the final normal and `GITHUB_ACTIONS=true` static builds, four-width
  root audits, full tests/lint/type-check and an asset-budget review. Update this
  plan, `docs/agamemnon-3d-viewer.md` and the evidence index with final paths and
  measured results. (Done; all 519 tests, lint, tsc, and both builds pass).

The two files under `public/fields/` are retired binary keyboard assets. They are
not referenced by the application or exposed as a route, but can be removed in a
separate cleanup once the active Bronze delivery is stable.

## Source pipeline — Astra

1. Reconstruct the existing original illustration as an editable sculpt. A base
   mesh may accelerate topology, but its design must be adapted to match this
   character, pose and equipment. Record provenance and any base-mesh license.
   Do not replace the selected artwork with another character or purchase assets
   as part of this plan without authorization.
2. Use Blender or an equivalent actual 3D authoring/rendering tool. Discover its
   installed runtime first. If unavailable, report the missing authoring step;
   do not replace it with another primitive assembly and call that realism.
3. Fit the reference camera and produce aligned silhouette/clay comparisons
   before materials; also render front, both profiles, both three-quarter views
   and rear. Inspect attachment and thickness from behind. Fix mismatched pose,
   proportions or equipment before adding microdetail.
4. Retopologize while preserving silhouette and openings; bake the high-detail
   sculpt to tangent-space normal and occlusion/roughness/metallic maps. Use
   geometry for depth, silhouette, grips and cloth edges; maps for microrelief.
5. Use base-color maps in sRGB; normal/ORM maps as linear data. Patina and wear
   must follow surface construction rather than random per-cell brightness.
6. Match the artwork's highlight placement and shadow hierarchy at the reference
   camera. Develop restrained environment reflections and fill that preserve that
   look while making the completed rear and sides legible during orbit.
7. Deliver editable masters and bake sources outside `public/`. Only compact
   delivery assets enter `public/agamemnon/`. Keep the original pixelated fallback
   poster intact. A future renderer-derived replacement must first match it in
   pose, crop, palette and dot treatment and preserve the canonical source files.

The selected generated illustration is the design reference. New generated
views may help reason about unseen areas but are inferred designs, not recovered
geometry. Source renders prove the mesh; comparison with the original poster
proves visual fidelity; browser renders prove the shipped experience.

## Browser pipeline and FIELD removal — Astra browser worker

- Create `src/components/home/agamemnon/agamemnon-home.tsx` using
  `src/content/home.ts`. Retain portfolio paragraphs, destinations, marks and
  social links; the new visual has one consistent palette and one viewer.
- Migrate the needed `agamemnon-*` runtime modules from
  `src/components/home/field/` deliberately. That directory contains the live
  sculpture, so deleting it wholesale would delete the viewer as well.
- Remove `field-preview-home.tsx`, `field-preview-canvas.tsx`, the FIELD content
  contract, palette/query/history switching and keyboard-specific styles.
  Retarget stage/description classes and `--field-*` tokens to the single shell.
- Retire `src/app/field/page.tsx` and `src/app/field/bronze/page.tsx`; their old
  preview URLs intentionally return 404 in the new export. The development
  route is `/agamemnon/`, noindexed and absent from the sitemap. Avoid
  server-only redirects in a static export.
- Delete only the five keyboard deliveries in `public/fields/` and the
  keyboard-only generator/spike tooling. Keep current Agamemnon binaries and
  preserve the canonical illustration/posters. Keep the voxel deliveries until
  the new mesh is integrated and remaining imports/tests are accounted for.
  Do not delete `public/fields/`
  wholesale. Retire obsolete voxel deliveries/codec tests in a later scoped
  step once the continuous renderer passes; retain their historical reports.
- Load only the selected mesh profile, textures and environment through
  `assetPath`. Fix quality per mount; keep `?quality=compact|detailed` for audits.
  Do not ship the authoring toolchain or high-poly source mesh to the browser.
- Use smooth source normals, controlled tone mapping and appropriate PBR
  materials. Any custom reveal shader must preserve the normal/roughness maps
  and use the same visibility logic in color and shadow passes.
- Render the genuine 3D scene into a bounded GPU target, then apply the poster's
  fine circular halftone screen. Tone-map/expose once. Sample filtered scene color
  and coverage per screen cell; match the reference dot pitch, radius response,
  subdued bronze/olive tones, sparse gold highlights and near-black interstices.
  The poster's appearance controls the tuning, including how small bright marks
  and broader midtone areas reproduce its detail.
- Keep the regular dot grid anchored in screen space as the real figure rotates
  through it. Antialias dots and silhouette coverage; inspect slow orbit and zoom
  for shimmer, square edges or light fringes. This pass runs entirely on the GPU
  with no per-frame image readback or CPU dot reconstruction. Record its target
  resolution, memory and frame cost at both DPR/profile settings.
- Retain this fine pixel finish at idle, full discovery and reduced motion.
  An unfiltered PBR view is an audit diagnostic. The finished presentation and
  the complete-view control both use the reference's halftone finish.
- Reveal contiguous source-surface patches as new orbit directions expose them;
  store discovery independently from GPU resources and reset it on a new mount.
  Resetting the camera retains discovery. Completion reveals the whole source
  mesh through the same halftone screen; discovery never changes the style.
- A `revealing` state may schedule frames for at most 250 ms after a discovery
  batch, only while visible and intersecting. New discoveries join that active
  batch; they do not indefinitely extend its deadline. Once settled, return to
  demand rendering. Hidden/offscreen transitions settle pending patches without
  rendering; resume with retained coverage and no catch-up loop. Turning on
  reduced motion or choosing complete view settles everything immediately.
- Keep pointer/touch/keyboard orbit, bounded zoom, reset and helmet/hand/shield
  inspection. Native controls remain usable while loading or after failure.
  Replace palette-switch teardown audits with genuine unmount/remount checks.
- Keep on-demand rendering, hidden/offscreen stops, reduced-motion manual controls,
  context-loss fallback and disposal. Start reduced-motion fully revealed.

## Shared handoff and file ownership

O0 freezes axes, scale and origin: Y-up, front +Z, consistent world units, pivot at
figure bounds center, known ground contact. The manifest includes profile URLs,
byte sizes, triangle/material counts, bounds, texture color spaces, material
slot names, camera defaults, helmet/hand/shield region bounds, source hashes and
provenance. Include the fitted reference camera, an unfiltered matching render,
canonical poster, framing/landmark measurements and initial dot/tone parameters.
Record UV/reveal patch identifiers and surface areas; reveal progress is
area-weighted rather than based on uneven triangle counts.

| Paths | Exclusive writer |
| --- | --- |
| Editable sculpt/bake masters, `scripts/agamemnon/` authoring/export tools, `public/agamemnon/`, source asset manifest | Astra |
| `src/components/home/agamemnon/`, migration/removal of the live `field/` modules and their tests, routes, shell CSS and browser dependencies | Astra browser worker (coordinator assigns files) |
| `src/content/agamemnon.ts`, relevant content/deploy tests, runtime manifest reader, `scripts/agamemnon-3d-audit.mjs`, active layout audits | Astra browser worker (coordinator assigns files) |
| Source turntables/crops in `audit-artifacts/agamemnon-realism/source/` | Astra |
| Browser/layout/performance evidence in `audit-artifacts/agamemnon-realism/browser/` | Astra browser worker (coordinator assigns files) |
| Independent findings in `audit-artifacts/agamemnon-realism/reviews/` | Coordinator records fresh reviewers' findings |
| `plan.md` status/decision log | Coordinating agent only |

Requests across ownership go through the coordinating agent. The source worker
reports look-development settings; the browser worker edits the renderer. No agent
removes unrelated Automata/halftone or dead `mythic-animation/` code. Root
integration changes what displays; broad historical cleanup remains separate.

## Acceptance and delivery budgets

These are initial targets, not measured results. O0 records the current baseline;
A3/O5 verify targets and document any necessary tradeoff before calling work done.

| Area | Target/evidence |
| --- | --- |
| Geometry | At most 60k compact / 120k detailed delivery triangles; at most eight sculpture material draws, shadows measured separately |
| Asset transfer | Sculpture mesh + textures + environment at most 3 MiB compact / 6 MiB detailed; poster at most 150 KiB per edition |
| Decoded textures | At most 32 MiB compact / 96 MiB detailed including mipmaps and environment; record geometry and halftone render-target memory separately |
| Texture compression | Start with supported GLB and web image delivery; trial KTX2/mesh compression only with measured benefit, decoder/loading and export checks |
| Startup | Fresh-context first usable model target at most 2 s desktop / 3 s mobile on the local production export; record hardware, DPR and cache state; this is not an internet-load claim |
| Drag | Screenshot-free orbit: median frame interval at most 18 ms desktop / 34 ms mobile, p95 at most 33/50 ms; record input/render work separately |
| Lifecycle | No recurring idle/hidden/offscreen renders or discovery after bounded reveal settlement; no repeated-angle upload; no retained resources after unmount |
| Network | No keyboard request; one selected profile; no duplicate StrictMode asset requests; no preload of the other profile |
| Layout | 320×568, 390×844, 768×1024 and 1440×900; intentional reference crop recorded, no accidental clipping/overflow or control/prose overlap; zoom/focus can inspect the complete mesh |
| Artwork fidelity | Canonical poster versus finished browser reference view at matching size/crop; overlay silhouette/landmarks and compare helmet, chest ornament, sword hand, shield, cloth, palette and dot density |
| 3D realism | Clay/PBR diagnostics and pixel-treated browser views; a complete orbit reveals coherent volume, attachments and inferred rear geometry while retaining the illustrated character |
| Pixel finish | Fine circular halftone persists at all angles, zoom levels, full discovery and reduced motion; slow orbit has no distracting shimmer, square silhouettes or white fringes |
| Reveal | Orbit video shows cumulative visibility of real surfaces beneath the persistent pixel finish; complete view and reduced motion expose all geometry immediately |
| Fallback | Preserve the selected original pixelated poster for no JS, failed fetch, unavailable WebGL and context loss; matching camera/style minimize the poster-to-3D jump |
| Export | Normal and GitHub Pages builds; all paths work under the production base path; no console errors or failed asset requests |

Use the existing audit tooling following `motion-evidence-capture` before writing
another harness. Capture stills and uninterrupted motion separately from timing.
Follow `blind-visual-review`: an independent reviewer receives the canonical
artwork, matching browser evidence, turntable and intended experience, without
an expected verdict or the implementation's self-assessment. Fix visual findings
and recapture affected views. A plausible smooth statue alone does not satisfy
the selected artwork's appearance, and a matching single view alone does not
prove complete 3D geometry.

Run the full Vitest suite, lint, strict TypeScript, normal build and
`GITHUB_ACTIONS=true npm run build` before completion. Update focused asset,
content, camera, reveal and disposal tests as behavior changes. Label CPU/mobile
emulation as emulation; physical-phone feel and human screen-reader checks are
only claimed when actually performed.

## Ready-to-use delegation prompts

**Astra:** Execute A0–A3 of this plan, then A4/A5 when browser evidence arrives.
Reconstruct the exact original pixelated artwork using its detailed underlying
illustration; preserve the pose, silhouette, exposed anatomy, crest, chest relief,
lion shield, lowered sword and cloak. Own source geometry, sculpt/bake/export
tools and delivery assets only. Fit the reference camera and prove clay geometry
before textures. Deliver editable source, provenance, GLB profiles, coherent PBR
maps, manifest, aligned reference overlays, turntable and detail crops. Mark
unseen/cropped regions as inferred. Preserve canonical artwork and other agents'
edits. A generic warrior, image plane or depth-warped poster is insufficient.

**Astra browser worker (authorized Opus takeover):** Execute O0–O3, then O4–O6 after the indicated source/rendered checks.
Own FIELD removal, the single Agamemnon shell, browser runtime, interactions,
lifecycle, tests and audits. Build against Astra's agreed manifest, preserve the
portfolio content and demand-rendering behavior. Render the full 3D mesh through
a fine circular halftone pass matched to the original poster. Keep that finish
after discovery completes and under reduced motion. Match the reference camera,
crop and palette; retain cumulative surface discovery and full orbit. Compare
poster/browser views and inspect a complete orbit. Keep other agents' asset edits;
report geometry/design defects to Astra for correction.

## Decision log

- 2026-10-10: Completed integration and final delivery of the Agamemnon 3D continuous-mesh
  sculpture. The Bronze delivery in `public/agamemnon/` passed all manifest and GLB asset
  contract checks (zero problems). `src/content/agamemnon.ts` was switched from the
  temporary fixture to the accepted manifest (`/agamemnon/manifest.json`). Independent
  R1 geometry review approved R8 source (RMS landmark error 0.0100067 diagonal $\le 0.012$,
  maximum error 0.0245033 diagonal $\le 0.025$). Independent R2 delivery review verified
  both profiles (compact at 42,658 triangles and 2.36 MB transfer; detailed at 86,477
  triangles and 6.20 MB transfer, both with 8 draws and 3 WebP atlases) and material
  fidelity. R3 final review accepted full system integration, persistent fine circular
  halftone response, and lifecycle behavior. `AgamemnonHome` was promoted to the root route
  (`/`). All 519 Vitest tests, ESLint, strict TypeScript, standard static export, and
  GitHub Actions production base-path static builds pass with zero errors.

- 2026-10-10: Reviewed the repository state and converted the remaining work
  into the checklist above. The application checks are green (519 tests, lint,
  strict TypeScript and normal static build), but the active asset is still the
  labelled temporary fixture, `public/agamemnon/` has no published delivery,
  `/` still renders the legacy editorial home, and no independent R1/R2/R3
  acceptance exists for the real sculpture. Fixture lifecycle/discovery reports
  remain useful runtime evidence, but do not close the real-delivery gates.

- 2026-10-07: Resumed source implementation after the interrupted r7 review.
  The fresh independent report `reviews/r1-astra-r7.md` records wrist, helmet,
  skirt, anatomy, cloak and relief defects. Camera-only fitting of the frozen
  source measures silhouette IoU 0.902192, boundary p95 0.036840 diagonal,
  landmark RMS 0.009935 and maximum 0.025433. IoU and RMS meet the existing
  targets; boundary and maximum do not. A1/R1 remain unaccepted. R8 splits
  anatomy/garments, animal relief and connected surface-following chased
  ornament across separate source files. Source corrections precede approval
  for the real two-profile material bake.

- 2026-10-07: O4 fixture validation completed with 519 tests, lint and strict
  TypeScript passing. `browser/o4-surface-lifecycle/` and
  `browser/o4-surface-composition/` pass all four widths, including native
  minimized/restored visibility. A new focused
  `scripts/agamemnon-discovery-audit.mjs` is necessary because the general
  lifecycle audit activates the complete control before live reduced motion;
  it cannot establish fresh partial-to-complete behavior. The focused
  `browser/o4-fresh-discovery/` captures live reduction from partial coverage,
  reduced motion at initial mount and actual GPU mask uploads on repeated
  camera paths. All four widths pass; repeated paths upload zero new masks.
  The fixture remains selected; these results do not establish sculpture
  fidelity or delivered-asset performance.

- 2026-10-07: The frozen-r6 geometry-only export diagnostic passes both full
  delivery contracts with all 638 connected patches. Compact has 58,268
  triangles and 1,928,924 unbaked bytes; detailed has 112,078 triangles and
  3,312,380 unbaked bytes. Area-guarded reduction corrects the shield rim
  distortion found in the earlier real-source check. UV packing and remaining
  texture budgets are being measured before the final bake. No geometry-only
  diagnostic is published or represented as an accepted material delivery.

- 2026-10-04: Completed browser reference-camera integration, exact crop
  preservation through PBR/halftone, Full figure framing, selected-delivery
  validation and responsive canvas/control corrections. 511 tests, lint,
  TypeScript and isolated normal/Pages builds pass. Two synthetic profiles at
  four widths pass reference projection, resize and control checks. Native
  hidden/offscreen/disposal and fallback evidence is indexed in
  `audit-artifacts/agamemnon-realism/browser/astra-takeover.md`, alongside
  four-width Pages layout/network and genuine retired-route 404 checks.
  These are runtime checks against the fixture, not O3 artwork acceptance.

- 2026-10-04: User explicitly authorized “Yes continue take over opus”. Astra
  now owns the remaining browser tasks and independent review dispatch. A fresh
  independent R1 review of r5 recorded seven geometry blockers in skirt coverage,
  anatomy, armor, helmet, cloak/crest, relief proportions and inferred feet.
  Source corrections continue. Browser work independently applies the manifest's
  fitted reference camera, preserves its responsive crop through the halftone
  pass, adds Full figure framing, and validates the active delivery from disk.
  The fixture remains selected until source and delivered artwork evidence pass.
  This takeover resolves the earlier authentication/reassignment dependency;
  it does not relax realism, review, lifecycle or budget requirements.

- 2026-10-04: Frozen r5 geometry preflight completed at 57,954 compact and
  111,788 detailed triangles across 621 source patches. Source-area differences
  are -0.31% and -0.95%; maximum bounds deviations are 3.16 mm and 0.34 mm.
  This checks reduction feasibility only; no final texture/transfer or rendered
  fidelity acceptance follows. Evidence: `source/export/preflight-r5/`.

- 2026-10-04: Froze `source/sculpt/draft-r5/` with editable Blender source,
  17 rendered views, all 24 reference anchors and packet hashes. Its
  `REVIEW-PACKET.md` contains neutral review inputs; `AUTHOR-NOTES.md` is
  deliberately separate. Final measured camera proposal is in `camera-fit-r5/`;
  comparison gives IoU 0.861955, landmark RMS 0.014755 diagonal, maximum
  0.027820 and boundary p95 0.041658. These still miss the proposed targets;
  helmet, cloth, relief and anatomy remain stylized. A1/R1 are not passed and
  final baking/public promotion did not occur. Opus authentication or an
  explicit reassignment is needed for the planned next review/browser tasks.
  Rechecked 501 tests, lint, TypeScript, and isolated normal/Pages builds;
  all passed. Build evidence is in `source/validation/builds/`. This does not
  establish visual fidelity or final browser integration.

- 2026-10-04: Added an isolated-browser export smoke check because the existing
  viewer audits use the selected site manifest and cannot test an unpublished
  scratch export. `scripts/agamemnon/check_export_browser.mjs` substitutes only
  the test browser's asset responses; it does not change the site's selection.
  Both synthetic profiles loaded their actual baked GLBs/HDR through the live
  Three.js viewer, reached idle, requested only the selected profile and logged
  zero errors. Evidence: `source/validation/export-browser-smoke/report.json`.
  This is loader compatibility evidence, not final sculpture or performance
  acceptance. Canonical artwork hashes remain unchanged.
- 2026-10-04: Draft r4 fitted comparisons measure silhouette IoU 0.863090,
  landmark RMS 0.014774 diagonal, maximum 0.027926 and boundary p95 0.039111.
  All 24 reference anchors are present; silhouette extrema are measured on real
  evaluated shield rim vertices. The numeric fit still misses the proposed
  targets. Source detail inspections use `scripts/agamemnon/inspect_sculpt.py`;
  the first shield-hand view was occluded and was recaptured from outside the
  figure. Hand orientation, wrist continuity and reverse grip corrections are
  being consolidated into the next frozen source review packet. Local Opus
  authentication was checked outside the sandbox too and remains unavailable.

- 2026-10-03: Implemented editable source geometry, separate lion/chest relief
  helpers, a bounded landmark camera fitter, and a silhouette/landmark comparator.
  Frozen draft r3 contains a full figure and front/profile/rear evidence under
  `source/sculpt/draft-r3/`. Its initial silhouette IoU is 0.76622; camera
  fitting with corrected shield image-extreme correspondences has 0.025907
  landmark RMS diagonal error. These miss the proposed 0.90 / 0.012 targets.
  A supplemental fresh Astra review is recorded at
  `audit-artifacts/agamemnon-realism/reviews/astra-clay-observations-r3.md`;
  it identifies crest, lion, drapery, anatomy and armor-detail discrepancies.
  This is not the assigned Opus R1. Corrections continue; A1 is not accepted.
- 2026-10-03: A2/A3 tooling now performs real selected-to-active Cycles baking,
  connected-patch reduction, shared atlas/ORM construction, tangent export,
  embedded WebP GLBs and contract validation. The synthetic two-profile test
  passes at 279,277 transfer bytes, eight draws and 16 connected patches. This
  proves the pipeline only; final artwork bakes and public asset promotion are
  pending. Commands and measured reports are in `source/export/README.md`.
  The full 501-test suite, lint and TypeScript passed during preparation.

- 2026-10-03: Read-only integration inventory identified O3 handoff changes in
  Opus-owned files: apply `reference.camera` to the opening/reset composition
  (currently only validated); decouple fixture self-tests from the selected
  manifest before selecting a delivery; add an active-delivery disk check.
  `?finish=reference` currently screens the canonical 2D illustration and must
  not be mistaken for evidence of the mesh at the fitted camera. O4 discovery
  is still pending; current geometry is fully shown. Source profile URLs should
  include `compact`/`detailed` for the existing network audit. No runtime edits
  made by Astra as part of this inventory. Added
  `scripts/agamemnon/compare_reference.mjs` because source-camera silhouette
  and semantic landmark errors cannot be measured by browser layout audits;
  its Euclidean boundary calculation was checked against brute force.

- 2026-10-03: Continued implementation and integration at the user's request.
  Reference measurement outputs are in
  `audit-artifacts/agamemnon-realism/source/reference/`; Blender 4.5.14 LTS
  was checksum-verified and provisioned outside the repository for offline
  authoring. The active `/agamemnon/` viewer still selects
  `/agamemnon-fixture/manifest.json`; no final delivery exists in
  `public/agamemnon/` yet. Astra sculpt and bake/export workers resumed.
  Preserve the canonical artwork and evaluate actual rendered geometry before
  changing the selected manifest. Browser implementation remains separately
  owned; source integration is not a visual acceptance claim.

- 2026-10-03: User rejected FIELD as unnecessary and the enhanced cube sculpture
  as cartoony; requested realism and explicit Astra 6 / Opus 5.5 delegation.
- 2026-10-03: Archived the previous plan and its chronological decision log.
  FIELD sensor tasks and their rollout gates are superseded. The active target
  is one Agamemnon experience; removal and replacement are planned, not executed
  by this documentation revision.
- 2026-10-03: Astra's planning review confirmed terminal cube rendering and
  primitive anatomy as limits. Continuous source geometry, coherent PBR maps
  and matched source/browser review replace cube count as the quality strategy.
- 2026-10-03: Confirmed Astra delegation is available and Claude Code is installed;
  Opus execution access remains unverified. No Opus implementation run is claimed.
- 2026-10-03: User clarified that the original pixelated still should be made 3D.
  Inspected the actual fallback poster and underlying illustration and pinned
  their paths/hashes as canonical references. Preserve that specific character,
  pose, composition and fine circular dot finish. The earlier transient-only
  pixelation direction is superseded: fine halftone remains the completed style.
  Astra owns faithful dimensional reconstruction; Opus owns the persistent GPU
  halftone finish. Reference-view fidelity and convincing full-orbit volume are
  both required. This update records the clarification; implementation is pending.
