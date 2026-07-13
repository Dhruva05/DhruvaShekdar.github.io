import { describe, expect, it } from "vitest";

import {
  createMythicScene,
  northStarWaveY,
  updateMythicScene,
} from "./scenes";

describe("north star scene", () => {
  it("creates a ship driven by independent spring state", () => {
    const scene = createMythicScene("northstar", 160, 240);

    expect(scene.kind).toBe("northstar");
    if (scene.kind !== "northstar") return;

    expect(Number.isFinite(northStarWaveY(scene, scene.ship.position.x))).toBe(
      true,
    );
    expect(scene.starPulse.value).toBe(1);
    expect(scene.sailFlex.value).toBe(0);
  });

  it("keeps the procedural wave and ship simulation finite", () => {
    const scene = createMythicScene("northstar", 160, 240);
    for (let frame = 0; frame < 600; frame += 1) {
      updateMythicScene(scene, 1 / 60);
    }
    if (scene.kind !== "northstar") return;

    expect(Number.isFinite(scene.ship.position.x)).toBe(true);
    expect(Number.isFinite(scene.ship.position.y)).toBe(true);
    expect(Number.isFinite(scene.pitch.value)).toBe(true);
    expect(Number.isFinite(scene.waveTravel.value)).toBe(true);
    expect(scene.foam.length).toBeLessThanOrEqual(120);
  });
});

