"use client";

import { useMemo } from "react";
import {
  calculateNeedleCoords,
  normalizeAzimuthDegrees,
  normalizePolarDegrees,
} from "./agamemnon-astrolabe-math";

export type AgamemnonAstrolabeProps = {
  readonly azimuth: number;
  readonly polar: number;
  readonly visitedQuadrants?: readonly boolean[];
  readonly size?: number;
  readonly showLabel?: boolean;
};

/**
 * Ancient Greek Astrolabe / Orbit Compass:
 * Circular navigational instrument displaying sculpture orbit heading and
 * quadrant coverage radar.
 */
export function AgamemnonAstrolabe({
  azimuth,
  polar,
  visitedQuadrants = [true, false, false, false],
  size = 40,
  showLabel = true,
}: AgamemnonAstrolabeProps) {
  const degrees = useMemo(() => normalizeAzimuthDegrees(azimuth), [azimuth]);
  const polarDeg = useMemo(() => normalizePolarDegrees(polar), [polar]);

  const center = size / 2;
  const radius = center - 3;
  const needleRadius = radius * 0.72;

  const needle = useMemo(
    () => calculateNeedleCoords(center, needleRadius, degrees),
    [center, needleRadius, degrees],
  );

  const elevationNorm = Math.max(0, Math.min(1, polar / Math.PI));
  const elevationY = center + (elevationNorm - 0.5) * radius * 0.7;

  return (
    <div
      className="agamemnon-astrolabe"
      role="img"
      aria-label={`Astrolabe orbit compass: ${degrees}° azimuth, ${polarDeg}° polar`}
      title={`Orbit heading: ${degrees}°, altitude: ${polarDeg}°`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="agamemnon-astrolabe__dial"
      >
        {/* Outer dial ring */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          className="agamemnon-astrolabe__ring"
        />

        {/* 4 Quadrants */}
        <path
          d={`M ${center} ${center - radius} A ${radius} ${radius} 0 0 1 ${center + radius} ${center} L ${center} ${center} Z`}
          className={`agamemnon-astrolabe__quadrant ${visitedQuadrants[0] ? "is-visited" : ""}`}
        />
        <path
          d={`M ${center + radius} ${center} A ${radius} ${radius} 0 0 1 ${center} ${center + radius} L ${center} ${center} Z`}
          className={`agamemnon-astrolabe__quadrant ${visitedQuadrants[1] ? "is-visited" : ""}`}
        />
        <path
          d={`M ${center} ${center + radius} A ${radius} ${radius} 0 0 1 ${center - radius} ${center} L ${center} ${center} Z`}
          className={`agamemnon-astrolabe__quadrant ${visitedQuadrants[2] ? "is-visited" : ""}`}
        />
        <path
          d={`M ${center - radius} ${center} A ${radius} ${radius} 0 0 1 ${center} ${center - radius} L ${center} ${center} Z`}
          className={`agamemnon-astrolabe__quadrant ${visitedQuadrants[3] ? "is-visited" : ""}`}
        />

        {/* Cardinal tick marks */}
        <line x1={center} y1={center - radius} x2={center} y2={center - radius + 3} className="agamemnon-astrolabe__tick" />
        <line x1={center + radius} y1={center} x2={center + radius - 3} y2={center} className="agamemnon-astrolabe__tick" />
        <line x1={center} y1={center + radius} x2={center} y2={center + radius - 3} className="agamemnon-astrolabe__tick" />
        <line x1={center - radius} y1={center} x2={center - radius + 3} y2={center} className="agamemnon-astrolabe__tick" />

        {/* Elevation altitude axis */}
        <line x1={center} y1={center - radius * 0.5} x2={center} y2={center + radius * 0.5} className="agamemnon-astrolabe__axis" />
        <circle cx={center} cy={elevationY} r={1.5} className="agamemnon-astrolabe__elevation-dot" />

        {/* Azimuth needle */}
        <line
          x1={center}
          y1={center}
          x2={needle.x}
          y2={needle.y}
          className="agamemnon-astrolabe__needle"
        />
        <circle cx={center} cy={center} r={2} className="agamemnon-astrolabe__pivot" />
      </svg>
      {showLabel && <span className="agamemnon-astrolabe__label">{degrees}°</span>}
    </div>
  );
}
