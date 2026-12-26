# Mythic portfolio recreation

Reference inspected live at https://www.lanceyan.com/ on September 5, 2026.
The opening scene is the target: a white editorial page and blue screened motion.
Reference screenshots are analysis evidence only; no reference media or code is shipped.

| Dimension | Reference evidence | Before | Decision | Verification |
| --- | --- | --- | --- | --- |
| Layout | Desktop 65/35 split, fine divider, centered compact prose; stacked below desktop | Correct split, much taller copy, tablet copy spans too far | Match proportions; adapt copy to Dhruva's verified work | Four matching viewport captures |
| Type | Libre Baskerville, 36px heading / 18px prose, 0.85 CSS zoom on the reference desktop; centered tablet measure | Same family, larger physical desktop type, 14px mobile copy | Match compact desktop appearance; preserve readable mobile type without global zoom | Computed type and screenshots |
| Artwork | Oversized cobalt, cyan, and near-black halftone portrait with white ground | Smaller grayscale mythic etchings | Adapt provided layered Mythic assets into a cobalt print | Both scene captures and original assets |
| Motion | Continuous source motion, ~14.65s video loop, changing dot treatment, hover response | Layered 11s/13s mythic loops; Sisyphus jumps 233.79 stage units at release | Adapt physical actions to the supplied art; repair release; smooth entry and pointer response | Full-loop checkpoints and continuity tests |
| Controls | Numbered next-scene arrow beside heading | Icon-only refresh control and decorative moving rail | Match numbered control; add an accessible pause control | Keyboard, scene change, pause/resume |
| Responsive | Stacked white composition, centered tablet text, artwork continues below copy | Stacked panel but 416px minimum creates wide tablet crop | Adapt panel framing to preserve complete figures | 320×568, 390×844, 768×1024, 1440×900 |
| Access / performance | Decorative canvas | No live reduced-motion reaction; hidden RAF still scheduled; no manual pause | Improve motion controls and suspension | Browser checks and frame measurements |
| Alternate reference pages | Numbered pages include biography timeline and full-screen dark scenes | Portfolio has its own linked case studies | Omit unrelated biography and third-party footage; two supplied mythic scenes | Source/content review |

The three images in `out/images/mythic` are byte-identical to those in
`public/images/mythic`. The public directory remains the deployable source so
Next.js can regenerate `out` safely. Existing identity, organizations, project
links, and profile links remain sourced from `src/content`.

## Verification

Baseline and reference: `audit-artifacts/recreation/{before,reference}`.
Final production evidence: `audit-artifacts/recreation/export`, `export-panels`,
and `export-motion`. The exported site is served under `/DhruvaShekdar.github.io/`
to validate actual base-path behavior.

- All 208 tests pass, plus ESLint, strict TypeScript, and
  `GITHUB_ACTIONS=true npm run build`. Home route: 8.01kB; first-load JS: 119kB.
- Four viewport audits measure 0px horizontal overflow with no console errors or
  failed requests. Desktop panel: 504px, exactly 35% of 1440px; prose measure:
  452px. Tablet prose: 576px. Family resolves to the locally hosted Libre
  Baskerville at every viewport.
- Final heading/prose sizes: 20/15px at 320px, 24/16px at 390px, 32/18px at
  768px, and 32/16px at 1440px. Desktop sizes approximate the reference's scaled
  appearance without applying a global CSS zoom to the portfolio.
- Sisyphus's layers are 35% larger. The full loop's conservative horizontal
  bounds are x=64.99–735.31 within the 800-unit stage, inside the desktop crop.
  Climb travel is shortened to preserve full silhouettes at that size. A
  regression test checks the boulder's surface remains supported by the hill.
- The 233.79-unit release discontinuity is removed. Tests cover release
  continuity, constant rock size, rotation versus travel, wing attachment,
  act boundaries, and loop fades.
- Full-loop checkpoints cover Sisyphus at approximately 0.8, 2.75, 5.5, 8,
  8.5, 10.6, and 11.6 seconds, and Icarus at 0.8, 2, 4, 5.9, 7, 9, 11.5,
  and 13.7 seconds. The JSON records actual capture times from first paint.
- The renderer initially measured approximately 49.5ms between frames because
  timestamp rounding deferred 30fps deadlines. After preserving fractional
  time, isolated four-second checks produced 120 frames per scene: median
  33.3/33.4ms, p95 33.8/34.8ms, maxima 34.5/35.8ms, no gaps above 50ms.
  Full-loop screenshot capture occasionally adds 50–51ms gaps; no animation
  long tasks were observed. See `frame-pacing.json` and the motion reports.
- `lifecycle.json` verifies pause/resume, live reduced-motion changes, real
  offscreen suspension, simulated document visibility, scene-specific asset
  requests, stable paused pixels, and recovery after a failed sprite request.
  In inactive states there are zero pending animation frames. Hidden-tab state
  was simulated via the visibility API, rather than measured in a background OS
  window.
- `export-behavior.json` confirms keyboard scene switching and pause/resume with
  visible focus, both project links resolving to the correct exported pages,
  visible prose without JavaScript, and a white homepage with a saved dark-theme
  preference. Both 390px scenes render complete 390×585 canvases without overflow.

## Intentional differences

The supplied etchings use layered 2D motion rather than the reference's filmed
rotating figure and changing dot shapes. Sisyphus climbs and loses the rock;
Icarus beats his wings, loses lift, and falls. The dot lattice stays fixed while
the source layers move, with a gentle pointer-driven increase in ink. Cycle
lengths are 11 and 13 seconds. The complete mythic anatomy takes precedence over
the reference's deliberately cropped portrait, especially on tablets. The two
scene names and pause control are added for clarity and accessibility. The
portfolio's longer identity and different copy prevent literal text alignment.
Independent final review found no remaining layout, caption, or edge-clipping
issues in the supplied captures. During late Sisyphus rollback (around 10.6s),
the boulder overlaps much of the upright torso, making their separation weaker
for that part of the cycle. The supplied body is one rigid layer; limb-specific
walking or avoidance is not reconstructed from separate anatomical sprites.

No reference footage, source code, fonts, or logos were downloaded for deployment.
The existing local Mythic WebP assets and licensed local font are used. This is
an aesthetic and motion adaptation, not a pixel-for-pixel reproduction of the
reference's four pages.
