---
name: reference-portfolio
summary: Recreate the structure, interaction quality, and editorial feel of a reference portfolio website inside this Next.js portfolio while preserving original content, accessibility, performance, and static-export compatibility.
---

# Reference Portfolio Website Skill

## Purpose

Use this skill when the task is to redesign, rebuild, or refine this portfolio using a reference website such as `https://www.lanceyan.com/`.

The goal is not to copy the reference site pixel-for-pixel or reuse its protected content. Extract its design principles, interaction patterns, hierarchy, pacing, and visual character, then implement an original version using Dhruva's content and this repository's architecture.

## Repository Context

This repository is a Next.js 15 App Router portfolio with strict TypeScript and a static GitHub Pages export.

Important constraints:

- Keep route and layout code in `src/app/`.
- Keep reusable UI in `src/components/`.
- Keep portfolio copy and case-study data in `src/content/`.
- Keep shared utilities in `src/lib/`.
- Keep deployable media in `public/`.
- Use `assetPath()` from `src/lib/paths.ts` for local public assets.
- Preserve compatibility with `output: "export"`, `basePath`, `assetPrefix`, and `images.unoptimized`.
- Do not introduce server-only APIs, runtime image optimization, dynamic routes without static params, or deployment assumptions incompatible with GitHub Pages.

## Core Objective

Translate a reference site's strongest qualities into an original portfolio that feels intentional, editorial, cinematic, and technically polished.

Prioritize:

1. Clear visual hierarchy.
2. Strong typography and spacing.
3. Memorable but restrained motion.
4. Project storytelling rather than card grids.
5. High-quality responsive behavior.
6. Fast loading and accessible interaction.
7. Original visual identity tied to Dhruva's work in AI, robotics, systems, and research.

## Workflow

### 1. Audit Before Editing

Before changing code:

- Inspect the current page structure, reusable components, content models, theme system, and animation code.
- Identify existing patterns that should be extended rather than replaced.
- Check the dirty worktree and preserve unrelated changes.
- Inspect the reference website at desktop and mobile widths.
- Record its layout rhythm, typography scale, content order, navigation behavior, transitions, hover states, media treatment, and scroll interactions.
- Separate reusable principles from details that should not be copied.

Create or update a design record in `docs/` when the redesign changes the visual system, animation model, information architecture, or project presentation.

### 2. Build a Reference Breakdown

For each reference site, summarize:

- Hero composition.
- Navigation model.
- Typography hierarchy.
- Grid and spacing system.
- Color and contrast strategy.
- Project presentation pattern.
- Motion language.
- Mobile adaptations.
- Footer and contact treatment.
- Distinctive details worth adapting.

Convert observations into implementation decisions for this repository. Do not merely describe the reference.

### 3. Establish the Design System

Define reusable tokens before styling isolated sections.

Use CSS custom properties for:

- Canvas and surface colors.
- Primary and secondary text.
- Border and divider tones.
- Accent colors.
- Display, body, and mono typography.
- Page width and gutters.
- Section spacing.
- Radius values.
- Motion duration and easing.
- Layer and overlay opacity.

Prefer fluid values with `clamp()` for type, spacing, and media dimensions.

Avoid excessive rounded cards, generic gradients, glassmorphism, and decorative effects that are not supported by the reference direction.

### 4. Design the Page as a Narrative

Treat the home page as one continuous story rather than independent dashboard cards.

A strong default sequence is:

1. Identity and positioning.
2. Signature visual or interactive moment.
3. Selected work.
4. Experience and credibility.
5. Research or technical depth.
6. Personal perspective.
7. Contact call to action.

Each section should have a clear purpose and distinct composition. Repeating the same two-column or card layout throughout the page is a design failure.

Use Dhruva's strongest evidence:

- Production AI systems.
- On-device inference.
- Robotics and computer vision.
- LLM safety research.
- Measurable engineering outcomes.
- Work at Tesla, Ford, RBC, Watonomous, and the Critical ML Lab.

All claims must remain evidence-backed and sourced from `src/content/`.

### 5. Implement Signature Motion Carefully

The reference-inspired experience may use scroll-linked scenes, canvas art, halftone imagery, parallax, reveal transitions, cursor effects, or physics-driven elements.

For animation work:

- Keep animation logic isolated in focused components.
- Put canvas, physics, and visual simulation helpers under `src/components/home/mythic-animation/` when related to the homepage signature visual.
- Separate rendering, simulation state, input handling, and responsive sizing.
- Use `requestAnimationFrame` only when continuous animation is necessary.
- Pause or reduce work when the element is offscreen or the document is hidden.
- Respect `prefers-reduced-motion`.
- Provide a meaningful static fallback.
- Avoid layout thrashing and repeated DOM reads inside animation loops.
- Cap device-pixel-ratio usage where high-DPI rendering becomes wasteful.
- Do not block reading, navigation, or project access behind animation.

Motion should support hierarchy and atmosphere. It should not exist merely to demonstrate technical complexity.

### 6. Use Original Visual Metaphors

When adapting a cinematic or mythic reference, build a visual concept connected to Dhruva's identity rather than copying the reference site's subject matter.

Good directions include:

- A system moving between perception, reasoning, and action.
- A figure pushing against an evolving technical constraint.
- A machine learning signal emerging from noise.
- Robotics, trajectories, sensor fields, or model-state transitions.
- A mythic scene such as Sisyphus or Icarus interpreted through engineering systems.

The visual should be readable as an artistic motif first and a technical demo second.

### 7. Keep Content Typed and Centralized

Do not hardcode portfolio claims repeatedly inside components.

When content changes:

- Update the relevant typed model in `src/content/`.
- Add or refine TypeScript types where necessary.
- Reuse content data across list, detail, metadata, and structured-data views.
- Add tests for required fields, asset references, and public claims.

Keep components responsible for presentation, not content ownership.

### 8. Build Responsive Behavior Intentionally

Do not treat mobile as a compressed desktop layout.

At minimum, verify:

- 320 px mobile.
- 390 px mobile.
- 768 px tablet.
- 1024 px laptop.
- 1440 px desktop.
- A wide desktop viewport.

For each breakpoint:

- Preserve reading order.
- Avoid clipped display type.
- Ensure tap targets are at least 44 px where practical.
- Simplify expensive motion.
- Recompose project media rather than shrinking it blindly.
- Prevent horizontal overflow.
- Keep navigation usable without relying on hover.

### 9. Protect Accessibility

Every redesign must preserve or improve accessibility.

Required checks:

- Semantic landmarks and heading order.
- A working skip link.
- Keyboard-accessible navigation and controls.
- Visible focus states.
- Sufficient color contrast.
- Useful alt text for informative images.
- Empty alt text for decorative imagery.
- Accessible names for icon-only controls.
- Reduced-motion behavior.
- No essential content conveyed only through hover, animation, color, or canvas.

Canvas scenes must include adjacent semantic text or an accessible fallback that communicates their purpose.

### 10. Protect Performance

Aim for a visually rich site that still loads quickly.

Prefer:

- CSS transforms and opacity for motion.
- Responsive images with explicit dimensions.
- Lightweight SVG or canvas assets.
- Lazy loading below-the-fold media.
- Dynamic imports only for genuinely heavy client-side features.
- Minimal client components.
- Static server-rendered content wherever possible.

Avoid:

- Large animation libraries for simple effects.
- Uncompressed video backgrounds.
- Excessive WebGL when canvas or CSS is sufficient.
- Re-rendering React state every animation frame.
- Loading full-resolution assets on mobile.
- Hiding poor loading behavior behind long entrance animations.

### 11. Validate Every Visual Change

After implementation, run:

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
GITHUB_ACTIONS=true npm run build
```

Also perform visual checks at desktop and mobile widths.

For substantial visual work:

- Capture before and after screenshots.
- Store review evidence in `audit-artifacts/`.
- Check for layout shift, overflow, broken assets, unreadable text, and missing focus states.
- Verify both light and dark themes when both remain supported.
- Run Lighthouse or an equivalent audit and record major regressions.

Do not declare the redesign complete based only on a successful build.

## Implementation Standards

Follow repository conventions:

- Two-space indentation.
- Double quotes.
- Semicolons.
- Trailing commas in multiline constructs.
- Kebab-case file and route names.
- PascalCase components and types.
- camelCase functions and variables.
- `UPPER_SNAKE_CASE` only for true constants.
- Named exports by default.
- `@/` imports across modules.
- BEM-like CSS class names.

Prefer focused components over one large homepage component.

A useful section structure may include:

```text
src/components/home/
  editorial-hero/
  mythic-animation/
  selected-work/
  research-feature/
  experience-timeline/
  contact-scene/
```

Do not create folders unless they improve separation or reuse.

## Decision Rules

When deciding between fidelity to the reference and repository quality:

- Preserve accessibility over visual mimicry.
- Preserve performance over unnecessary effects.
- Preserve original identity over copied composition.
- Preserve typed content over duplicated copy.
- Preserve static-export compatibility over framework convenience.
- Preserve maintainability over one-off hacks.

When the reference uses an effect that is too expensive or fragile, recreate the perceptual result using a simpler method.

## Definition of Done

A reference-inspired website task is complete only when:

- The result clearly reflects the reference's design principles without copying its content or branding.
- The page has an original visual identity tied to Dhruva's work.
- Major sections feel intentionally composed rather than templated.
- Motion works smoothly and degrades gracefully.
- Mobile layouts are deliberately designed.
- Keyboard, focus, contrast, and reduced-motion behavior are verified.
- All public assets resolve through the GitHub Pages base path.
- Content remains centralized and typed.
- Tests, lint, TypeScript, local build, and GitHub Pages build pass.
- Visual evidence is captured for meaningful design changes.

## Expected Agent Output

When completing a website recreation task, report:

1. Reference principles adopted.
2. Original design decisions made.
3. Files and components changed.
4. Responsive and accessibility behavior.
5. Performance tradeoffs.
6. Validation commands and results.
7. Remaining visual differences or limitations.

Do not claim pixel-perfect fidelity unless it was measured through side-by-side visual comparison at defined viewport sizes.