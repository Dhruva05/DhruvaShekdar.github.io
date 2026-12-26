---
name: reference-portfolio
description: Recreate, audit, or restore this portfolio against a reference website, screenshot set, or motion recording. Use when Codex must compare visual and animation fidelity, recover regressed interactions, or implement reference-driven website changes in this Next.js repository while preserving verified content, accessibility, performance, and GitHub Pages static export.
---

# Reference Portfolio Recreation

Use evidence from the reference and the current site to preserve the experience's
recognizable visual and motion qualities. Keep the implementation, content, and
branding original.

## Select the Task Mode

- **Audit:** Inspect and report differences. Do not edit unless the user also asks
  for changes.
- **Restore:** Inspect the current implementation and repository history to find
  the last known-good behavior. Recover the intended motion beats without blindly
  restoring a performance or accessibility regression.
- **Recreate:** Analyze the reference, choose an original implementation, make
  scoped changes, and verify perceptual fidelity.

If the only reference is a still image, describe only visible evidence. Do not
claim to know exact timing, easing, transitions, or interaction behavior.

## Establish Comparable Baselines

Before editing:

1. Inspect the repository, current implementation, relevant history, dirty
   worktree, and existing tests.
2. Open the reference and current site in a browser.
3. Capture both at the same viewport, theme, scroll position, content state, and
   interaction state.
4. For animation, capture matching temporal checkpoints such as initial state,
   one-quarter cycle, midpoint, three-quarter cycle, reset, hover, and pointer
   departure.
5. Record console errors, failed requests, overflow, layout shift, and visible
   loading behavior.

Use these default viewport pairs unless the request establishes different
targets:

- 320 × 568
- 390 × 844
- 768 × 1024
- 1440 × 900

Do not compare a mobile crop to a desktop composition or a loaded reference to
an initializing local page.

## Build a Fidelity Matrix

Create a compact matrix before choosing an implementation:

| Dimension | Reference evidence | Current evidence | Decision | Verification |
| --- | --- | --- | --- | --- |
| Layout and crop | Measured observation | Measured difference | match/adapt/omit | Screenshot or metric |
| Typography | Measured observation | Measured difference | match/adapt/omit | Screenshot or computed style |
| Artwork and texture | Measured observation | Measured difference | match/adapt/omit | Side-by-side crop |
| Motion and interaction | Measured observation | Measured difference | match/adapt/omit | Timed frames or recording |
| Responsive behavior | Measured observation | Measured difference | match/adapt/omit | Viewport matrix |
| Performance and access | Measured observation | Measured difference | match/adapt/omit | Trace or browser check |

Apply decisions consistently:

- **match:** Preserve a signature observable characteristic central to the
  reference experience.
- **adapt:** Preserve the perceptual effect while changing content, branding,
  implementation, or behavior for this portfolio.
- **omit:** Exclude a characteristic because it is unsupported by evidence,
  outside scope, inaccessible, too costly, or unsafe to reuse. State why.

Do not use "inspired by" as a substitute for identifying measurable differences.
Do not simplify a defining silhouette, texture, crop, or motion beat unless the
replacement is verified side by side.

## Perform Motion Forensics

Inspect moving references over time rather than judging one frame. Record:

- Subject silhouette and anatomical or structural completeness.
- Render layers, overlap order, masks, clipping, and compositing.
- Trajectory, velocity changes, acceleration, inertia, damping, and settling.
- Cycle duration, phase offsets, anticipation, follow-through, reset, and loop
  continuity.
- Input behavior, including whether input applies force, changes a target, or
  directly controls position.
- Texture stability, pixel or halftone treatment, scaling, and responsive crop.
- Reduced-motion, hidden-tab, offscreen, decode-error, and loading behavior.

For articulated subjects, confirm at multiple checkpoints that all required parts
remain present, joints stay connected, lengths remain stable, and layers do not
stretch or collapse. For pixel-treated motion, distinguish continuously changing
source frames from a still image translated behind a filter.

Choose the rendering paradigm after this analysis. Prefer the least expensive
method that reproduces the observed behavior, but verify perceptual equivalence
instead of assuming it. Preprocess expensive masks, particles, atlases, or frames
when runtime full-image analysis would block the main thread.

## Protect Asset Rights and Originality

Treat third-party reference images, video, audio, fonts, and source code as
analysis-only unless the user confirms permission to deploy them.

- Do not scrape or copy the reference site's source implementation.
- Do not hotlink reference assets.
- Do not ship downloaded third-party media merely because it is technically
  accessible.
- Use user-owned, licensed, public-domain, or newly created assets in the result.
- Preserve the user's content and identity rather than copying the reference's
  branding or claims.

When rights are uncertain, use the reference to describe composition, motion,
palette, and texture, then build an original asset that satisfies those measured
characteristics. Record intentional deviations in the fidelity matrix.

## Implement in Reviewable Increments

1. Fix the highest-impact fidelity gap first.
2. Preserve verified behavior and unrelated worktree changes.
3. Keep simulation, rendering, input, sizing, and configuration separable when
   animation is involved.
4. Preserve the repository's deployment contract and public-asset path handling.
5. Provide meaningful static or semantic fallbacks for non-DOM visuals.
6. Avoid per-frame React state, layout reads, full-canvas pixel scans, or
   allocations proportional to every source pixel.

After every meaningful visual or motion change:

1. Reopen or reload the live local page.
2. Capture the same viewport, state, and temporal checkpoints used in the
   baseline.
3. Compare reference, before, and after evidence side by side.
4. Ask an independent reviewer to inspect the rendered result without giving it
   the expected verdict.
5. Fix regressions or remaining high-impact discrepancies.
6. Repeat until only documented minor differences remain.

Do not accept compilation as visual verification.

## Validate Behavior and Quality

Follow the repository guide for its authoritative test, lint, type-check, and
static-export commands. Add focused regression tests for changed behavior.

### Browser validation

At every target viewport, verify:

- Reading order, responsive crop, alignment, and absence of horizontal overflow.
- Keyboard navigation, visible focus, accessible names, contrast, and semantic
  alternatives for canvas or decorative media.
- Reduced-motion behavior and stable paused, hidden, and offscreen states.
- Valid local asset requests, base-path behavior, fallbacks, and a clean console.

### Animation validation

Sample complete cycles and resets. Check for:

- Visible progress between temporal checkpoints.
- Stable silhouettes, connected joints, complete layers, and correct overlap.
- No flicker, ghost pixels, retained frames, clipping, teleporting, or reset pop.
- No stretched artwork, unstable texture, decode flash, or breakpoint-specific
  disappearance.

### Performance validation

Measure rather than infer. Compare before and after traces and inspect startup,
active motion, resizing, scene changes, and cleanup. Unless the project defines
stricter budgets, investigate:

- Main-thread initialization tasks above 100 ms.
- Active-animation frame gaps above 50 ms.
- Work continuing while hidden or offscreen.
- Repeated decoding, unbounded allocation, excessive canvas resolution, or
  listeners and animation frames left after teardown.

Do not trade away a signature reference characteristic to meet a performance
budget without testing a cheaper perceptually equivalent implementation.

## Report the Result

Report:

1. The completed fidelity matrix with matched, adapted, and omitted qualities.
2. Evidence used, including viewport and temporal checkpoints.
3. Implementation and asset-rights decisions.
4. Visual, animation, accessibility, and performance checks completed.
5. Remaining measured differences, limitations, or unverified assumptions.

Claim pixel-perfect or motion-perfect fidelity only when the comparison method
and measurements support that claim.
