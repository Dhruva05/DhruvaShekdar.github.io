import { describe, expect, it } from "vitest";
import {
  azimuthQuadrant,
  calculateNeedleCoords,
  normalizeAzimuthDegrees,
  normalizePolarDegrees,
} from "./agamemnon-astrolabe-math";

describe("agamemnon-astrolabe-math", () => {
  it("normalizes azimuth radians into degrees [0, 360)", () => {
    expect(normalizeAzimuthDegrees(0)).toBe(0);
    expect(normalizeAzimuthDegrees(Math.PI / 2)).toBe(90);
    expect(normalizeAzimuthDegrees(Math.PI)).toBe(180);
    // Negative angles
    expect(normalizeAzimuthDegrees(-Math.PI / 2)).toBe(270);
    expect(normalizeAzimuthDegrees(-Math.PI)).toBe(180);
  });

  it("normalizes polar inclination into [0, 180] degrees", () => {
    expect(normalizePolarDegrees(0)).toBe(0);
    expect(normalizePolarDegrees(Math.PI / 2)).toBe(90);
    expect(normalizePolarDegrees(Math.PI)).toBe(180);
    // Clamps outliers
    expect(normalizePolarDegrees(-0.5)).toBe(0);
    expect(normalizePolarDegrees(Math.PI + 1)).toBe(180);
  });

  it("identifies correct azimuth quadrant", () => {
    expect(azimuthQuadrant(45)).toBe(0);
    expect(azimuthQuadrant(135)).toBe(1);
    expect(azimuthQuadrant(225)).toBe(2);
    expect(azimuthQuadrant(315)).toBe(3);
  });

  it("computes accurate needle coordinates on dial", () => {
    // At 0 degrees (pointing straight up / north)
    const north = calculateNeedleCoords(20, 14, 0);
    expect(north.x).toBe(20);
    expect(north.y).toBe(6);

    // At 90 degrees (pointing right / east)
    const east = calculateNeedleCoords(20, 14, 90);
    expect(east.x).toBe(34);
    expect(east.y).toBe(20);
  });
});
