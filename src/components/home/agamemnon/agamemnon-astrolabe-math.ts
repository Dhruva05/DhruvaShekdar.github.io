/**
 * Pure mathematical calculations for the Greek Astrolabe / Orbit Compass.
 */

/** Normalizes any radian angle into degrees in the range [0, 360). */
export function normalizeAzimuthDegrees(azimuthRadians: number): number {
  const rawDeg = (azimuthRadians * 180) / Math.PI;
  return Math.round(((rawDeg % 360) + 360) % 360);
}

/** Normalizes polar inclination in radians into degrees [0, 180]. */
export function normalizePolarDegrees(polarRadians: number): number {
  const deg = Math.round((polarRadians * 180) / Math.PI);
  return Math.max(0, Math.min(180, deg));
}

/** Computes which quadrant [Q0, Q1, Q2, Q3] the azimuth falls into. */
export function azimuthQuadrant(degrees: number): 0 | 1 | 2 | 3 {
  const normalized = ((degrees % 360) + 360) % 360;
  if (normalized < 90) return 0;
  if (normalized < 180) return 1;
  if (normalized < 270) return 2;
  return 3;
}

/** Computes the 2D needle tip endpoint on a circular dial. */
export function calculateNeedleCoords(
  center: number,
  radius: number,
  degrees: number,
): { x: number; y: number } {
  const rad = (degrees - 90) * (Math.PI / 180);
  return {
    x: Math.round((center + Math.cos(rad) * radius) * 100) / 100,
    y: Math.round((center + Math.sin(rad) * radius) * 100) / 100,
  };
}
