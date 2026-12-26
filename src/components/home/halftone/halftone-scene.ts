import type { AutomataScene } from "@/content/home";

export type HalftoneRgb = readonly [number, number, number];

/** Optional print treatment; sampling always removes the source's white paper. */
export type HalftoneAppearance = {
  background?: HalftoneRgb;
  ink?: {
    shadow: HalftoneRgb;
    highlight: HalftoneRgb;
    /** Minimum printed dot area after paper rejection; source tone is retained. */
    minimumCoverage?: number;
  };
  annotationColor?: string;
  annotationBackground?: string;
  showAnnotations?: boolean;
  /** Whole-print depth/parallax and a restrained round-to-diamond screen blend. */
  motion?: "portrait";
};

/** Automata descriptors remain assignable without changing their registry. */
export type HalftoneScene = Omit<AutomataScene, "id"> & {
  id: string;
  appearance?: HalftoneAppearance;
};

export type ResolvedHalftoneAppearance = {
  background: HalftoneRgb;
  ink: HalftoneAppearance["ink"];
  annotationColor: string;
  annotationBackground: string;
  showAnnotations: boolean;
  motion: HalftoneAppearance["motion"];
};

export function resolveHalftoneAppearance(
  appearance?: HalftoneAppearance,
): ResolvedHalftoneAppearance {
  return {
    background: appearance?.background ?? [255, 255, 255],
    ink: appearance?.ink,
    annotationColor: appearance?.annotationColor ?? "#1749cd",
    annotationBackground: appearance?.annotationBackground ?? "#ffffff",
    showAnnotations: appearance?.showAnnotations ?? true,
    motion: appearance?.motion,
  };
}

export function halftoneRgb(rgb: HalftoneRgb, alpha?: number): string {
  return alpha === undefined
    ? `rgb(${rgb.join(",")})`
    : `rgba(${rgb.join(",")},${alpha})`;
}
