# Odyssey visual integration

The still-only BRONZE implementation below is a preserved historical record.
The subsequent user-requested Agamemnon sculpture replaces the keyboard in
BRONZE; its current behavior and verification are recorded in
[Agamemnon 3D viewer](agamemnon-3d-viewer.md). The earlier
[portrait animation](agamemnon-animation.md) is historical. FIELD retains the keyboard
specimen, and `/` retains the published Automata home page.

30 September 2026. This record extends the [field composition handoff](field-composition.md).
It preserves the earlier work and records the BRONZE refinement requested after
the planning pause. Verification results are recorded below when complete.

## Implemented direction

FIELD remains the default composition at `/field/`. BRONZE is an optional view
of the WATonomous perception specimen, with a static entry at `/field/bronze/`.
This makes the classical reference specific to physical systems rather than
applying battle imagery to every project. The live home page remains at `/`.

BRONZE uses a charcoal ground, brass points, parchment structure, copper
accents and a Libre Baskerville name. Broken arcs and small abrasion marks
suggest engraved metal. The earlier closed shield ring is replaced by sparse
linework, keeping the keyboard scan as the subject. Inline marks receive a
tonal treatment; existing identity assets and prose remain the source content.
All decorative geometry is authored in this repository. No film stills,
production artwork, reference-site media or new fonts are included.

Both views use the same geometry, detection/pose annotations and simulated-data
provenance. The binary is decoded once per mount and reused when switching.
View controls retain keyboard focus, expose their pressed state, preserve
Next.js history state and support browser Back/Forward. There is no transition
or animation loop in this still specimen. A shared, palette-neutral description
avoids describing BRONZE as cobalt.

Each view has its own painter-derived, transparent WebP fallback in two sizes,
with a budget of 60 KiB per file. Static entry routes render their own initial
palette without a hydration color change. With JavaScript disabled, the entry
view, poster and ordinary links remain available; the disabled view controls
and notice explain that switching is unavailable. Query-string palette
overrides remain supported after hydration for compatibility.

## Family and project mapping

The wider family is a design direction for post-Gate-A artifacts, not additional
completed views or evidence of project results.

| Family | Intended project / role | Visual language |
| --- | --- | --- |
| BRONZE | WATonomous / physical perception | Engraved arcs, brass depth points, detection and pose geometry |
| AEOLIAN | Mini-DLSS / temporal reconstruction | Frame currents, velocity vectors, temporal crop correspondences |
| ITHACA | FDA-Gemini / grounded evidence | Paper strata, section spans, citation links and evidence anchors |
| NOSTOS | Career and project overview | Navigation charts and connected journeys in reading order |

Future variants should change palette and artifact geometry while sharing
navigation, focus behavior, pause semantics, URL selection and accessibility.
Their artifacts must follow the actual content and provenance contracts in
`plan.md`; decorative coordinates must not become benchmark claims. The
remaining families need original artifact specifications and renders before
they can be added to the view control.

## Verification

- 370 tests in 24 files, ESLint and strict TypeScript pass.
- Normal and GitHub Pages static exports pass from an isolated snapshot whose
  `src/`, delivery assets and configuration hashes match the workspace. Both
  preview routes have 118 kB first-load JavaScript; `/` remains 123 kB.
- FIELD and BRONZE audits pass on dev and the base-path export at 320, 390, 768
  and 1440 px. Every live capture has zero horizontal/element overflow, zero
  canvas alpha under independently measured text/mark rectangles and zero
  actionable browser/request failures. Keyboard switching, pressed/focus
  state, history preservation, Back/Forward, repeat selection and live reduced
  motion are checked. The buffer is requested once through view/history
  changes; reduced motion has zero animations or transitions.
- Minimum measured text contrast is 4.742:1 in FIELD and 7.176:1 in BRONZE.
  Focus-outline contrast is checked separately against a 3:1 minimum.
- Each route has eight fallback captures: no JavaScript, invalid keyboard data,
  unavailable two-dimensional context and synthetic context loss, at 390 and
  768 px. Posters and provenance remain visible, clipped to the stage. Static
  no-JS controls are disabled and the view notice is present.
- Reports retain explicit no-JS diagnostic exclusions: Next.js scripts blocked
  by disabled JavaScript, and the development browser's automatic favicon
  probe. These exclusions do not hide delivery-image, font or stylesheet
  failures. Raw diagnostics and exclusion reasons remain in the reports.
- Poster sizes are FIELD 31,828/58,288 bytes and BRONZE 31,084/59,692 bytes.
  All have an alpha channel and dimensions 640 × 658 / 960 × 987. Delivery
  conversion uses a 32-color RGBA intermediate without dithering, then lossless
  WebP. The binary and generator geometry remain unchanged.

| Width | FIELD | BRONZE |
| --- | --- | --- |
| 320 | [Capture](../audit-artifacts/field/odyssey-export-field-v2/field-320.png) | [Capture](../audit-artifacts/field/odyssey-export-bronze-v2/field-320.png) |
| 390 | [Capture](../audit-artifacts/field/odyssey-export-field-v2/field-390.png) | [Capture](../audit-artifacts/field/odyssey-export-bronze-v2/field-390.png) |
| 768 | [Capture](../audit-artifacts/field/odyssey-export-field-v2/field-768.png) | [Capture](../audit-artifacts/field/odyssey-export-bronze-v2/field-768.png) |
| 1440 | [Capture](../audit-artifacts/field/odyssey-export-field-v2/field-1440.png) | [Capture](../audit-artifacts/field/odyssey-export-bronze-v2/field-1440.png) |

The [desktop comparison](../audit-artifacts/field/odyssey-comparison.png) presents
both views together. Final reports are
[`odyssey-dev-field-v2`](../audit-artifacts/field/odyssey-dev-field-v2/report.json),
[`odyssey-dev-bronze-v2`](../audit-artifacts/field/odyssey-dev-bronze-v2/report.json),
[`odyssey-export-field-v2`](../audit-artifacts/field/odyssey-export-field-v2/report.json)
and [`odyssey-export-bronze-v2`](../audit-artifacts/field/odyssey-export-bronze-v2/report.json).
Build logs and the matching manifest are in
[`odyssey-builds`](../audit-artifacts/field/odyssey-builds/source-manifest.json).

The initial dev reports found inherited tiny reduced-motion transitions and
narrow engraving bounds; both were corrected before the final evidence. The
initial concurrent export attempts recorded local HTTP connection resets.
Complete sequential runs succeeded with the same export; the reset cause is
not established. All earlier failed reports remain preserved. Still captures
and style checks do not prove the post-Gate-A animation lifecycle or pacing.

The [independent still review](../audit-artifacts/field/odyssey-review.md)
inspected both views at all four widths, selected fallback/focus captures, and
the dev/export reports without implementation context. It found no definite
visual defect. The faint mobile engraving remains a visual-direction question.
Its limits explicitly cover ordinary-link focus, uninspected fallback images,
screen-reader output, hosted Pages and full motion/lifecycle behavior.

Local review routes are [FIELD](http://127.0.0.1:3000/field/) and
[BRONZE](http://127.0.0.1:3000/field/bronze/) while the development server runs.
The matching base-path export is served at port 4332. The composition is ready
for Gate A; that user decision has not been recorded as approved.

## Remaining work

- Gate A: review the FIELD and BRONZE composition evidence and approve or redirect it.
- After Gate A: FO1–FO6 and FG1–FG7 in `plan.md`, including the production content
  and binary contracts, Mini-DLSS/FDA-Gemini artifacts, animation, interaction,
  lifecycle, performance and Lighthouse gates. The rendering spike's long RAF
  gaps remain unresolved; still captures do not satisfy motion acceptance.
- FO7 independent final production review and Gate B before switching `/`.
- FG9 cleanup only after the user's explicit confirmation.

The earlier record and failed audit attempts remain preserved. No unrelated
dirty work is reverted, and no deployment or commit is part of this request.
