export type MythicScene = "sisyphus" | "icarus" | "northstar";

export type MythicPalette = {
  background: string;
  ink: string;
  mid: string;
  faint: string;
  accent: string;
};

export const MYTHIC_CONFIG = {
  pixelSize: 2,
  maxDevicePixelRatio: 2,
  fixedStepSeconds: 1 / 60,
  maxCatchUpSteps: 4,
  pointerRadius: 22,
  maxDust: 120,
  maxFeathers: 180,
} as const;
