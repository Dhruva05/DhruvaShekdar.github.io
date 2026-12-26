/** Small numeric helpers shared by the scene simulation. */

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Deterministic pseudo-noise in -1..1.
 *
 * Used for small organic offsets that must be identical on every replay of the
 * same timestamp, which `Math.random` could not provide.
 */
export function seededNoise(value: number, seed = 0): number {
  const raw = Math.sin(value * 12.9898 + seed * 78.233) * 43758.5453;
  return (raw - Math.floor(raw)) * 2 - 1;
}
