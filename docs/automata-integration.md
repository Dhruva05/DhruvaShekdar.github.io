# Automata v1 integration record

27 September 2026. This records the four-scene release in
[the implementation plan](automata-plan.md). Talos is the initial scene; the
cycle is Talos, Athena, Kourai, Lynceus. Ford, Critical ML Lab, WATonomous and
Mini-DLSS select those scenes respectively. Mobile selection uses the numbered
control. No commit, push or deployment was performed in this integration pass.

## Review changes

- Fixed a scene-transition compositing defect. Every scene change restarted
  the initial canvas fade, exposing the incoming fallback illustration over
  the 600 ms dot blend. The reveal now runs only on first load; a scene change
  keeps the existing canvas opaque. The regression audit reads CSS opacity
  before pausing or screenshotting.
- Refined Talos's right elbow and left knee anchors and Athena's crest anchor
  against their source images. Documented that covered joints are inferred,
  and that Athena's neck anchor denotes the neck base.
- Extended the existing audit scripts to cover every scene's mid-transition
  pause, scene selection while paused/reduced, composed frames, control
  wraparound, visible counter in the accessible name, and selection persistence
  after pointer and keyboard departure.
- Rewrote the README's home visuals and architecture descriptions to match the
  live renderer. Unrelated dirty-worktree changes and retired assets remain.

## Evidence

Paths below are relative to `audit-artifacts/automata/`. The application and
assets were copied into a fresh temporary checkout for both builds; the live
development server's build directory was not reused. Production browser passes
used `http://127.0.0.1:4327/DhruvaShekdar.github.io/`.

The copied source hashes are in `review-builds/source-manifest.json`.
`review-builds/final-verification-manifest.json` confirms the current application
still matches that snapshot and records the later audit-script hashes. These
hashes identify uncommitted source; no Git revision is claimed.

| Check | Observed result | Evidence |
| --- | --- | --- |
| Tests | 367 tests in 23 files pass | Terminal run; independent reviewer also ran the suite |
| Lint, types, whitespace | `npm run lint`, `npx tsc --noEmit`, `git diff --check` pass | Terminal runs |
| Local and Pages builds | Both pass; home route 12.4 kB, first load 123 kB | `review-builds/local.log`, `review-builds/pages.log` |
| Production layout | 320, 390, 768, 1440 px: no horizontal overflow, console errors or failed requests | `review-production-visual/report.json` |
| Perception across widths | All four scenes × eight checkpoints at all four widths pass; maximum lateness 66.638 ms | `review-perception/w{320,390,768,1440}/motion-report.json` (development server) |
| Composed transitions | All scenes targeting progress 0, 0.5, 1 (observed about 0.028, 0.528, 1); opacity 1 before pause; composed capture holds the sampled scene time | `review-held-transition/motion-report.json` |
| Composed loop boundary | Fully annotated track and frames on either side of 12 s, for all four scenes | `review-held-perception/motion-report.json` |
| Lifecycle | 52/52 checks, no unverified checks or browser errors | `review-production-lifecycle/lifecycle.json` |
| Interactions | Desktop hover/focus selection; mobile control-only behavior; all-scene cycle and wrap; zero hover/focus announcements, one per control activation | `review-latched-interactions/interaction-report.json` |
| Source annotations | All 54 landmarks land on their figures | `review-production-annotations/motion-report.json` and four annotation images |
| Pacing | Every scene: median 33.3 ms, p95 ≤35 ms, maximum ≤40.7 ms; no gaps over 50 ms or long tasks during the 15 s samples | `review-production-pacing/motion-report.json` |
| Lighthouse 13.4.0 | Desktop 98/100/100/100, LCP 1.1 s; mobile 79/100/100/100, LCP 5.4 s; both TBT 0 ms and CLS 0 | `review-lighthouse/{desktop,mobile}.report.json` and HTML reports |

The three narrow viewports emulate mobile/touch at device scale factor 1.
Desktop pacing ran alone, without screenshots, tests, builds, or other capture
passes. Initialization is reported separately and is not included in the
“no long tasks” statement.

Composed checkpoint captures use the page's real pause control once the desired
painted clock is reached, read the raw pixels, take the composed screenshot,
and then resume. Reports include the clock and CSS opacity before pause and the
clock after the screenshot. This avoids labelling a later screenshot as an
earlier midpoint or pre-reset frame. It demonstrates sampled composed states,
not every frame of uninterrupted motion.

## Independent inspection

An agent that did not implement or inspect the renderer reviewed the source
annotation images, all scene/viewport panels, perception loops, lifecycle stills,
and interaction reports. Its findings and supplements are preserved in
[the independent review](../audit-artifacts/automata/independent-review.md).
This integration record is written by the implementer and does not substitute
for that review.

The final supplement found no additional concrete visual defect. It confirms
that held composed captures straddle the loop reset and that explicit departure
records demonstrate at least 180 ms of selection persistence. It does not
certify unsampled continuous motion or physical-device coverage.

The original review identified landmark precision questions and missing mobile,
paused/reduced, interaction and composed-frame evidence. The follow-up captures
and annotation adjustments address those findings. The figures remain whole,
the caption rail stays clear, and the full labels are readable in the supplied
320 px captures. Covered joints cannot be independently measured through
drapery; these remain illustrative pose annotations.

## Remaining differences and scope

- A transition deliberately shows parts of two subjects while their cells
  blend. This follows the plan's radius/color interpolation; it is not an
  anatomical morph. The incoming caption changes at selection time.
- Simulated mobile first-load performance remains a limitation: Lighthouse
  performance 79 with LCP 5.4 s, versus desktop 98 with LCP 1.1 s. Accessibility,
  best practices and SEO each score 100. These are local simulations, not
  measurements of the hosted GitHub Pages site. Both JSON reports contain no
  runtime error, audit error or run warning.
- Browser evidence is Chrome at the stated widths. Real-device frame pacing,
  other browsers, high-density displays, actual screen-reader speech, and every
  frame between checkpoints were not verified.
- O9/G9 (Hephaestus and Pythia) remain the separate v2 release. G10's destructive
  legacy cleanup remains deferred until the plan's explicit user confirmation.

Earlier diagnostic evidence is retained, not overwritten. In
`review-transition-before/`, the old canvas fade causes the opacity gate to
fail. `review-lifecycle/` used an incorrect expected beat name (`label` rather
than the fully annotated `track`) and encountered a development chunk-load
error; the corrected production lifecycle run is the acceptance evidence.
`review-interactions/` and `review-annotations/` contain timeouts from preliminary
runs. The production reruns above completed. The first unheld composed captures
can finish after their filename's target time; use the `review-held-*` reports
for composed midpoint and reset timing.
