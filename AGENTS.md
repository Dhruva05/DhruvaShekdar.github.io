# Repository Guidelines

## Project Structure & Module Organization

This is a Next.js 15 App Router portfolio with strict TypeScript and a static
GitHub Pages export.

- `src/app/` contains routes, layouts, metadata endpoints, fonts, and
  `globals.css`. The root layout carries no site chrome; navigation and the
  footer live in `src/app/projects/layout.tsx`.
- `src/components/` groups UI by feature. The home page's halftone canvas lives
  in `src/components/home/halftone/`, split into pure maths
  (`halftone-grid.ts`), sampling and painting (`halftone-field.ts`), and a thin
  client component (`halftone-canvas.tsx`).
- `src/content/` is the source of truth for typed portfolio and case-study
  content; avoid duplicating that copy inside components.
- `src/lib/` contains shared path, theme, and utility helpers.
- `scripts/` holds repository tooling, including the visual audit.
- `public/images/`, `public/projects/<slug>/`, and `public/papers/` contain
  deployable assets. `docs/` holds design records, while `audit-artifacts/`
  stores visual and Lighthouse evidence.

## Build, Test, and Development Commands

- `npm install`: install locked dependencies.
- `npm run dev`: start the local site at `http://localhost:3000`.
- `npm test`: run all Vitest tests once; use `npm run test:watch` while editing.
- `npm run lint`: apply ESLint, Next.js, and Core Web Vitals rules.
- `npx tsc --noEmit`: run the strict TypeScript check.
- `npm run build`: create the production static export in `out/`.
- `GITHUB_ACTIONS=true npm run build`: validate the production base path used by
  GitHub Pages.
- `npm run audit:visual`: capture screenshots and layout measurements at the four
  target viewports against a running dev server.

Visual and layout changes are not verified by a passing build. Follow
`.kiro/skills/visual-fidelity/SKILL.md` and attach measured evidence.

## Coding Style & Naming Conventions

Use two-space indentation, double quotes, semicolons, and trailing commas in
multiline constructs. Name files and route folders in kebab-case, React
components and types in PascalCase, and functions or variables in camelCase.
Use `UPPER_SNAKE_CASE` for true constants. Prefer named exports, `@/` imports
across modules, and BEM-like CSS names such as `editorial-home__copy`. There is
no Prettier configuration; ESLint is the authoritative automated style check.

## Testing Guidelines

Tests are colocated as `*.test.ts` and use Vitest's `describe`, `it`, and
`expect`. Add focused tests for content contracts, referenced assets,
accessibility behavior, and animation or physics math. No coverage threshold is
configured, so protect changed behavior directly and run the full suite before
submission.

## Commit & Pull Request Guidelines

Follow recent history with short, imperative, sentence-case subjects, for
example `Add project asset validation`; do not add Conventional Commit prefixes
or trailing periods. Keep commits focused. Pull requests should summarize scope
and user-facing impact, list checks run, link an issue when applicable, and
include desktop/mobile screenshots for visual changes. Call out altered
benchmark claims, caveats, or public assets.

## Repository Safety

Do not commit secrets. Use base-path-aware helpers from `src/lib/paths.ts`, keep
claims evidence-backed, and preserve unrelated changes in a dirty worktree.
