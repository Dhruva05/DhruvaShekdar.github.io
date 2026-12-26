/**
 * Which automata scene the panel should show, and how to change to it.
 *
 * The prose drives the picture: hovering or focusing an entity summons its
 * scene, and the numbered control steps through the cycle. This reducer is the
 * only switching logic. The component (task G6) feeds it events and schedules a
 * `tick` at `wakeAt`; it adds no timers or rules of its own.
 *
 * Rules:
 * - Hover is debounced. Sweeping the cursor across a paragraph passes over
 *   several entities, and switching on each one would strobe the panel.
 * - Leaving an entity cancels a pending hover but never reverts the scene. The
 *   scene stays latched, so the whitespace between entities does not flicker
 *   the panel back to idle.
 * - Focus switches immediately. Tabbing to a link is deliberate.
 * - Only the control announces. Hover and focus change the description
 *   quietly, so reading the prose with a pointer does not spam a screen reader.
 * - Under reduced motion the change is a cut rather than a re-screen.
 */

import type { AutomataSceneId } from "@/content/home";

export const HOVER_DEBOUNCE_MS = 150;

export type SceneIntentEvent =
  | { type: "hover"; scene: AutomataSceneId }
  | { type: "hover-end" }
  | { type: "focus"; scene: AutomataSceneId }
  | { type: "control" }
  | { type: "tick" }
  | { type: "reduced-motion"; value: boolean };

export type SceneIntentState = {
  /** Registered scenes in control order. */
  order: readonly AutomataSceneId[];
  scene: AutomataSceneId;
  /** A hovered scene waiting out the debounce. */
  pending: { scene: AutomataSceneId; at: number } | null;
  /** When to dispatch `tick` next, or null for no wake-up. */
  wakeAt: number | null;
  /** Increments on every scene change, so the consumer can key on it. */
  revision: number;
  /** Whether the latest change should be announced through the live region. */
  announce: boolean;
  /** How the canvas should render the latest change. */
  transition: "rescreen" | "cut";
  reducedMotion: boolean;
};

export function createSceneIntent(options: {
  order: readonly AutomataSceneId[];
  idle: AutomataSceneId;
  reducedMotion?: boolean;
}): SceneIntentState {
  if (!options.order.includes(options.idle)) {
    throw new RangeError(`Idle scene "${options.idle}" is not registered`);
  }
  const reducedMotion = options.reducedMotion ?? false;
  return {
    order: options.order,
    scene: options.idle,
    pending: null,
    wakeAt: null,
    revision: 0,
    // The initial scene is not a change; there is nothing to announce or play.
    announce: false,
    transition: reducedMotion ? "cut" : "rescreen",
    reducedMotion,
  };
}

const switchTo = (
  state: SceneIntentState,
  scene: AutomataSceneId,
  announce: boolean,
): SceneIntentState => {
  const settled = { ...state, pending: null, wakeAt: null };
  if (scene === state.scene) return settled;
  return {
    ...settled,
    scene,
    revision: state.revision + 1,
    announce,
    transition: state.reducedMotion ? "cut" : "rescreen",
  };
};

export function sceneIntent(
  state: SceneIntentState,
  event: SceneIntentEvent,
  now: number,
): SceneIntentState {
  switch (event.type) {
    case "hover": {
      // An unregistered scene (artwork not yet accepted) is ignored.
      if (!state.order.includes(event.scene)) return state;
      if (event.scene === state.scene) {
        return { ...state, pending: null, wakeAt: null };
      }
      const at = now + HOVER_DEBOUNCE_MS;
      return { ...state, pending: { scene: event.scene, at }, wakeAt: at };
    }
    case "hover-end":
      return state.pending ? { ...state, pending: null, wakeAt: null } : state;
    case "focus":
      if (!state.order.includes(event.scene)) return state;
      return switchTo(state, event.scene, false);
    case "control": {
      const index = state.order.indexOf(state.scene);
      const next = state.order[(index + 1) % state.order.length];
      return switchTo(state, next, true);
    }
    case "tick":
      if (!state.pending || now < state.pending.at) return state;
      return switchTo(state, state.pending.scene, false);
    case "reduced-motion":
      return {
        ...state,
        reducedMotion: event.value,
        transition: event.value ? "cut" : state.transition,
      };
  }
}
