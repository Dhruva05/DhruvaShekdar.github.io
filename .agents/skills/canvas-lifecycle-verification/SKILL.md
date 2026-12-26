---
name: canvas-lifecycle-verification
description: Prove the animation lifecycle of this portfolio's halftone canvas. Use when changing halftone-canvas.tsx, the pause control, reduced-motion handling, visibility or intersection gating, image loading, failure fallback, or teardown, and whenever an acceptance requirement mentions paused, hidden, offscreen, reduced-motion, or cleanup behaviour.
---

# Canvas Lifecycle Verification

The lifecycle of `src/components/home/halftone/halftone-canvas.tsx` is where this
panel breaks silently. A visual audit will not catch a loop that keeps running in
a hidden tab, a scene that jumps forward after being offscreen, or a listener left
behind on unmount. Verify each state deliberately.

## The State Machine Already Exists

The canvas writes its own state to `dataset.motion`, which is the cheapest
observable in the whole system:

| `data-motion` | Meaning |
| --- | --- |
| `running` | Animating |
| `paused` | Manual pause via the rail control |
| `hidden` | `document.hidden` is true |
| `offscreen` | The panel is not intersecting the viewport |
| `reduced` | `prefers-reduced-motion: reduce` |
| `error` | Context creation, image load, or a readback failed |

It also carries `data-scene` with the current scene id. Any browser check should
wait on these attributes rather than on a timeout. `mythic-motion-audit.mjs`
already does exactly this before it starts measuring.

Precedence in the current implementation is `error`, then `hidden`, then
`offscreen`, then `reduced`, then `paused`, then `running`. Preserve that order:
foregrounding a tab must not resume a panel that is still scrolled out of view,
which is why the visibility and intersection gates are independent booleans and
not one combined flag.

## Requirements To Prove

### No work while gated

`requestAnimationFrame` must not be scheduled while hidden, offscreen, paused,
reduced, or failed. Cancelling the frame is also what freezes scene time, so this
is the same mechanism as the no-time-jump requirement.

Check by hooking the paint call rather than trusting the state attribute:
`mythic-motion-audit.mjs` wraps `CanvasRenderingContext2D.prototype.fillRect` and
records timestamps for canvases carrying `.editorial-halftone`. Extend that
pattern — set the gate, wait, and assert zero new paints.

### Resume without a jump

Scene time must advance only while running. After 5 seconds hidden, the resumed
pose must be where it was, not 5 seconds later. Read the pose from a capture, or
expose elapsed scene time only if a test needs it; do not infer it from wall
clock.

The loop also clamps a single frame delta to `MAX_FRAME_DELTA_MS` (250ms) as a
second line of defence. That clamp is not a substitute for cancelling the frame.

### Pause holds pixels and time

While `paused`, the painted pixels must be identical between two captures taken
seconds apart, and resuming must continue from the same pose. A pause that keeps
repainting the same frame passes a screenshot check and fails a paint-count check,
so measure both.

### Reduced motion applies live

`prefers-reduced-motion` is watched with a `change` listener, not read once at
mount. Toggle the emulated preference on a live page and assert the canvas moves
to `reduced`, paints a complete composition immediately with the reveal already
finished, and stops responding to the pointer. Toggling back must restore motion
without a remount.

The pointer gate is a second media query, `(hover: hover) and (pointer: fine)`.
Touch contexts must never leave a focus swell stuck on the panel, so a
pointer-driven effect has to clear on `pointerleave` and on any media change that
turns fine pointers off.

### Failure stays contained

A failed image load, a missing 2D context, or a throwing readback must set
`error`, hide the canvas, and leave the prose and controls usable. The canvas
stays mounted so the next scene can retry with fresh buffers and images — a scene
change after a failure must recover. Assert both halves: the failure is contained,
and the recovery works.

### Teardown leaves nothing

On scene change and unmount, every one of these must be released: the animation
frame, the `ResizeObserver`, the `IntersectionObserver`, the `visibilitychange`
listener, the pointer listeners on the panel, both media-query listeners, and the
`onload`/`onerror` handlers on in-flight images. An in-flight image whose handler
still fires after teardown will write into a disposed closure.

Two remount paths exist and both need checking: the effect re-runs when `scene`
changes, and `editorial-home.tsx` also keys the stage wrapper by scene id, which
remounts the component outright.

## Where To Test What

Vitest runs in Node. It cannot paint a canvas, so do not try to assert pixels
there. In unit tests, cover the pure decisions: state precedence given a set of
gate booleans, the frame-pacing arithmetic, and the delta clamp. Extract those as
pure functions if asserting them requires a DOM.

Everything involving real observers, real media queries, real image decode, and
real paint belongs in a browser check driven through the `chrome-devtools` MCP or
a Playwright script. Playwright's `page.emulateMedia` covers reduced motion;
`page.evaluate` plus `Object.defineProperty` on `document.hidden` is unreliable,
so prefer real backgrounding via a second page or the CDP visibility override.

## Reporting

State, per requirement: how the gate was applied, what was observed (paint counts,
pose, `data-motion`), and what remains unverified. "The build passes" and "it
looks fine" are not lifecycle evidence.
