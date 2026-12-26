/**
 * Pure decisions of the Agamemnon viewer, kept out of the component so they can
 * be tested without WebGL. The component publishes `viewerMotion` as
 * `data-motion`; audits wait on it rather than on timeouts.
 */

export type ViewerGates = {
  readonly failed: boolean;
  readonly ready: boolean;
  readonly visible: boolean;
  readonly intersecting: boolean;
  readonly interacting: boolean;
};

export type ViewerMotion = "error" | "hidden" | "offscreen" | "loading" | "active" | "idle";

/**
 * Error wins, then the page's visibility, then the viewport: foregrounding a
 * tab must not resume a viewer that is still scrolled away. The two gates stay
 * independent booleans for that reason.
 */
export function viewerMotion(gates: ViewerGates): ViewerMotion {
  if (gates.failed) return "error";
  if (!gates.visible) return "hidden";
  if (!gates.intersecting) return "offscreen";
  if (!gates.ready) return "loading";
  return gates.interacting ? "active" : "idle";
}

/** Frames may be scheduled only for a ready viewer that a visitor can see. */
export function viewerCanDraw(gates: ViewerGates): boolean {
  return !gates.failed && gates.visible && gates.intersecting;
}

export const ORBIT_STEP = 0.14;
export const ZOOM_STEP = 1.16;

export type ViewerKeyAction =
  | { readonly kind: "orbit"; readonly azimuth: number; readonly polar: number }
  | { readonly kind: "zoom"; readonly inward: boolean }
  | { readonly kind: "reset" };

/** Arrow keys orbit, plus/minus zoom, Home resets. Modified keys stay with the browser. */
export function viewerKeyAction(key: string, modifiers: { alt?: boolean; ctrl?: boolean; meta?: boolean } = {}): ViewerKeyAction | null {
  if (modifiers.alt || modifiers.ctrl || modifiers.meta) return null;
  switch (key) {
    case "ArrowLeft": return { kind: "orbit", azimuth: -ORBIT_STEP, polar: 0 };
    case "ArrowRight": return { kind: "orbit", azimuth: ORBIT_STEP, polar: 0 };
    case "ArrowUp": return { kind: "orbit", azimuth: 0, polar: -ORBIT_STEP };
    case "ArrowDown": return { kind: "orbit", azimuth: 0, polar: ORBIT_STEP };
    case "+": case "=": return { kind: "zoom", inward: true };
    case "-": case "_": return { kind: "zoom", inward: false };
    case "Home": return { kind: "reset" };
    default: return null;
  }
}

/** Zoom stays within the manifest's bracket around the fitted distance. */
export function boundZoom(distance: number, fitDistance: number, range: { readonly min: number; readonly max: number }): number {
  return Math.max(fitDistance * range.min, Math.min(fitDistance * range.max, distance));
}
