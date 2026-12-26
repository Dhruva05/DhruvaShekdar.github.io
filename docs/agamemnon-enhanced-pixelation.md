# Enhanced Agamemnon pixelation

Implemented October 3, 2026 from the latest `plan.md` entry and
[model detail plan](agamemnon-model-detail-plan.md). BRONZE now combines refined
source forms with selective finer cubes, retained orbit construction, and named
helmet, sword-hand and shield inspection controls.

## Sculpture and sampling

The source has recessed eye apertures, shaped brow and cheek guards, layered
neck protection, overlapping chest/abdomen/shoulder plates, equipment-aligned
fingers and thumbs, clasp-origin cloak folds and a weighted hem. The shield has
a convex front and concave reverse with attached straps; the sword has a blade
ridge and wrapped hilt. Source geometry is 40,984 triangles and 149 meshes,
within the original 50,000/160 caps.

Broad surfaces use 0.06-unit cells; selected regions use aligned 0.03-unit
children. Refinement replaces a whole parent and resamples every surface crossing
it. Spatial identities are deterministic. Material assignment uses area votes and
trim centerline coverage rather than unconditional gold priority. Real eye
apertures remain open in both profiles.

| Profile | Cells | Fine cells | Gold share of sampled face area | Delivery |
| --- | ---: | ---: | ---: | ---: |
| Compact | 16,886 | 6,613 | 2.39% | 298,322 bytes |
| Detailed | 17,629 | 7,538 | 2.46% | 310,712 bytes |

Quality is chosen once per mount. Resize, orbit, zoom, detail focus and reset
retain the discovered sculpture. Progress weights cell face area, so four fine
cells contribute the same weight as one coarse cell. A new BRONZE mount starts
fresh. One shared unit cube and seven materials draw the field; stable per-instance
wear and neutral rim/fill lighting retain dark armor and visible cube faces.

## Delivery and performance

The baseline profiler attributed most preparation time to source sampling.
`npm run fields:agamemnon` now builds deterministic AVX2 buffers ahead of time.
The viewer loads one profile through `assetPath`; delivery bytes are cached while
each mount owns fresh discovery and GPU state. Binary validation rejects malformed,
out-of-budget and overlapping fields. Tests require byte equality with current
source generation, preventing stale deliveries. Combined delivery is 609,034 bytes,
under the one-MiB-per-profile and one-and-a-half-MiB combined caps.

The [production timing pass](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/export-performance/report.json)
uses three fresh contexts per configuration and no screenshots during measurement.

| Configuration | Median ready | Longest startup task | Median building-drag callback | Recurring interaction long tasks |
| --- | ---: | ---: | ---: | ---: |
| Desktop, 1440×900 | 427 ms | none over 50 ms | 3.3 ms | 0 |
| Mobile emulation, 390×844 | 422 ms | none over 50 ms | 3.9 ms | 0 |
| Mobile emulation, CPU four times slower | 630 ms | 94 ms maximum | 2.3 ms | 0 |

The previous export medians were 462/463/781 ms ready and 103/101/269 ms for
the longest startup task. These are same-machine/browser comparisons, not physical
phone measurements. Revisited angles upload zero instance bytes; idle renders are
zero. Seven materials produce fourteen draws including the shadow pass.

## Verification and evidence

- 426 tests in 31 files, full ESLint and strict TypeScript pass. Tests cover
  physical attachments, eye openings, finite geometry, deterministic sampling,
  crossing surfaces, no parent/child overlap, area progress, complete discovery,
  stable instance uploads, disposal and delivery equality/corruption.
- Normal and GitHub Pages exports pass in an isolated snapshot.
  [Hash verification](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/builds/hash-verification.json)
  matches all 161 source/configuration/delivery files between workspace and snapshot.
- [Four-width detail captures](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/dev-detail-reviewed/report.json)
  cover initial construction, completed front/profile/rear, maximum zoom, and
  helmet/hand/shield inspection. Selected details stay inside their inspection frames.
- [Final export interaction](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/export-interaction-final/report.json)
  passes 164 checks and eight no-JavaScript/unavailable-WebGL fallback cases at
  320, 390, 768 and 1440 pixels. Mouse, touch, wheel/pinch, keyboard, reduced motion,
  fixed-quality resize, reset/focus retention, context loss and resource retirement pass.
- The normal launch could not make its background tab genuinely hidden. The
  [separate native-window pass](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/export-native-four-width/report.json)
  uses an isolated Chrome window and real minimization/restoration for each width,
  including an independently offscreen viewer. No synthetic visibility override is used.
- [Final composition](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/export-composition-final/report.json)
  has zero overflow, stage/prose overlap, console errors or failed resources.
  FIELD loads its keyboard buffer once on selection and retains it through history.
  [Cold network evidence](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/builds/lazy-network.json)
  finds no sculpture buffer or identified 3D chunks on `/` or FIELD, and one selected
  buffer plus the 3D chunks on BRONZE.
- The [published-home regression](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/home-regression/report.json)
  passes all four widths. The FIELD composition rollout, home-page switch and
  old-renderer cleanup remain their separate gated work.

The [independent rendered review](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/independent-review.md)
inspected images before reports and read no product source. Its two footer findings
led to instructions outside the canvas and a wrapping narrow-screen caption.
The final review finds clear separation on phones. Earlier failed/interrupted
captures and timing attempts remain alongside the final passes.

Rear contrast is intentionally subdued; maximum free zoom may crop the whole
figure, while inspection controls frame the selected detail. Still images and
counter-based audits do not establish the perceived timing of intermediate
fragment accumulation, physical-phone drag feel or screen-reader experience.

![BRONZE at 390 pixels](../audit-artifacts/odyssey/agamemnon-enhanced-pixels/export-composition-final/bronze-390-stage.png)
