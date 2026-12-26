---
name: motion-evidence-capture
description: Capture screenshot and motion evidence for this portfolio using its existing audit scripts. Use before writing a new capture script, when an acceptance requirement needs viewport, panel, loop, or frame-pacing evidence, and when deciding which of visual-audit, panel-audit, scene-strip, or mythic-motion-audit answers a given question.
---

# Motion Evidence Capture

Four capture scripts already exist. Read this before writing a fifth; most
"missing" evidence is a flag on a script that is already here.

All of them prefer the locally installed Chrome and fall back to Playwright's
bundled browser. All of them need a running server: `npm run dev` in another
shell, or `npx serve out` for export verification.

## Which Script Answers Which Question

| Question | Script | Notes |
| --- | --- | --- |
| Overflow, console errors, failed requests, computed type at the four viewports | `scripts/visual-audit.mjs` | `npm run audit:visual`. Exits non-zero on failure, so it works as a gate |
| Does the panel itself look right on narrow layouts | `scripts/panel-audit.mjs` | Scrolls the panel into view and shoots it alone; the viewport audit misses it below the fold |
| Is the motion continuous across a loop | `scripts/scene-strip.mjs` | Labelled contact sheet; `--scene`, `--frames`, `--step` |
| Frame pacing, long tasks, timed checkpoints | `scripts/mythic-motion-audit.mjs` | Hooks `fillRect` on `.editorial-halftone`, observes `longtask`, reports median/p95/max gaps and `gapsOver50ms` |

Flags worth knowing:

- `visual-audit.mjs`: `--url`, `--path`, `--out`, `--settleMs`. Writes
  `report.json` beside the PNGs.
- `panel-audit.mjs` and `scene-strip.mjs` default to `http://localhost:3001`,
  while `visual-audit.mjs` defaults to port 3000 and `mythic-motion-audit.mjs` to
  `127.0.0.1:3000`. Pass `--url` explicitly rather than trusting the default.
- `mythic-motion-audit.mjs` has its scene checkpoint list inlined at the top. New
  scenes require editing that map; that is the one place a portrait integration
  legitimately has to touch it.

## Mandatory Capture Settings

Set `isMobile` and `hasTouch` for 320, 390, and 768. Without `isMobile`, Chrome
may skip mobile media queries and produce a false pass. `visual-audit.mjs` and
`panel-audit.mjs` already do this; any new script must too.

Use `deviceScaleFactor: 1` for layout evidence so measurements are directly
comparable, and only raise it when the question is genuinely about dot rendering
detail.

Wait for readiness, not for a duration. The canvas publishes `data-scene` and
`data-motion`; wait for `data-motion === "running"` before timing anything, as
`mythic-motion-audit.mjs` does. `--settleMs` exists for the 0.9s reveal, not as a
substitute for that wait.

## Temporal Checkpoints

A single frame proves one pose. For each scene capture, at minimum: loop start,
quarter, midpoint, three-quarter, and the reset seam, plus pointer entry and
pointer departure. Time checkpoints from the first painted frame, not from
`page.goto`, because image decode and the reveal shift everything otherwise.

The reset seam is the checkpoint that finds real bugs. Capture the frames
immediately before and after the loop wraps and compare them directly.

## Separate Pacing From Capture

Screenshotting is expensive and inflates frame gaps. Measure pacing in a pass with
no screenshots, then capture stills in a second pass. A `maxFrameGap` collected
during a screenshot loop is measuring Playwright, not the animation.

Budgets, unless a stricter one is stated: no long tasks at all, initialization
tasks under 100ms, `gapsOver50ms` at zero, and a median gap near the 30fps target
of 33.3ms.

## Evidence Layout

Keep each pass in its own directory and never overwrite a baseline:

```
audit-artifacts/mythic-integration/
  before/      reference and pre-change current state
  <pass>/      one directory per implementation pass
```

Report the directory, the viewports, the checkpoints, and the numbers. A capture
with no accompanying measurement is decoration.

## When A New Script Is Justified

Write one only when an acceptance requirement cannot be answered by the four
above, and say in the plan's decision log which requirement forced it. Match the
existing conventions: `parseArgs` with defaults, Chrome-channel-first launch, a
JSON report alongside the images, and a non-zero exit when a threshold is
breached.
