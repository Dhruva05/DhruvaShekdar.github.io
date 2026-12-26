import { describe, expect, it } from "vitest";
import { PerspectiveCamera } from "three";
import { AGAMEMNON_BEACONS, projectBeacons } from "./agamemnon-beacons";

describe("AGAMEMNON_BEACONS", () => {
  it("defines the 4 key anatomical landmarks with valid coordinates", () => {
    expect(AGAMEMNON_BEACONS.length).toBe(4);
    for (const b of AGAMEMNON_BEACONS) {
      expect(b.id).toBeTruthy();
      expect(b.label).toBeTruthy();
      expect(b.lore).toBeTruthy();
      expect(b.position.length).toBe(3);
    }
  });

  it("projects 3D beacon positions into 2D viewport coordinates", () => {
    const camera = new PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    const projected = projectBeacons(AGAMEMNON_BEACONS, camera, 800, 600);
    expect(projected.length).toBe(4);
    for (const p of projected) {
      expect(typeof p.x).toBe("number");
      expect(typeof p.y).toBe("number");
      expect(typeof p.visible).toBe("boolean");
    }
  });
});
