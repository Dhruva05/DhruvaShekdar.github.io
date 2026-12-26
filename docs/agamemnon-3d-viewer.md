# Interactive Agamemnon sculpture

## Final integration — October 10, 2026

The continuous-mesh Agamemnon sculpture reconstruction has been fully integrated
and promoted to the root route (`/`). FIELD has been retired. The development route
`/agamemnon/` is retained with `robots: { index: false, follow: false }`.

The viewer loads the accepted Bronze delivery from `public/agamemnon/` via
`manifest.json`, supporting both compact (42,658 triangles, 2.36 MB transfer) and
detailed (86,477 triangles, 6.20 MB transfer) profiles with 8 material draws and
3 WebP atlases. The original pixelated poster remains the native loading,
no-JavaScript and failed-WebGL fallback. Complete details and evidence are pinned
in [the active plan](../plan.md) and review packets in `audit-artifacts/agamemnon-realism/reviews/`.

A delivery's `reference.camera` now supplies the exact opening/reset position,
target and vertical field of view. Its 2:3 source frame is contain-fitted to the
same rectangle as the poster, and clipped to that rectangle in both PBR and
halftone rendering. The halftone pass composes its offscreen sampling crop with
the fitted camera view and restores the camera projection after rendering.

“Full figure” fits the complete mesh bounds, including inferred feet and crest.
The helmet, hand and shield controls fit their inspection regions. Home or
Reset restores the original reference crop. All modes retain manual orbit and
zoom. Full figure changes the camera; it is separate from the cumulative
surface-discovery work still pending in O4. Geometry is currently fully visible.

Diagnostic `?finish=pbr` shows the mesh without halftone. `?finish=reference`
screens the canonical **2D illustration** to calibrate the dot treatment; it
does not show the reconstructed model or prove its fidelity. Camera contract
checks using a synthetic reference manifest likewise prove runtime behavior,
not sculpture realism. Normal delivery checks validate whichever manifest the
content selects; fixture tests independently validate the fixture assets.

## Historical October 1 baseline

On October 1, 2026, the user requested a 3D character they could move and look
around instead of the bouncing portrait, then selected a pixelated form that
builds as they go around it. BRONZE at `/field/bronze/` uses an original
stylized sculpture with real front, side and rear geometry. It follows
the supplied mood references with blackened armor, a shadowed helmet, a dark
cape and narrow gold detailing. It is not a reconstruction of a film character
or a supplied scanned model. FIELD retains the keyboard specimen; the published
Automata home page remains at `/`.

The October 3 enhancement is documented in [enhanced pixelation](agamemnon-enhanced-pixelation.md). The counts and evidence below preserve the original October 1 implementation baseline.

## Implementation

`agamemnon-3d-model.ts` builds a curved closed helmet, sculpted cuirass, attached
limbs, a folded cape with lining, a domed shield with rear straps, and a lowered
leaf-blade sword. The deterministic model contains 41,376 triangles, 119 meshes
and seven shared materials. It requires no external model, texture, HDR map or
remote resource. Its source geometry is covered by finite-buffer, volume,
determinism and geometry-budget tests.

The solid geometry supplies a template for a bounded voxel surface. The live
viewer draws small shaded cubes, beginning with front-facing fragments. Orbiting
reveals the surfaces encountered from each new angle; those fragments remain
built when returning to earlier angles. There is no timed build or idle motion.
The surface contains 11,344 cubes at a 0.06-unit pitch, drawn through seven
instanced materials. Gold occupies 891 cells (7.9%); armor and cloak dominate
the remainder. Only newly discovered instance matrices upload. A complete
horizontal orbit discovers every cell, including surfaces with vertical normals.

The viewer and Three.js load through a client-side dynamic import when BRONZE
is selected. Dragging orbits the camera through 360 degrees; scroll or pinch
zooms within bounds. Arrow keys rotate and reveal, plus/minus zoom, and Home or
the reset button restores the fitted opening camera while retaining the built
sculpture. Rendering responds to view or viewport changes. The darker
painter-derived portrait remains the native loading and unavailable-view
fallback.

The previous [dark portrait refinement](agamemnon-dark-refinement.md) and
[portrait animation](agamemnon-animation.md) records preserve their own evidence.
Their animation-loop timing results do not verify this demand-rendered viewer.

## Verification

The existing composition audit is reused for four-width layout, contrast, FIELD
buffer caching and browser history. `agamemnon-3d-audit.mjs` adds orbit camera,
zoom, idle render-counter, WebGL failure and resource-lifecycle checks because
the halftone audit's 2D painter and animation clock do not observe these states.

- `npm test`: 404 tests in 30 files pass. Full ESLint and strict TypeScript pass.
- Normal and GitHub Pages static exports pass in an isolated snapshot. All 159
  source, configuration and delivery-asset hashes match before and after both
  builds; [manifest and logs](../audit-artifacts/odyssey/agamemnon-pixel-3d-builds/source-manifest.json).
- [Dev composition](../audit-artifacts/odyssey/agamemnon-pixel-3d-dev-composition/report.json)
  and [Pages composition](../audit-artifacts/odyssey/agamemnon-pixel-3d-export-composition/report.json)
  pass at 320, 390, 768 and 1440 px. Horizontal overflow and stage/prose overlap
  are zero; captions, keyboard focus and text contrast pass. FIELD's binary
  loads zero times at initial BRONZE and once after switching, then stays cached.
- [Dev interaction/lifecycle evidence](../audit-artifacts/odyssey/agamemnon-pixel-3d-dev/report.json)
  verifies mouse/touch orbit, wheel/pinch zoom, keyboard controls, reset,
  reduced-motion manual interaction, real offscreen and native minimized-window
  gates, no-JavaScript/unavailable-WebGL fallbacks, and actual context loss with
  recovery. Retirement deletes all 11 observed geometry/instance buffers and
  14 VAOs. Driver memory itself is not measured.
- The [Pages interaction audit](../audit-artifacts/odyssey/agamemnon-pixel-3d-export/report.json)
  passes all 104 viewport checks and eight fallback runs. Its native-window
  restore phase needed a focused retry, recorded separately; earlier attempts
  retain their timeout/transport diagnostics.
- The [focused Pages native-window retry](../audit-artifacts/odyssey/agamemnon-pixel-3d-export-native-visibility-v2/report.json)
  is complete with no failures or unverified states. Native hidden, restore and
  offscreen gates preserve camera/construction and suspend rendering. It uses
  the same hashed export via a quiet Node HTTP/1.1 server after the earlier
  Python server recorded two connection resets; those diagnostics are retained.
- Front, side and back observations grow from 5,239 to 8,290 to 11,024 cells
  (46.18%, 73.08%, 97.18%). The initial camera adds cells beyond the helper's
  straight-front seed. Idle and repeated angles change neither construction
  nor camera; camera reset retains construction, and a fresh BRONZE mount starts
  with the initial 5,239 cells.
- [Cold export network evidence](../audit-artifacts/odyssey/agamemnon-pixel-3d-builds/lazy-network.json)
  records zero 3D chunks on `/` and FIELD, and all three only on BRONZE. The
  [lazy chunks](../audit-artifacts/odyssey/agamemnon-pixel-3d-builds/lazy-chunks.json)
  total 603,337 raw bytes / 153,528 gzip bytes. No extra public asset or remote
  model is introduced.
- The published home page passes its [four-width visual regression](../audit-artifacts/odyssey/agamemnon-3d-home-regression/report.json).

Earlier solid-view readiness and headful audit failures remain in their original
directories. The Box3 interoperability and StrictMode reused-canvas context-loss
defects were corrected before pixel evidence; the camera tests cover the real
Three.js Box3 input. Native visibility uses an isolated Chrome profile with
`noDefaults: true` and real window minimization, rather than overriding
`document.hidden`.

This is a stylized original sculpture. The supplied photographs guide its mood;
they are not shipped or converted into a scanned actor/model. The flat dark
portrait remains the unavailable-view fallback. The wider multi-project FIELD
rollout and published home-page switch remain outside this user-requested scene.

The [peer rendered review](../audit-artifacts/odyssey/agamemnon-pixel-3d-rendered-review.md)
found no blocking clipping or control-placement problem. It was performed by
the audit author, who did not author the product; it is explicitly not a blind
review. Optional refinements are stronger build discoverability, larger
instruction type and stronger side/rear shape cues. Physical-phone drag feel and
a screen-reader user's experience are not established by these automated checks.
