import { describe, expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import { AgamemnonParticleField } from "./agamemnon-particles";

describe("AgamemnonParticleField", () => {
  it("initializes geometry attributes and uniforms correctly", () => {
    const bounds = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
    const field = new AgamemnonParticleField({ count: 50, bounds });

    expect(field.points).toBeDefined();
    expect(field.points.geometry.getAttribute("position")).toBeDefined();
    expect(field.points.geometry.getAttribute("aColor")).toBeDefined();
    expect(field.points.geometry.getAttribute("aSize")).toBeDefined();
    expect(field.points.geometry.getAttribute("position").count).toBe(50);

    // Initial time uniform is zero
    expect(field.points.material.uniforms.uTime.value).toBe(0);

    field.dispose();
  });

  it("updates simulation uniforms without allocating", () => {
    const field = new AgamemnonParticleField({ count: 20 });

    field.update(0.016, { x: 0.5, y: -0.2 }, 2.0, false);
    expect(field.points.material.uniforms.uTime.value).toBeCloseTo(0.016, 3);
    expect(field.points.material.uniforms.uPointer.value[0]).toBe(0.5);
    expect(field.points.material.uniforms.uPointer.value[1]).toBe(-0.2);
    expect(field.points.material.uniforms.uPixelRatio.value).toBe(2.0);

    // When reduced motion is enabled, time is frozen
    const prevTime = field.points.material.uniforms.uTime.value;
    field.update(0.032, { x: 0.1, y: 0.1 }, 1.0, true);
    expect(field.points.material.uniforms.uTime.value).toBe(prevTime);

    field.dispose();
  });

  it("safely handles disposal idempotently", () => {
    const field = new AgamemnonParticleField({ count: 10 });
    field.dispose();
    expect(() => field.dispose()).not.toThrow();
  });
});
