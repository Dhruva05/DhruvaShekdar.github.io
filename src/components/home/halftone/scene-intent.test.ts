import { describe, expect, it } from "vitest";

import type { AutomataSceneId } from "@/content/home";

import {
  createSceneIntent,
  HOVER_DEBOUNCE_MS,
  sceneIntent,
  type SceneIntentEvent,
  type SceneIntentState,
} from "./scene-intent";

const ORDER: AutomataSceneId[] = ["talos", "athena", "kourai", "lynceus"];

const start = (reducedMotion = false) =>
  createSceneIntent({ order: ORDER, idle: "talos", reducedMotion });

/** Replays timed events, ticking at each `wakeAt` the way the component would. */
const run = (
  initial: SceneIntentState,
  events: [number, SceneIntentEvent][],
): SceneIntentState => {
  let state = initial;
  for (const [time, event] of events) {
    while (state.wakeAt !== null && state.wakeAt <= time) {
      state = sceneIntent(state, { type: "tick" }, state.wakeAt);
    }
    state = sceneIntent(state, event, time);
  }
  return state;
};

describe("createSceneIntent", () => {
  it("starts on the idle scene with nothing to announce", () => {
    const state = start();
    expect(state.scene).toBe("talos");
    expect(state.revision).toBe(0);
    expect(state.announce).toBe(false);
    expect(state.wakeAt).toBeNull();
  });

  it("rejects an idle scene that is not registered", () => {
    expect(() => createSceneIntent({ order: ["athena"], idle: "talos" })).toThrow(RangeError);
  });
});

describe("hover", () => {
  it("switches only after the debounce", () => {
    const hovered = sceneIntent(start(), { type: "hover", scene: "kourai" }, 1000);
    expect(hovered.scene).toBe("talos");
    expect(hovered.wakeAt).toBe(1000 + HOVER_DEBOUNCE_MS);

    const early = sceneIntent(hovered, { type: "tick" }, 1000 + HOVER_DEBOUNCE_MS - 1);
    expect(early.scene).toBe("talos");

    const settled = sceneIntent(hovered, { type: "tick" }, 1000 + HOVER_DEBOUNCE_MS);
    expect(settled.scene).toBe("kourai");
    expect(settled.revision).toBe(1);
    expect(settled.wakeAt).toBeNull();
  });

  it("does not strobe when the cursor sweeps across several entities", () => {
    const state = run(start(), [
      [0, { type: "hover", scene: "athena" }],
      [60, { type: "hover-end" }],
      [80, { type: "hover", scene: "kourai" }],
      [140, { type: "hover-end" }],
      [170, { type: "hover", scene: "lynceus" }],
      [1000, { type: "tick" }],
    ]);
    // Only the entity the cursor rested on wins, and only one change happened.
    expect(state.scene).toBe("lynceus");
    expect(state.revision).toBe(1);
  });

  it("restarts the debounce when a new entity is hovered before it settles", () => {
    const state = run(start(), [
      [0, { type: "hover", scene: "athena" }],
      [100, { type: "hover", scene: "kourai" }],
    ]);
    expect(state.pending).toEqual({ scene: "kourai", at: 100 + HOVER_DEBOUNCE_MS });
  });

  it("latches the scene after the pointer leaves", () => {
    const state = run(start(), [
      [0, { type: "hover", scene: "kourai" }],
      [400, { type: "hover-end" }],
      [5000, { type: "tick" }],
    ]);
    expect(state.scene).toBe("kourai");
  });

  it("ignores hover on the current scene and on unregistered scenes", () => {
    const same = sceneIntent(start(), { type: "hover", scene: "talos" }, 0);
    expect(same.pending).toBeNull();
    const missing = sceneIntent(start(), { type: "hover", scene: "pythia" }, 0);
    expect(missing).toEqual(start());
  });

  it("never announces a hover change", () => {
    const state = run(start(), [
      [0, { type: "hover", scene: "athena" }],
      [500, { type: "tick" }],
    ]);
    expect(state.announce).toBe(false);
  });
});

describe("focus", () => {
  it("switches immediately and quietly", () => {
    const state = sceneIntent(start(), { type: "focus", scene: "lynceus" }, 0);
    expect(state.scene).toBe("lynceus");
    expect(state.announce).toBe(false);
    expect(state.revision).toBe(1);
  });

  it("cancels a pending hover", () => {
    const state = run(start(), [
      [0, { type: "hover", scene: "athena" }],
      [50, { type: "focus", scene: "kourai" }],
      [1000, { type: "tick" }],
    ]);
    expect(state.scene).toBe("kourai");
    expect(state.revision).toBe(1);
  });

  it("does not bump the revision when focusing the current scene", () => {
    const state = sceneIntent(start(), { type: "focus", scene: "talos" }, 0);
    expect(state.revision).toBe(0);
  });
});

describe("control", () => {
  it("cycles in registration order, wrapping, and announces", () => {
    let state = start();
    const seen: AutomataSceneId[] = [];
    for (let i = 0; i < ORDER.length; i += 1) {
      state = sceneIntent(state, { type: "control" }, i);
      seen.push(state.scene);
      expect(state.announce).toBe(true);
    }
    expect(seen).toEqual(["athena", "kourai", "lynceus", "talos"]);
  });

  it("steps from wherever hover left the panel", () => {
    const state = run(start(), [
      [0, { type: "focus", scene: "kourai" }],
      [10, { type: "control" }],
    ]);
    expect(state.scene).toBe("lynceus");
  });

  it("clears the announcement once a quiet change follows", () => {
    const state = run(start(), [
      [0, { type: "control" }],
      [10, { type: "focus", scene: "lynceus" }],
    ]);
    expect(state.announce).toBe(false);
  });

  it("does nothing with a single registered scene", () => {
    const single = createSceneIntent({ order: ["athena"], idle: "athena" });
    const state = sceneIntent(single, { type: "control" }, 0);
    expect(state.revision).toBe(0);
  });
});

describe("reduced motion", () => {
  it("cuts instead of re-screening", () => {
    const state = sceneIntent(start(true), { type: "control" }, 0);
    expect(state.transition).toBe("cut");
  });

  it("follows a live preference change", () => {
    let state = sceneIntent(start(), { type: "reduced-motion", value: true }, 0);
    state = sceneIntent(state, { type: "focus", scene: "athena" }, 1);
    expect(state.transition).toBe("cut");

    state = sceneIntent(state, { type: "reduced-motion", value: false }, 2);
    state = sceneIntent(state, { type: "focus", scene: "kourai" }, 3);
    expect(state.transition).toBe("rescreen");
  });

  it("keeps the hover debounce, since strobing is not a motion preference", () => {
    const state = sceneIntent(start(true), { type: "hover", scene: "athena" }, 0);
    expect(state.scene).toBe("talos");
    expect(state.wakeAt).toBe(HOVER_DEBOUNCE_MS);
  });
});
