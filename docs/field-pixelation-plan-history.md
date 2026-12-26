# Superseded FIELD and pixelation plan — historical record

Archived on 3 October 2026. The active direction is [Agamemnon realism](../plan.md).
The requirements and gates below describe earlier work; they are not current
implementation instructions. Historical decision entries are retained. Relative
Markdown links were adjusted for this archive location.

# Field of view: the page as a sensor

Status: proposal, 27 September 2026. Nothing is implemented. It combines
directions 1 and 2 from the redesign discussion: the page itself becomes what a
perception system sees, and each linked entity shows an artifact from Dhruva's
real work instead of a myth.

## Why the current page feels familiar

The home page started as a measured recreation of lanceyan.com
(`docs/lanceyan-recreation.md`), and the Automata work kept that layout on purpose.

| Reference signature | Current page | This plan |
| --- | --- | --- |
| 65/35 split, hairline divider, framed portrait panel on the right | Kept, matched to within 1 px | Removed. One unframed field; the data sits beside the words and threads between their lines |
| Classical figure in a cobalt halftone screen | Kept, with Greek myths | Removed. Point clouds, video frames, and documents from Dhruva's work; no regular dot lattice |
| Numbered "01 / 04 →" control beside the name | Kept | Removed. The entity words are the controls, and an attract mode reads the paragraph |
| Libre Baskerville name | Kept | Changed (decision 8; separable) |

Carried over: the prose and its entity links and marks, the white ground, cobalt
as the data ink, the perception-overlay language (scan, box, structure, label,
track, release), the honesty constraint, and every lifecycle and accessibility
rule the Automata work verified.

## Decisions

Defaults chosen under the user's standing "use best judgment". Each is one line
to reverse unless noted.

1. **Composition.** There is no panel. At 1024 px and wider, an artifact stage
   sits to the right of the prose column. Below 1024 px it sits under the prose.
   Nothing frames it: no border, no divider, no rail, no counter.
2. **v1 artifacts.** WATonomous (idle), Mini-DLSS, and FDA-Gemini Benchmark.
   Ford, Critical ML Lab, and Tesla are v2 because their work is likely
   confidential or abstract, and they need the user's say on what can be shown.
   Waterloo has no artifact.
   - This corrects the earlier chat examples: a street LiDAR sweep for
     WATonomous and a vehicle path for Ford don't match the roles in
     `portfolio.ts`. Each artifact below follows the recorded role.
3. **Point language.** Everything is drawn as points. Nothing is a regular
   halftone screen.
   - Depth cues come from point size and ink: near points are larger and darker.
   - Colours: cobalt for data, graphite hairlines for structure, IBM Plex Mono
     for labels. No cyan or magenta print accents.
4. **Motion.** Each entity runs a 12 s loop: lock, ping, structure, label,
   track, release.
   - A one-time boot sweep on page load detects every linked entity.
   - Switching between entities uses the ping wavefront: the new artifact is
     revealed and the old one erased as the ring passes. There is no point morph
     and no lattice blend.
5. **Switching.**
   - At 1024 px and wider, hovering an entity for 150 ms (fine pointer only) or
     giving it keyboard focus (`:focus-visible`) tracks it.
   - Until the visitor interacts, an attract mode advances one entity per loop
     in reading order. The first hover or focus hands control to the visitor
     and stops attract for the session.
   - Touch layouts use attract mode only. Links always navigate normally.
6. **Accessibility.**
   - The canvas is decorative.
   - One visually hidden description holds the current artifact's alt text. It
     updates without announcing, and there are no live-region announcements.
   - A pause control is present whenever motion runs (WCAG 2.2.2).
   - Reduced motion shows the idle artifact as a still, with no boot sweep and
     no attract. Hover and focus still switch artifacts, instantly.
   - A text mask keeps every line of text on clean white, and an audit checks it.
7. **Honesty.**
   - Every artifact declares where its data came from, and shows that as a
     second label line and in its alt text.
   - Overlays show no numbers or metrics. The Automata rule and its ban regex
     carry over.
   - No proprietary data. Simulated data is labelled as simulated.
8. **Type (separable).** The name moves from Libre Baskerville to Instrument
   Sans 600 on the home page only. Case-study pages are unchanged. Reverting is
   one CSS token.
9. **Rollout.** Build on a hidden, noindexed `/field` route. The home page
   switches over only after the user approves a side-by-side comparison with the
   current page (gate B).
10. **Delivery.**
    - Point sets are precomputed by deterministic scripts and committed as
      compact binary buffers, so nothing samples images at runtime.
    - No new runtime dependencies. WebGL2, if the spike chooses it, is a
      browser API rather than a library.
11. **Deep link.** `?track=<artifact-id>` selects the starting artifact. Audits
    use it in place of the removed counter, and it gives shareable links.

## Composition

`FO0` finalises these values. `FG0b` renders them for gate A.

| Region | 1024 px and wider | Below 1024 px |
| --- | --- | --- |
| Prose column | Starts `clamp(2rem, 7vw, 7.5rem)` from the left; width `min(34rem, 42vw)` | Current mobile padding |
| Stage (fit box, never drawn) | From column end + `clamp(2rem, 5vw, 5rem)` to 4 vw from the right edge; `12svh` top and bottom margins | Full width minus 1 rem; height `clamp(360px, 56svh, 620px)`; directly below the socials |
| Focal anchor | The artifact centres vertically on the tracked entity's line where the stage allows, so it sits beside its word | Stage centre |
| Bleed | Up to 25% of stage density may extend under the prose; the mask keeps text clean | Same, upward into the last paragraph |
| Pause control | DOM button at the stage's bottom-right, mono "pause" or "play" with an icon | Same |

- **Canvas.** One transparent `<canvas>`, absolutely positioned over `<main>`,
  behind the content, with `pointer-events: none`.
- **Text mask.** After drawing points, the painter clears padded rects around
  every text line fragment and inline mark. The padding is 0.25 em horizontal
  and 0.2 em vertical.
  - Rects come from `Range.getClientRects()` over text nodes in elements marked
    `.field-text`.
  - They are recomputed only on resize, zoom, or `document.fonts.ready`.
- **Entity bracket.** Four corner brackets sit 3 px outside the entity's text
  rect: 6 px arms, 1 px cobalt stroke. The arms run into the leading and the
  inter-word space, never across neighbouring glyphs. A wrapped entity gets a
  bracket on each line fragment.
- **Artifact label.** Two lines of mono (10 px at 1024 px and wider, 9 px
  below), in graphite with 0.08 em tracking, at the focal box's top-left and
  clamped inside the stage.
  - Line 1 is the artifact, for example `KEYBOARD · POSE`.
  - Line 2 is provenance, for example `SIMULATED DEPTH SCAN`.

## Sensing sequence

This is a pure function of elapsed time (`field-timeline.ts`), forked from
`perception-timeline.ts`.

Boot runs once per page load, and never under reduced motion. From 0 to 1.6 s a
horizontal scanline sweeps the page from top to bottom; the mask means it shows
only in the margins and leading. As it crosses each registered entity, that
entity's bracket blinks once for 0.3 s. Then the first loop starts on the idle
or deep-linked entity.

| Beat | Time (s) | What draws |
| --- | --- | --- |
| Lock | 0.0–0.8 | Brackets ease onto the entity's word from 6 px outside |
| Ping | 0.8–2.2 | A ring expands from the bracket centre to the stage's far corner. Points behind the wavefront go to full ink, points ahead stay at `DIM_INK`, and the previous artifact's points are erased as the ring passes |
| Structure | 2.2–3.8 | The artifact's primitives draw in order (see Artifacts) |
| Label | 3.8–4.4 | Line 1 types in, then line 2 |
| Track | 4.4–10.0 | The camera drifts on a periodic path; 2D boxes wobble by at most 1.5 px; one re-detect flicker at 7 s |
| Release | 10.0–12.0 | The overlay fades over 10–11.2 s, then points dim to `DIM_INK` by 12 s. The bracket stays until the next lock |

- **Camera.** Yaw follows `A · sin(2πt / 12)`, so the loop seam is continuous.
  Pitch is fixed and always oblique, so no surface ever reads as a flat lattice.
- **Still pose.** Used under reduced motion and for an artifact summoned while
  paused. It is the fully drawn track pose at yaw 0, with no ping.
- **Pause.** Freezes the current frame, as the Automata canvas does.
- **Flashing.** Nothing flashes more than three times a second, and each entity
  blinks at most once during boot.

## Artifacts (v1)

| Entity | Artifact | Provenance label | Data source |
| --- | --- | --- | --- |
| WATonomous (idle) | Depth scan of a keyboard on a desk | `SIMULATED DEPTH SCAN` | Generated: a virtual RGB-D camera ray-cast against a keyboard model. Replaced by a real capture if the user supplies one they may publish |
| Mini-DLSS | Five-frame low-res window resolving into the model's prediction | `VALIDATION FRAMES` | Project output already published on the site: `comparison-10s.mp4` and the four-panel stills (LR input, bicubic, temporal SR, HR target; 448 px per panel) |
| FDA-Gemini Benchmark | Drug-label schematic with a citation and a qualifier | `SCHEMATIC` | Generated layout with greeked lines and no real label text. Upgraded to a real benchmark item (question and cited span) if the user supplies one |

**WATonomous, `KEYBOARD · POSE`.** This matches the role: YOLO keyboard
detection and 3D pose from RGB-D for a humanoid's autonomous keyboard
interaction.

- The keyboard model is a base slab plus key caps at the standard 19.05 mm
  pitch in ANSI-like rows, on a desk plane.
- The simulated sensor adds range-dependent noise and drops returns at grazing
  angles and depth edges, so it looks like a depth camera, not a mesh.
- Primitives, drawn in order:
  1. A screen-space detection box, recomputed per frame from the projected
     cuboid.
  2. A 3D cuboid around the keyboard.
  3. Pose axes at its centre.
  4. One target key's points brighten, with its own small box.

**Mini-DLSS, `MINI-DLSS · RECONSTRUCT`.**

- Five consecutive LR frames are extracted from `comparison-10s.mp4` (local
  `ffmpeg`, cropped to the LR panel). They are sampled at their native LR
  resolution, one coarse point per LR pixel, and stacked in depth.
- The centre frame's temporal SR prediction becomes a dense blue-noise stipple
  weighted by darkness.
- Primitives: hairline frames around each LR plane in order, then converging
  lines from the planes to the output plane, then the output plane brightens.
- Fallback: if the video doesn't contain the LR panel, the neighbour planes are
  drawn as outlines only, and the alt text says only the centre frame is shown.

**FDA-Gemini, `FDA LABEL · CITATION`.**

- The page layout follows a drug label's section structure. Headings are dense
  point rows, and body text is greeked word runs.
- Primitives, drawn in order:
  1. A box around a short question row above the document.
  2. A link line to a citation box around one dosage span.
  3. A second box around a warning qualifier span.

Draft alt text; `FO1` finalises it. Digits are banned, so "three-dimensional"
is spelled out:

- **WATonomous:** "Simulated depth scan of a computer keyboard on a desk, drawn
  in cobalt points, while a stylised detection box, three-dimensional box, and
  pose axes lock onto it"
- **Mini-DLSS:** "Five low-resolution frames from the Mini-DLSS validation set,
  stacked in depth as coarse points and resolving into the model's
  high-resolution prediction as fine points"
- **FDA-Gemini:** "Schematic of an FDA drug label drawn as rows of points, with
  a stylised citation box linking a question to a dosage passage and a second
  box on a warning qualifier"

**v2, after user input:**

| Entity | Candidate artifact | Provenance |
| --- | --- | --- |
| Ford | Diagram of the on-device voice pipeline: a synthetic waveform splits into online and embedded streams, runs down the fallback ladder, and ends in a typed tool call. Illustrates only what the resume already states | Diagram |
| Critical ML Lab | Model-adaptation view | Needs real experiment data, or the user's OK for an illustration |
| Tesla | Offline-first scan-and-verify of a generic code, not a real Tesla label | Diagram |

## Rendering

- **Point buffers.** Each artifact is one `.bin` file in `public/fields/`:
  - a header: magic, version, count, bounds
  - per point: Uint16 x, y, z; Uint8 ink; Uint8 group
  - points stored in progressive blue-noise order, so any prefix is an even
    subsample; mobile draws a prefix
  - annotation primitives live in `src/content/field.ts`, in artifact space
- **Backend.** The `FG0a` spike chooses Canvas2D with batched fills or WebGL2
  with `gl.POINTS`. WebGL2 needs a Canvas2D fallback only if the spike shows
  Canvas2D can't meet the budget.
- **Per frame.**
  1. Project into a preallocated `Float32Array` (no per-frame allocation).
  2. Draw the points.
  3. Clear the mask rects.
  4. Draw the ping ring, brackets, primitives, and labels.
- **Loading.**
  - The idle buffer and its poster load first; the buffer is preloaded
    base-path-aware.
  - The other buffers prefetch during idle time after the first paint, or on
    the first hover.
- **Fallback.** A poster WebP of the idle artifact's still sits in the stage
  before JavaScript loads and whenever the canvas fails, as the Automata
  fallback image does today. Posters are captured from the real painter's still
  frame, so they match.
- **Lifecycle.** Reuses `portrait-playback.ts` (frame delta, frame deadline,
  playback state) and every Automata gate: hidden tab, offscreen stage, reduced
  motion, pause, context loss, and fonts.
- **Audit observables.** `data-artifact`, `data-beat`, `data-elapsed`,
  `data-motion`, `data-ready`, `data-points`, `data-mask-rects`, and
  `data-tracked-entity`.

## Budgets and acceptance gates

| Area | Budget or gate |
| --- | --- |
| Points | ≤ 12k per artifact at 1024 px and wider, ≤ 6k below (a prefix); `FG0a` confirms or lowers these |
| Buffers | ≤ 100 KiB each, ≤ 320 KiB for v1 |
| Posters | ≤ 60 KiB each, two editions |
| Requests before the first advance or interaction | Idle buffer and poster only |
| Frame pacing, no screenshots, per artifact | 30 fps target: median gap 30–37 ms, 0 gaps over 50 ms, 0 long tasks at 1440×900 and 390×844; 0 long tasks with 4× CPU throttle at 390 |
| Per-frame work | Median ≤ 6 ms at 1440, without throttle |
| First-load JS for `/` | ≤ current 123 kB + 10 kB until cleanup, ≤ 123 kB after `FG9` |
| Text mask | At 6 checkpoints per artifact, every canvas pixel under every text rect has alpha 0, at 100% and 200% zoom |
| Brackets | Within 2 px of the entity's rects, during both boot and lock |
| Layout | Four-width audit on dev and on the base-path export: 0 overflow, 0 console errors, 0 failed requests |
| Lighthouse (local export) | Accessibility 100; performance ≥ current (98 desktop, 79 mobile); LCP element recorded |
| Honesty | Labels and alt text pass the metric ban; every artifact has provenance; simulated and schematic artifacts say so |

## Tasks

Owners follow the Automata split: [OPUS 5.5] handles content, pure maths, specs,
and review; [GPT-6] handles rendering, generators, CSS, audits, and
verification. The `FO`/`FG` prefixes keep these IDs apart from the Automata
`O`/`G` tasks.

| ID | Owner | Task | Depends on | Done when |
| --- | --- | --- | --- | --- |
| FO0 | [OPUS 5.5] | Composition spec: region geometry, mask padding, bracket and label geometry, palette and type tokens | — | This plan's Composition section is final |
| FG0a | [GPT-6] | Rendering spike on a throwaway `/field-spike` route: Canvas2D and WebGL2 with 6k, 12k, and 24k projected points plus about 40 mask clears, full viewport at DPR 2, at 1440×900 and 390×844, with 1× and 4× CPU throttle | — | Report in `audit-artifacts/field/fg0a-spike/`; backend and point budgets in the decision log; spike route deleted |
| FG0b | [GPT-6] | Still mock: minimal keyboard generator and the static composition (mask, bracket, labels) at 320, 390, 768, and 1440 | FO0, FG0a | Four screenshots handed to the user |
| Gate A | User | Approve the composition or redirect it | FG0b | Logged |
| FO1 | [OPUS 5.5] | Content model in `src/content/field.ts`: `FieldArtifact`, provenance, primitives, the entity `artifact?` field in `home.ts`, v1 copy, `FIELD_IDLE_ARTIFACT` | Gate A | Contract and honesty tests pass: one entity per artifact, attract order equals prose order, provenance rules, existing `source` for project output |
| FO2 | [OPUS 5.5] | `field-timeline.ts`: boot, beats, radial ping ink, primitive sequencing, two-line typing, jitter, periodic camera, still pose | Gate A | Tests cover beat boundaries, ping monotonicity and reach, wavefront handover, seam continuity, reduced motion |
| FO3 | [OPUS 5.5] | `field-projection.ts`: stage fit with focal anchor, perspective projection with depth cue, cuboid and axes edges | Gate A | Tests show all points stay inside the stage across 48 camera phases, depth cue is monotone, camera is periodic |
| FO4 | [OPUS 5.5] | `text-mask.ts`: pad, merge, and clip line rects; bracket geometry per fragment | Gate A | Tests cover merge, clip, wrapped entities, and arms staying inside the leading |
| FO5 | [OPUS 5.5] | `track-intent.ts`, forked from `scene-intent.ts`: hover and focus at 1024 px and wider, attract in reading order until the first interaction, pause, reduced motion, `?track=` initial state | Gate A | Tests for sweep, latch, hand-over, touch, pause, reduced motion, unregistered entities |
| FO6 | [OPUS 5.5] | Generator specs in `src/content/field-specs/*.json`: keyboard geometry and sensor pose, Mini-DLSS crop boxes and frame times, FDA section layout and span targets | Gate A | `FG2` consumes them unchanged |
| FG1 | [GPT-6] | `point-buffer.ts`: format, decoder, validation | FO1 | Round-trip and corrupt-input tests pass; budget test in `field.test.ts` |
| FG2 | [GPT-6] | `scripts/fields/*.mjs` and `npm run fields:build`: three generators plus poster capture, deterministic seeds, outputs committed | FO6, FG1 | Rerun is byte-identical; every primitive encloses ≥ 98% of its target group's points; budgets pass |
| FG3 | [GPT-6] | `field-paint.ts` on the chosen backend | FO2, FO3, FO4, FG1 | Beat checkpoint captures for all three artifacts |
| FG4 | [GPT-6] | `field-canvas.tsx`: lifecycle, lazy buffers, ping handover, mask recompute, `?track=` | FG3, FO5 | Adapted lifecycle pass is 100% with nothing unverified |
| FG5 | [GPT-6] | `/field` route (noindex, not in the sitemap), `field-home.tsx`, CSS, pause control, poster fallback, type token | FO0, FO1, FG4 | Four-width audit passes on dev |
| FG6 | [GPT-6] | `scripts/field-audit.mjs` with mask, bracket, beat, interaction, and request modes; the pacing and lifecycle harness pointed at `.field-canvas` | FG5 | Every mode runs against dev |
| FG7 | [GPT-6] | Full verification against every gate in the budgets table, on dev and on the base-path export; both builds in a temp copy | FG6 | All green; evidence in `audit-artifacts/field/` |
| FO7 | Reviewer who implemented no F task | Independent review against this plan; README "Home Page Visuals" rewrite | FG7 | Review cites captures; failures return to the owning task |
| Gate B | User | Side-by-side of `/field` and the current home; approve the switch-over | FO7 | Logged |
| FG8 | [GPT-6] | Switch-over: `/` renders the field page, `/field` is removed, tests and audits retargeted | Gate B | Suite, builds, and audits green |
| FG9 | [GPT-6] | Cleanup, only after explicit user confirmation. Remove the Automata and portrait renderer and content, and the myth editions, including the Automata G10 list | FG8 and confirmation | Suite green; bytes removed recorded |
| FO8, FG10 | Both | v2: Ford, Critical ML Lab, Tesla | FG8 and user inputs | Same gates as v1 |

Order:

```
A  FO0 ∥ FG0a → FG0b → Gate A
B  FO1–FO6 ∥ FG1 → FG2
C  FG3 → FG4 → FG5 → FG6 → FG7
D  FO7 → Gate B → FG8 → FG9 (after confirmation)
E  FO8 → FG10
```

## Handoff contracts

- **FO2 → FG3.** `evaluateField(artifact, t, geometry)` returns plain data:
  beat, ping origin and radius, per-primitive progress, typed label lines,
  overlay alpha, jitter, and camera parameters. The painter never re-derives
  timing.
- **FO3 → FG3.** `projectPoints(buffer, camera, fit, out)` writes into a
  caller-owned `Float32Array`.
- **FO4 → FG4.** `maskRects(lineRects, padding, canvasRect)` is pure. The
  canvas collects DOM rects only on layout changes.
- **FO5 → FG4, FG5.** The reducer is the only switching logic. Components add
  no timers beyond scheduling its `wakeAt`.

## File ownership

| Path | Owner |
| --- | --- |
| `src/content/field.ts`, `field.test.ts`, `field-specs/**`; the entity `artifact?` field in `home.ts` | [OPUS 5.5] |
| `src/components/home/field/{field-timeline,field-projection,text-mask,track-intent}.ts` and their tests | [OPUS 5.5] |
| `src/components/home/field/{point-buffer,field-paint}.ts`, `field-canvas.tsx`, `field-home.tsx` | [GPT-6] |
| `src/app/field/**`, the `field-*` block in `src/app/globals.css`, `scripts/fields/**`, `scripts/field-audit.mjs`, `public/fields/**` | [GPT-6] |
| `audit-artifacts/field/**` | [GPT-6] writes, [OPUS 5.5] reads |
| This plan's decision log | Append-only, both |

## Relation to the Automata work

- **G9** (Hephaestus and Pythia art) is on hold. It is cancelled if gate B
  approves the switch-over.
- **Automata O8** (independent review) is only needed if the user keeps the
  Automata home page.
- **Reused as-is:** `portrait-playback.ts`, the lifecycle and pacing audit
  harness, `visual-audit.mjs`, the honesty rules, and the hover and focus
  gating rules.
- **Forked, not edited:** `perception-timeline.ts` becomes `field-timeline.ts`,
  and `scene-intent.ts` becomes `track-intent.ts`. The live Automata page stays
  untouched until gate B.
- **Retired at FG9, with confirmation:** the halftone lattice renderer
  (`portrait-field.ts`, `field-transition.ts`, `perception-paint.ts`,
  `halftone-canvas.tsx`, `scene-intent.ts`), Automata and portrait content and
  tests, and all myth editions. The masters stay in ignored `docs/`.
- **Off-limits:** `src/components/home/mythic-animation/` remains out of scope.

## Risks

| Risk | Mitigation |
| --- | --- |
| The field makes text harder to read | Line-level mask, bleed capped at 25%, mask audit at 200% zoom |
| Visitors don't discover that the words are interactive | The boot sweep brackets every live entity; the link underline stays; attract mode shows every artifact |
| Phones drop frames | Spike-chosen backend, prefix LOD, DPR cap, 4× throttle gate, offscreen stop |
| Simulated artifacts read as real team data | Provenance line, alt text, and tests; user-supplied real data upgrades provenance |
| Keyboard keys read as a halftone grid | Pitch stays oblique; sensor noise and dropouts break regularity |
| The Mini-DLSS video lacks the LR panel | Outline-only neighbour planes, stated in the alt text |
| `ffmpeg` is a local tool, not a project dependency | Generator outputs are committed; CI never regenerates them |
| A half-built `/field` becomes public | Don't push to `main` while `/field` exists unless the user accepts a public preview |

## Inputs wanted from the user

None of these block v1; each default is noted.

- A real RGB-D capture of a keyboard from the WATonomous work (a `.ply` or
  `.pcd` file, or a depth PNG with intrinsics) that may be published. Default:
  simulated scan.
- One real FDA-Gemini benchmark item: a question and its cited span. Default:
  schematic.
- What may be shown for Ford, Critical ML Lab, and Tesla (v2).
- Approval or veto of decision 8, the name typeface.

## Decision log

- 2026-09-27 [OPUS 5.5]: Plan created at the user's request ("make a plan for 1
  and 2"). Decisions 1–11 were chosen as defaults. The v1 artifacts follow the
  roles recorded in `src/content/portfolio.ts`: humanoid keyboard perception for
  WATonomous, temporal super-resolution for Mini-DLSS, and grounded drug-label
  QA for FDA-Gemini. They replace the chat's earlier street-LiDAR and
  vehicle-path examples, which matched no role.
- 2026-09-28 [GPT-6], implementation started at the user's request:
  - FO0 is final for the Gate A mock. At 1440 × 900 the prose begins at
    x=100.8 with width 544 px; the stage begins at 716.8, is 665.6 px wide, and
    spans y=108–792. Phones retain 24 px prose gutters. The tablet prose keeps
    its 624 px outer cap. Stacked stages start 32 px after the socials, use 8 px
    side insets, and use the stated `clamp(360px, 56svh, 620px)` height.
  - The name is Instrument Sans 600, 28 px on phones and 32 px otherwise; prose
    remains Libre Baskerville, 16/28 px on phones and desktop, 18/31.5 px on
    tablets. These values are isolated in the new `field-*` CSS block.
  - Mask clarification: padding protects the point field and structure. The
    entity brackets may use the padding fringe 3 px outside the word, but final
    canvas alpha must still be zero inside every actual text/mark rectangle.
    A final clear after decorations enforces this. Marks bind to the first word
    so they cannot orphan onto a previous line; links otherwise wrap normally.
  - FG0b is a still specimen on hidden, noindexed `/field`; it needs no pause
    button because nothing animates. The temporary FPV1 buffer and preview
    components are separate from the gated FO1/FG1 production contracts.
  - The existing visual audit can measure overflow but cannot inspect this
    canvas's final alpha or mask rectangles. A small
    `scripts/field-preview-audit.mjs` supplies FG0b's four full-page/panel
    captures and final text-mask readback; this is not the full FG6 harness.
  - Gate A still requires the user's review of the completed screenshots before
    FO1–FO6 and the full animated renderer proceed. The live Automata home page
    and case-study layouts remain unchanged.
- 2026-09-28 [GPT-6], Gate A handoff:
  - FG0a recorded both backends at the planned point counts and viewports, then
    removed `/field-spike`. Canvas2D is provisional at 12k desktop, 6k below
    1024 px and DPR 2. Its standalone median work is 3.4 ms desktop and 2.3 ms
    mobile. Intermittent long RAF gaps remain unresolved on both backends; the
    strict production pacing gate has not passed. Evidence and the decision are
    in `audit-artifacts/field/fg0a-spike/`.
  - FG0b includes a deterministic ray-cast keyboard, the responsive still
    composition, independent text-mask readback and compact painter-derived
    fallback posters. The FPV1 buffer is 96,032 bytes. The 640/960 WebP editions
    are 25,142/50,934 bytes. This temporary format is not the FO1/FG1 contract.
  - Independent review prompted clearer stepped key tops, tablet ink-density
    adjustment and a fallback geometry repair. The final fallback retains all
    contact links; its poster is clipped to the stage. Tablet grain, mobile
    whitespace and annotation framing remain choices for the user to review.
  - Tests (369), lint, strict TypeScript, normal export and GitHub Pages export
    pass. Final four-width field/layout evidence is under
    `audit-artifacts/field/fg0b-{dev,export}-final*`; no-JS and invalid-keyboard
    fallbacks are checked at 390 and 768 px. Full motion and Lighthouse gates
    are later work, not claims of this still mock.
  - Four screenshots and the local production preview were handed to the user.
    `docs/field-composition.md` records the implementation, evidence and limits.
    Gate A approval was requested and remains pending. FO1–FO6 and subsequent
    animated integration wait for that decision, as this plan requires.
  - Export verification addendum: `fg0b-export-final` had a 320 px readiness
    timeout. A direct inspection succeeded; a fresh complete field and layout
    run passed at all four widths, including both fallback modes. Its final
    evidence is `fg0b-export-confirmation*`. The earlier failed report is kept;
    its cause is not established, and timeout diagnostics have been added.
- 2026-09-30 [GPT-6], Odyssey refinement resumed at the user's request:
  - The user first requested a plan and then asked to preserve implementation
    and record completed/remaining work. "Implement remaining" resumes the
    BRONZE refinement and verification of that recorded direction. The wider
    family and post-Gate-A production work are distinguished in
    `docs/odyssey-integration.md`.
  - FIELD is the default composition; BRONZE is an optional WATonomous view.
    `/field/bronze/` renders its palette in static HTML, including the no-JS
    fallback. Both preview routes are noindexed and stay outside the sitemap.
    Query overrides remain compatible after hydration.
  - BRONZE uses original broken engraving arcs, brass/parchment scan colors,
    copper focus accents and the existing Libre Baskerville font. It replaces
    the closed shield ring and CSS-filtered fallback with sparse geometry and
    native palette posters. FIELD retains its earlier type and palette.
  - View switching reuses the decoded buffer, preserves browser history state
    and responds to Back/Forward. This still has no continuous motion or palette
    transition. Both palettes share honest simulated-data labels and a
    color-neutral description.
  - Gate A remains the composition decision before FO1–FO6 and the full animated
    integration. Gate B and explicit cleanup confirmation remain unchanged.
  - Verification: 370 tests in 24 files, lint, strict TypeScript and both static
    exports pass. FIELD and BRONZE each pass four-width dev/base-path audits and
    eight fallback cases. Final evidence is under
    `audit-artifacts/field/odyssey-{dev,export}-{field,bronze}-v2/`. Keyboard
    switching/history reuse one binary request; text-mask intersections and
    overflow are zero. Static entry routes support their own no-JS posters.
  - Transparent posters are 31,828/58,288 bytes (FIELD) and 31,084/59,692 bytes
    (BRONZE), below 60 KiB each. The encoding is documented in generation
    reports. The previews are 118 kB first-load JS; `/` remains 123 kB.
  - Earlier failed dev/export reports are retained. Concurrent local export
    requests reset; full sequential audits passed with the same build. The
    cause of those connection resets is not established. Disabled-script and
    automatic-favicon diagnostics are explicitly classified in no-JS reports.
  - A fresh independent reviewer inspected rendered FIELD/BRONZE evidence and
    the reports without source context. No definite still visual defect was
    identified; faint mobile engraving remains a direction question. Findings
    and evidence limits are in `audit-artifacts/field/odyssey-review.md`.
    `docs/odyssey-integration.md` records completed work, screenshot links and
    the remaining gated tasks. The side-by-side is
    `audit-artifacts/field/odyssey-comparison.png`; Gate A is ready for review.
- 2026-09-30 [GPT-6], Agamemnon animation requested by the user:
  - The explicit request authorizes an original Agamemnon scene in the optional
    BRONZE view. This extension replaces that view's keyboard specimen while
    keeping FIELD's keyboard and the published Automata home page.
  - A fourteen-second whole-portrait loop, moving dot texture, light sweep and
    fine-pointer response reuse the bounded portrait painter. Native pause,
    reduced-motion, visibility, offscreen and failure gates accompany it.
    It does not claim articulated limbs or machine inference.
  - Original generated artwork and painter-derived WebP posters use base-path
    asset helpers; the source master stays outside `public/`. The published
    Automata scene registry is unchanged.
  - The independent rendered review prompted a tonal correction for the face
    and sculpted armor. Its findings and earlier capture attempts are retained.
    Current verification is recorded in `docs/agamemnon-animation.md`.
  - This separate mythic scene does not approve the multi-project sensor-field
    rollout, Gate B home-page switch or FG9 cleanup. Those decisions remain
    as recorded above.
  - Verification completed: 391 tests in 27 files, lint, strict TypeScript,
    normal export and GitHub Pages export pass. All 151 source/configuration/
    delivery-asset hashes match the isolated build snapshot. The existing home
    page passes the four-width visual and panel regression.
  - Final export BRONZE/FIELD composition, switching/history, fallback and panel
    checks pass at all four widths. All 39 animation lifecycle checks pass,
    including actual hidden-window behavior, first/partial preparation teardown
    and visible poster-to-canvas handoff. Four fresh first-navigation pacing runs
    record 33.3 ms median gaps, a maximum of 34.6 ms, and no initialization or
    animation long tasks. Earlier failed timing/server/tooling reports remain
    preserved; final evidence and independent review are linked in
    `docs/agamemnon-animation.md`.
- 2026-10-01 [GPT-6], darker Agamemnon requested by the user:
  - The supplied images guide the original character toward blackened armor,
    a closed shadowed helmet and dark cloak contrasted with sparse gold
    edges/facets. The pose, shield, sword and fourteen-second portrait motion
    remain. Reference frames are not delivered as site assets.
  - The original illustration was edited with built-in image generation.
    Its new master/prompt stay outside `public/`; compact opaque WebPs and
    fresh painter-derived fallback posters replace the four delivery assets.
    Prior assets and content are archived against their verified hashes.
  - Agamemnon's shadow ink is `[20,18,16]`, with the existing gold highlight
    and printed-area floor. Global exposure, layout, typography and the
    Automata registry are retained; the accessible description names the
    dark armor and shadowed helmet.
  - A 390 px startup task exceeded the cap by 2 ms on the darker artwork.
    The separate diagnostic identified dot-path construction, so preparation
    chunks now contain at most 512 cells. Ordered output, atomic publication
    and default synchronous rendering remain covered by existing tests.
    Earlier failed evidence is retained. Current implementation and final
    checks are recorded in `docs/agamemnon-dark-refinement.md`.
- 2026-10-01 [GPT-6], interactive 3D requested by the user:
  - Replace BRONZE's drifting portrait with an original volumetric sculpture in
    blackened armor, a dark cape and narrow gold detailing. No 3D asset was
    supplied; a stylized sculpture is the current implementation choice.
  - Allow full orbit by dragging, bounded scroll/pinch zoom, keyboard rotation
    and zoom, and a reset control. Render on demand with no automatic movement.
    Keep the dark native poster for loading, unavailable WebGL and no JavaScript.
  - Load Three.js and the sculpture only when BRONZE is selected. Preserve FIELD
    buffer caching, shareable URLs, history, keyboard focus and the published
    Automata home page.
  - Verify front, side and back geometry, four viewport fits, idle/hidden/
    offscreen render behavior, reduced-motion manual controls, fallback and
    teardown. Reuse the composition audit; a focused 3D audit is necessary
    because the existing halftone clock and 2D painter instrumentation cannot
    measure an orbit camera or WebGL resource cleanup.
  - Current implementation, measured evidence and remaining limitations belong
    in `docs/agamemnon-3d-viewer.md`. Earlier portrait evidence stays historical.
  - Further user steering selected a pixelated sculpture that builds while the
    user goes around it. The solid model becomes the volumetric template for
    small cubes; new orbit directions reveal additional surface fragments and
    retain previously revealed ones. Camera reset keeps the construction;
    leaving and re-entering BRONZE starts a new sculpture. Verify increasing
    front/side/back reveal coverage and no idle build in addition to controls.
  - Implemented: 11,344 real surface cubes through seven instanced materials,
    cumulative angle-based construction, mouse/touch/keyboard orbit and zoom,
    camera reset retaining construction, native progress and poster fallback.
    A new BRONZE mount begins a fresh sculpture. There is no automatic bounce
    or timed build; the viewer renders on demand and retires its GPU resources.
  - Verification: 404 tests in 30 files, ESLint, strict TypeScript, normal export
    and Pages export pass; all 159 source/configuration/delivery hashes match.
    Four-width dev/export composition and export interaction/fallback checks
    pass. Camera/build counts demonstrate increasing front/side/back coverage
    and no idle work. Cold network checks find no 3D chunks on `/` or FIELD.
    Current evidence and focused native-window verification are linked in
    `docs/agamemnon-3d-viewer.md`.
  - Optional polish recorded by peer rendered review: make construction more
    conspicuous, enlarge the small instructions, and add shape cues at the
    darkest side/rear angles. These are not blocking defects; physical-phone
    drag feel and screen-reader experience still require human evaluation.
- 2026-10-01, model detail planning requested by the user:
  - Added `docs/agamemnon-model-detail-plan.md`; planning only, with no model,
    rendering, dependency or public-asset changes.
  - Recommended sequence: improve the source helmet/anatomy/cloak/equipment;
    trial finer pixels in selected regions; preserve openings, material widths
    and cumulative discovery; then tune surface readability and inspection.
  - Candidate 0.06 parent / 0.03 child cells and compact/detailed cube budgets
    require measured validation. The plan keeps quality stable per mount and
    defers live LOD, with explicit geometry, visual, lifecycle and export checks.
- 2026-10-03 [GPT-6], enhanced pixelation executed at the user's request:
  - Executed `docs/agamemnon-model-detail-plan.md` in BRONZE. Source refinements
    add recessed helmet openings, overlapping armor, attached gripping hands,
    clasp-origin cloak folds, a concave shield reverse and detailed sword fittings.
    Geometry is 40,984 triangles and 149 meshes, within the original caps.
  - Selective 0.03-unit children replace whole 0.06-unit parents. Compact and
    detailed profiles contain 16,886/17,629 cells; material coverage keeps gold
    at about 2.4% of sampled face area. Quality stays fixed per mount and progress
    is area-weighted. Opening, crossing-surface, overlap and discovery tests pass.
  - Baseline profiling established runtime sampling as the dominant preparation
    cost. `npm run fields:agamemnon` precomputes validated AVX2 fields totalling
    609,034 bytes. Only the selected BRONZE buffer loads, base-path-aware; cached
    bytes do not retain discovery between mounts. Source/delivery equality is tested.
  - Added native helmet/hand/shield inspection controls, stable per-instance wear
    and neutral rim/fill lighting. Independent review found phone instruction and
    caption collisions; separate footer space and narrow-screen wrapping resolve
    them. The audit now measures both kinds of clearance.
  - The existing native-window harness used a hardcoded desktop viewport. It now
    runs each requested width. A focused cold network probe was needed because
    the composition harness counts only the existing keyboard buffer, not the
    new lazy sculpture deliveries and conditional 3D chunks.
  - 426 tests, lint, strict TypeScript, normal export and Pages export pass.
    Four-width detail, interaction/composition, fallback, home regression,
    native-window lifecycle and production timing evidence is recorded in
    `docs/agamemnon-enhanced-pixelation.md`. All 161 source/configuration/delivery
    hashes match the isolated build snapshot. Nine production timing runs have
    no interaction long tasks or idle renders; revisited angles upload no data.
  - No FIELD composition approval, home switch or renderer cleanup is implied.
    Physical-phone feel, screen-reader experience and perceived intermediate
    accumulation timing remain outside the automated/rendered evidence.
