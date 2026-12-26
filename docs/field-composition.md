# Field composition: Gate A handoff

The current Odyssey/BRONZE extension is recorded in
[Odyssey visual integration](odyssey-integration.md). The evidence below is the
preserved 28 September handoff.

28 September 2026. FO0, FG0a and FG0b have been implemented for composition
review. Gate A is awaiting the user's decision. This is a still prototype;
FO1–FO6, FG1–FG7, the animated artifacts, and the home-page switch are pending.

The local production preview is
<http://127.0.0.1:4331/DhruvaShekdar.github.io/field/> while its local server is
running. The development route is `/field/`. It is noindexed and excluded from
the sitemap. Nothing was committed, pushed, or deployed.

## Composition evidence

| Width | Full-page capture | Stage capture |
| --- | --- | --- |
| 320 | [Page](../audit-artifacts/field/fg0b-dev-final/field-320.png) | [Stage](../audit-artifacts/field/fg0b-dev-final/field-320-stage.png) |
| 390 | [Page](../audit-artifacts/field/fg0b-dev-final/field-390.png) | [Stage](../audit-artifacts/field/fg0b-dev-final/field-390-stage.png) |
| 768 | [Page](../audit-artifacts/field/fg0b-dev-final/field-768.png) | [Stage](../audit-artifacts/field/fg0b-dev-final/field-768-stage.png) |
| 1440 | [Page](../audit-artifacts/field/fg0b-dev-final/field-1440.png) | [Stage](../audit-artifacts/field/fg0b-dev-final/field-1440-stage.png) |

The page uses the existing typed prose and links, Instrument Sans for the name,
and an unframed stage. A simulated keyboard depth scan is painted as cobalt
points, with detection and pose annotations and a provenance label. All four
layouts have zero overflow, browser errors, failed requests, and final canvas
ink under independently measured text/mark rectangles. This checks the static
composition, not the later six-checkpoint, two-zoom animated acceptance gate.

The keyboard generator ray-casts an illustrative 61-key layout. Stepped caps
make the key tops and wide keys more distinct while retaining 19.05 mm pitch.
The tablet uses the six-thousand-point prefix, with point size adjusted to
preserve visual weight. Its texture is visibly coarser than desktop. Mobile
artifacts remain centred in the stage below the prose, as specified in the plan.

The [independent review](../audit-artifacts/field/fg0b-review.md) preserves three
passes. It reports improved keyboard recognition and readable copy. A fallback
poster that obscured tablet socials was fixed; the final independent inspection
sees all four contact links. The coarse tablet texture, mobile whitespace and
annotation framing remain visual-direction decisions for Gate A. The no-JS
fallback retains the tracked link underline but has no canvas-drawn brackets.

## Rendering spike and delivery

Canvas2D is the provisional backend, with at most 12,000 desktop points,
6,000 below 1024 px and DPR capped at two. The spike includes both Canvas2D and
WebGL2 at 6k, 12k and 24k, two viewports, and normal/four-times CPU conditions.
The throwaway `/field-spike` route has been deleted.

The standalone confirmation recorded median Canvas2D work of 3.4 ms on desktop
and 2.3 ms on mobile at the chosen counts. Intermittent roughly 270–330 ms RAF
gaps occurred across both backends; their cause remains unresolved. **Production
frame-pacing acceptance has not passed.** See the
[decision](../audit-artifacts/field/fg0a-spike/decision.json),
[matrix](../audit-artifacts/field/fg0a-spike/matrix.md), and
[standalone results](../audit-artifacts/field/fg0a-spike/confirmation.md).

The temporary FPV1 preview buffer is 96,032 bytes, with 12,000 points. Its SHA256
is `00afdaca3843bb31075bf3f70fb02fa769ddf4e9a907d08842d140e851e278a1`.
Repeated generation is byte-identical. Progressive ordering uses spatial
stratification, not a claim of exact blue-noise sampling. Production buffer and
sampling contracts remain post-Gate-A work.

The two painter-derived WebP posters are 25,142 and 50,934 bytes, below 60 KiB
each. No-JavaScript and invalid-keyboard fallbacks are captured at 390 and 768 px;
the poster keeps the stage width and is clipped to avoid covering the prose.

## Verification and scope

- 369 tests in 24 files pass; lint and strict TypeScript pass.
- Normal and `GITHUB_ACTIONS=true` production builds pass. `/field` first-load
  JavaScript is 117 kB; the existing home remains 123 kB.
- Four-width field and standard layout audits pass on dev and the final
  base-path export. Both fallback modes pass at 390 and 768 px.
- The build snapshot matches current `src/` and `public/fields/` hashes. Logs
  and its manifest are in `audit-artifacts/field/fg0b-builds/`.
- Final reports are `fg0b-dev-final/report.json`,
  `fg0b-dev-final-visual/report.json`, `fg0b-export-confirmation/report.json`, and
  `fg0b-export-confirmation-visual/report.json` under `audit-artifacts/field/`.
- The preceding `fg0b-export-final` run timed out waiting for readiness at
  320 px. A direct 320 px inspection and the fresh full confirmation both
  succeeded. That failed report remains preserved; its cause is not established.
  The audit now records readiness state and a screenshot on future timeouts.

New preview modules, content, generator, audit and delivery assets are isolated
from the existing renderer. CSS changes are confined to the appended field
block. The live `/`, case-study layouts and unrelated dirty work remain in
place. Gate B still requires explicit approval before replacing `/`; cleanup
has its own explicit confirmation requirement.

The full animation lifecycle, interaction reducer, other artifacts, Lighthouse
gates and final motion evidence are not claimed by this pre-Gate-A handoff.
