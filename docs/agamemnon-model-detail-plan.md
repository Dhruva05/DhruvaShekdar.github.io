# Agamemnon model detail plan

Status: completed historical pixelation plan, superseded on October 3, 2026 by
the [Astra 6 / Opus 5.5 realism plan](../plan.md). The new direction removes
FIELD and replaces the completed cube surface with a detailed continuous mesh.
The tasks and execution record below describe the earlier implementation.

Date: October 1, 2026. Implementation: October 3, 2026. The sculpture and selective pixel profiles are implemented; verification is recorded in [enhanced pixelation](agamemnon-enhanced-pixelation.md).

## Direction

Make the existing pixel sculpture read as a more carefully sculpted, imposing
commander. Keep blackened armor, a shadowed face, heavy dark cloth and localized
aged-gold details. Preserve the cumulative construction as the user orbits.

Improve the underlying forms first, then give important areas enough pixel
resolution to show them. The helmet, hands, armor overlaps and equipment should
reward closer inspection; the full figure should remain legible on a phone.

## Current constraints

The source sculpture contains 41,376 triangles across 119 meshes. Its rounded
chest, joints and gauntlets and broadly shaped helmet limit anatomical detail.
The live version samples that source into 11,344 cubes at a uniform 0.06-unit
pitch, close to its 12,000-cube limit. Seven instanced materials draw the surface.

Fine seams can expand into thick gold bands because any higher-priority gold
sample colors a whole cell. Small openings and the thin cloak lining can merge
within one cell. Surface normals control discovery, while the visible lighting
uses the cube faces; this can flatten the appearance of curved armor. Existing
rendered evidence also shows weak form cues on the dark profile and rear cloak.

Baseline: [implementation and verification](agamemnon-3d-viewer.md),
[rendered review](../audit-artifacts/odyssey/agamemnon-pixel-3d-rendered-review.md).

## Implementation order

### 1. Record a detail and performance baseline

- [x] Capture the front, three-quarter, profile and rear at matching framing,
      plus close views of the helmet, gripping hand and shield reverse.
- [x] Inventory cells and source triangles by anatomical part. Identify redundant
      hidden samples without removing surfaces that become visible while building.
- [x] Measure source preparation, first usable draw and sustained drag/zoom cost
      separately from screenshot capture. Extend the existing 3D audit.
- [x] Add explicit part/detail-region metadata to the source model so refinement
      can target anatomy reliably rather than infer it from material names.

Primary files: `agamemnon-3d-model.ts`, `agamemnon-voxel-model.ts` and
`scripts/agamemnon-3d-audit.mjs`.

### 2. Refine the source sculpture

Work in this priority order and inspect the source and pixel result together:

| Area | Planned detail | Visible result |
| --- | --- | --- |
| Helmet | Stronger brow, recessed eye opening, shaped cheek guards, nose ridge, layered crest and neck guard | A shadowed armored face with a distinctive profile |
| Torso and shoulders | More anatomical cuirass contours, overlapping plates, collar, cape clasps and restrained relief | Sculpted armor with clear construction and less spherical anatomy |
| Hands and joints | Thumb/finger grouping around the grips, tapered wrists, articulated elbows/knees, defined greaves and feet | Equipment visibly held by a coherent standing figure |
| Cloak | Folds originating at the clasps, varied fold depth, layered shoulder drape, weighted hem and limited wear | An interesting rear view with heavy cloth rather than a broad flat mass |
| Shield and sword | Concave shield reverse, attached straps and hand grip, boss/engraving, worn rim, blade ridge, guard and wrapped hilt | Distinct details visible as the user moves around the figure |

Keep ornament sparse: geometric Greek-inspired borders and a few worn edges,
concentrated on hardware. Size features and openings for their intended local
cell pitch. Avoid spending geometry on grooves that disappear after sampling.

Primary file: `agamemnon-3d-model.ts`, with focused geometry/attachment tests.

### 3. Add selective finer pixels

- [x] Keep 0.06-unit cells on broad cloth and armor surfaces. Trial aligned
      0.03-unit children on the helmet, hands, clasps and selected weapon details.
      These pitches are candidates to compare, not a blanket resolution increase.
- [x] Refine whole parent cells: remove a coarse parent whenever children are
      used, and resample every surface crossing that parent. This avoids doubled
      surfaces or holes where a detailed strap meets coarser armor.
- [x] Give cells stable spatial parent/child identities. Keep refinement
      deterministic, with explicit boundary and opening-preservation rules.
- [x] Replace unconditional gold priority with feature/coverage-aware assignment
      so a narrow ornament does not repaint a broad section of black armor.
- [x] Choose a bounded quality profile once per viewer mount. Orbit, zoom, reset
      and resize must retain discovered cells; live zoom-dependent LOD is deferred.
- [x] Keep one shared cube geometry with instance scales for cell sizes and
      approximately seven material draws. Upload only newly revealed instances.

Primary file: `agamemnon-voxel-model.ts`, with integration in the viewer only
where the new profile and progress representation require it.

### 4. Make the added forms readable

- [x] Tune a restrained rim/fill light so the rear folds and helmet profile can
      be read against the background while the armor remains dark.
- [x] Add deterministic, subtle material variation: irregular bronze wear,
      recessed seams and differentiated cloth/metal roughness. Avoid uniform
      bright outlines or random per-frame sparkle.
- [x] If the refined forms still flatten under cube-face lighting, trial limited
      shading from the sampled surface normals while retaining visible cube edges.
      Keep this optional until a rendered comparison shows that it helps.
- [x] Check close inspection: the helmet, hands and shield details must be useful
      at the available zoom. If framing prevents inspection, add a bounded detail
      focus with an accessible control and a clear full-figure reset.

Primary files: `agamemnon-3d-viewer.tsx`, the voxel material data, and camera
helpers. Any new labels belong in `src/content/agamemnon.ts`.

## Budgets and performance decisions

Keep the existing source triangle and voxel caps for the first sculpt pass.
After the cell inventory, use these provisional ceilings for the finer-pixel
experiment; they are targets to validate, not measured capabilities:

| Profile | Proposed cube ceiling | Approach |
| --- | ---: | --- |
| Compact | 18,000 | Helmet and gripping hands first; broad surfaces remain coarse |
| Detailed | 30,000 | More armor, equipment and cloth features receive local refinement |

Retain on-demand rendering, zero idle build/RAF work, bounded pixel ratio, and
complete GPU cleanup. Reject recurring interaction tasks above 50 ms and compare
preparation/input-to-draw timing with the baseline on the same device/browser.
Reduce refinement regions if the budget fails. Browser mobile emulation alone
must not be described as proof of performance on a physical phone.

If runtime resampling becomes the main startup cost, move voxel preparation to
build time and deliver a compact, lazily loaded field with an explicit byte cap.
Keep source masters outside `public/`, use `assetPath`, and verify the Pages
export. An original authored sculpt is a later alternative only if the existing
procedural model cannot achieve the intended silhouette.

## Acceptance before completion

- [x] The eye opening, cheek guards, gripping hand, overlapping armor, shield
      straps and cloak folds are distinguishable in the relevant close views.
- [x] Full-figure front/profile/rear compositions are legible at 320, 390, 768 and
      1440 px; new geometry stays within the fitted opening/reset view.
- [x] Dark armor remains dominant and gold stays localized. With mixed cell
      sizes, assess material coverage by area as well as rendered appearance,
      rather than relying only on raw cell counts.
- [x] Geometry is finite, sampling deterministic, and coarse/fine cells do not
      overlap. Important openings remain open. A complete orbit discovers the
      full sculpture, and repeated angles/idle add nothing.
- [x] Construction survives orbit, zoom, reset and resize. Progress remains
      meaningful with different cell sizes. A new BRONZE mount starts fresh.
- [x] Existing mouse/touch/keyboard, reduced-motion, hidden/offscreen, context-loss,
      fallback, resource-disposal, FIELD switching and lazy-loading checks pass.
- [x] Run focused geometry/sampling tests, the full suite, lint, TypeScript,
      normal and Pages builds. Reuse existing audit scripts and preserve evidence.
- [x] Review matching before/after views separately from test results. Record any
      remaining visual compromises and update the implementation record and plan.

Recommended first milestone: improve the helmet, shoulder/chest forms and cloak
at the current resolution, then prove a finer helmet/hand region before expanding
detail across the whole character.

## Execution decisions — October 3, 2026

- Reused the existing detail baseline and metadata inventory: current source hashes matched the metadata inventory, whose voxel hash matched the captured baseline.
- Source refinement remains below the original geometry cap: 40,984 triangles and 149 meshes. The shield dome was also oriented toward its front boss, with straps attached to the concave reverse.
- Aligned parent/child pitches remain 0.06/0.03. Compact uses 16,886 cells; detailed uses 17,629. Quality is selected once per mount and retained through resize. Refinement resamples all crossing surfaces and replaces whole parents.
- Material votes account for coverage, while trims require a local centerline intersection. Gold covers about 2.4% of sampled face area, instead of claiming any cell touched by an ornament.
- The baseline profiler attributed most startup preparation to source sampling. The browser now loads one deterministic AVX2 field; regeneration is `npm run fields:agamemnon`. Deliveries total 609,034 bytes, under the explicit per-profile and combined caps. Source-to-delivery equality is tested.
- Cube faces retain their own lighting. Stable per-instance wear and neutral rim/fill lights supply the additional form cues; sampled-normal shading was not needed for this pass.
- Named helmet, hand and shield inspection controls address the baseline's clipped maximum-zoom helmet. Reset returns to the full figure and retains construction. Instructions occupy a separate footer after independent review found phone overlap.
- The implementation stays in BRONZE. FIELD Gate A, home-page Gate B, and explicit renderer cleanup remain separate decisions. Physical-phone drag feel and screen-reader experience remain outside automated verification.
