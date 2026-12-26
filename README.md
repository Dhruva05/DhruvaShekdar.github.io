# Dhruva Shekdar Portfolio

Recruiter-focused portfolio for Dhruva Shekdar's work across AI systems,
robotics, computer vision, and autonomous systems.

## Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Quality Checks

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Visual changes additionally need screenshot and measurement evidence:

```bash
npm run dev                # in one shell
npm run audit:visual       # in another
```

`npm run audit:visual` drives the locally installed Chrome through Playwright,
captures 320 / 390 / 768 / 1440 px viewports into
`audit-artifacts/screenshots/`, and fails on horizontal overflow, console
errors, or failed requests. See `.kiro/skills/visual-fidelity/SKILL.md`.

## Architecture

- Next.js 15 App Router with TypeScript.
- Static export for GitHub Pages.
- Tailwind CSS plus a small global editorial design system.
- The home page pairs narrative prose with an animated halftone panel, side by
  side on desktop and stacked on mobile. It carries no navigation or footer;
  those live in `src/app/projects/layout.tsx` for the case-study routes.
- Home page copy is modelled as runs of text and entity segments in
  `src/content/home.ts`, so inline logos sit mid-sentence without duplicating
  copy inside components.
- The live visual panel uses `portrait-field.ts` for cached dot fields,
  `perception-timeline.ts` for overlay timing, `perception-paint.ts` for overlay
  drawing, and `field-transition.ts` for scene blends. `halftone-canvas.tsx`
  runs the loop and its lifecycle gates.
- Typed portfolio content in `src/content/portfolio.ts`.
- Detailed Mini-DLSS case-study content in `src/content/mini-dlss.ts`.
- Self-hosted Libre Baskerville (SIL OFL 1.1), Instrument Sans, and IBM Plex
  Mono fonts.
- Base-path-aware assets for local development and GitHub Pages.

## Home Page Visuals

The home panel shows four still illustrations screened into cobalt dots. Each
subject connects to an entity in the prose:

| Entity | Scene | Idea |
| --- | --- | --- |
| Ford and the initial view | Talos | Autonomy |
| Critical ML Lab | Athena | Wisdom |
| WATonomous | Kourai | Embodiment |
| Mini-DLSS | Lynceus | Sight |

On desktop, hovering an entity for 150 ms or focusing its link with the keyboard
selects its scene. The scene stays selected after the pointer leaves, and the
active link gains a cobalt underline. The numbered control cycles all four
scenes and is the switching path in the stacked mobile layout. Only changes
from that control announce through the live region.

### Rendering and motion

`src/content/home.ts` owns the scene copy, entity mapping, responsive asset
editions, and hand-authored annotation coordinates. The live renderer is in
`src/components/home/halftone/`; `mythic-animation/` is retained legacy code.

`portrait-field.ts` samples the current image on load or resize and caches its
settled dot field as a bitmap. Most frames draw that bitmap, a scan mask, and a
few overlay strokes. A fine pointer changes nearby dots into an edge-emphasised
diamond lens, using spatial buckets to limit the repaint. Scene changes blend
cell radius and colour for 600 ms without remounting the canvas.

The figure stays still. A 12-second perception loop scans it, brings in detection
box corners, draws its pose skeleton, types a label, tracks with a small bounded
wobble, and releases. The overlay is illustrative, with no claimed inference
scores or timing measurements. `perception-timeline.ts` owns the pure timing
and geometry; `perception-paint.ts` maps that output into the fitted image frame.

The complete 2:3 illustration is contain-fitted with 6% gutters and 72 px of rail
clearance. The canvas targets 30 fps and stops scheduling frames while hidden,
offscreen, paused, or under reduced motion. Manual pause holds the current
frame; reduced motion presents the fully annotated still. The responsive image
remains as the fallback before JavaScript loads or if the canvas fails.

### Assets and verification

Only WebP delivery editions live in `public/images/mythic/generated/`. Original
1024×1536 masters stay in ignored `docs/mythic-masters/`; generation prompts are
recorded in `docs/mythic-image-prompts.json`. Inline entity marks live in
`public/images/marks/`. All public URLs use the base-path helper.

The retired portrait and layer-sheet assets remain until the separate cleanup
step is confirmed. They are not rendered by the home page.

`npm run audit:visual` checks 320, 390, 768, and 1440 px layouts. The existing
panel and motion scripts cover scene checkpoints, composed transitions,
annotations, hover/keyboard interaction, lifecycle gates, and screenshot-free
pacing. See [the Automata plan](docs/automata-plan.md) and
[the v1 integration record](docs/automata-integration.md) for captured evidence
and remaining limitations.

## Deployment

Pushes to `main` run `.github/workflows/deploy.yml`, build the static export,
and deploy `out/` through GitHub Pages.

The production base path is `/DhruvaShekdar.github.io`; local development uses
the domain root.

## Content Updates

Experience, proof points, profile links, and selected projects are maintained in
`src/content/portfolio.ts`. Keep claims evidence-backed and preserve caveats
where benchmark context or performance targets could otherwise be ambiguous.

The Mini-DLSS case study is available at `/projects/mini-dlss`. Its technical
content is maintained in `src/content/mini-dlss.ts`, with supporting media under
`public/projects/mini-dlss` and the linked paper under `public/papers`.
