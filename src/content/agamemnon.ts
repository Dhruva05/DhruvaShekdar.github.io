import type { AgamemnonInspectionRegion } from "@/components/home/agamemnon/agamemnon-manifest";
import type { HalftoneScene } from "@/components/home/halftone/halftone-scene";

/** Original mythic artwork; separate from the published Automata registry. */
export const agamemnonScene: HalftoneScene = {
  id: "agamemnon",
  label: "Agamemnon",
  caption: "A commander's watch",
  advanceLabel: "Show Agamemnon",
  alt: "Animated halftone portrait of Agamemnon in blackened armor and a shadowed crested helmet, carrying a round shield and a lowered sword. Restrained gold highlights trace the dark armor. The whole portrait drifts gently while a light sweep moves through its dots.",
  editions: [
    { src: "/images/odyssey/agamemnon-bronze-640.webp", width: 640, height: 960 },
    { src: "/images/odyssey/agamemnon-bronze.webp", width: 1024, height: 1536 },
  ],
  annotation: {
    box: { x: 0, y: 0, width: 1, height: 1 },
    keypoints: {},
    bones: [],
    label: "AGAMEMNON · COMMAND",
  },
  appearance: {
    background: [11, 10, 8],
    ink: {
      shadow: [20, 18, 16],
      highlight: [245, 215, 157],
      minimumCoverage: 0.42,
    },
    annotationColor: "#ce8b66",
    annotationBackground: "#0b0a08",
    showAnnotations: false,
    motion: "portrait",
  },
};

export const agamemnonPosters = [
  "/images/odyssey/agamemnon-bronze-poster-640.webp",
  "/images/odyssey/agamemnon-bronze-poster-960.webp",
] as const;

/**
 * The user's selected artwork, pinned by plan.md. The pixelated poster is the
 * finished appearance and the live fallback; the illustration beneath it is the
 * design reference. Both stay byte-identical (`agamemnon-route.test.ts`).
 */
export const agamemnonCanonical = {
  poster: {
    url: "/images/odyssey/agamemnon-bronze-poster-960.webp",
    sha256: "0a0c46d228819c795c1ab99d85992931793b1ca17313457564f46799ca543ea3",
    width: 960,
    height: 1440,
  },
  illustration: {
    url: "/images/odyssey/agamemnon-bronze.webp",
    sha256: "20ed4bf3238d277d50c8bc658834a4f7b7391a8f9a2a0cf2e221798a2bb0b01f",
    width: 1024,
    height: 1536,
  },
  master: {
    path: "audit-artifacts/odyssey/agamemnon-dark-assets/agamemnon-dark-master.png",
    sha256: "2b6d299ed18d1533bb6f822a382399a97dcf602a27de7cf008db776b5dd2a601",
  },
} as const;

/**
 * Which asset manifest the viewer loads. Points to Astra's Bronze delivery
 * in `public/agamemnon/`.
 */
export const agamemnonAsset = {
  manifest: "/agamemnon/manifest.json",
} as const;

export const agamemnonControls = {
  pause: "Pause Agamemnon animation",
  resume: "Resume Agamemnon animation",
} as const;

export const agamemnonViewerContent = {
  label: "Agamemnon",
  caption: "Fragments of a king",
  /** Describes the still poster shown before, and instead of, the 3D view. */
  posterDescription: "Still portrait of Agamemnon printed in fine bronze dots: blackened armor, a crested helmet and a heavy cloak, with a round shield and a lowered sword.",
  /** The finished sculpture; used only when a delivery manifest is loaded. */
  description: "Interactive 3D sculpture of Agamemnon printed in fine bronze dots: blackened armor, a crested helmet and a heavy cloak, with a round shield and a lowered sword. Drag or use the arrow keys to look around it.",
  /** The temporary fixture, so it can never pass for the sculpture. */
  fixtureDescription: "Temporary test geometry for the Agamemnon viewer. Plain shapes stand in for the figure, helmet, sword hand and shield; this is not the finished sculpture.",
  instructions: "Drag to rotate · Scroll or pinch to zoom",
  keyboardHint: "Arrows rotate · +/− zoom · Home resets",
  keyboardInstructions: "Arrow keys rotate. Plus and minus zoom. Inspect the helmet, sword hand or shield with the detail buttons. Full figure fits the whole sculpture. Home resets the opening view.",
  completeSculpture: "Show complete sculpture",
  discoveryProgress: "Discovered sculpture surface area",
  fitFigure: { text: "Full figure", label: "Full figure: fit the whole sculpture in view" },
  reset: "Reset view",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  /** Replaces the camera buttons after a failure; the name contains the visible text. */
  retry: { label: "Retry the 3D view", text: "Retry" },
  inspect: "Inspect sculpture details",
  focus: {
    helmet: { label: "Inspect helmet", text: "Helmet" },
    swordHand: { label: "Inspect sword hand", text: "Hand" },
    shield: { label: "Inspect shield", text: "Shield" },
  },
  loading: "Loading the 3D view. A still portrait is shown.",
  unavailable: "The 3D view is unavailable. A still portrait is shown.",
  noJavaScript: "The 3D view requires JavaScript. A still portrait is shown.",
} as const;

/**
 * First-person editorial colophon explaining why Homer's Odyssey, Agamemnon,
 * and a bronze halftone lattice anchor the portfolio's visual identity.
 */
export const agamemnonAestheticNote = {
  kicker: "Why This Aesthetic · The Odyssey",
  lead: "I have always loved Homer's ",
  workTitle: "Odyssey",
  body: " — and Agamemnon's story within it stayed with me: a commander of immense capability whose blind spots undid his return from Troy. Rendering him as cast bronze through a modern halftone dot lattice bridges classical myth and how I think about physical-world AI — timeless craft seen through discrete, computed perception.",
} as const;

export type AgamemnonRegionStudy = {
  readonly region: AgamemnonInspectionRegion;
  readonly numeral: string;
  readonly artifact: string;
  readonly domain: string;
  readonly shortEntities: string;
  readonly tooltip: string;
  readonly railTitle: string;
  readonly railCaption: string;
  readonly stageNote: string;
  readonly personalContext: string;
  readonly entities: readonly string[];
};

/**
 * Connects each inspectable sculpture study to Dhruva's verified engineering
 * and research work from `src/content/portfolio.ts`.
 */
export const agamemnonStudies = {
  kicker: "Three Studies · Click or Hover to Inspect",
  overviewNote: "Select Helmet, Hand, or Shield — or hover a highlighted role — to see how each part maps to my work.",
  overviewContext: "Each focal point on the sculpture maps to one pillar of how I build AI systems: perceiving noisy environments, acting offline at the edge, and grounding models before trust.",
  overviewTooltip: "Full figure — Physical-world AI systems overview",
  items: [
    {
      region: "helmet",
      numeral: "01",
      artifact: "Helmet",
      domain: "Perception",
      shortEntities: "WATonomous · Mini-DLSS",
      tooltip: "Helmet — Machine perception (WATonomous, Mini-DLSS)",
      railTitle: "Agamemnon · Helmet",
      railCaption: "Sight & machine perception",
      stageNote: "The helm's visor → RGB-D 3D pose at WATonomous & temporal video super-resolution in Mini-DLSS.",
      personalContext: "The Corinthian visor represents how machines perceive noisy physical spaces — RGB-D detection and 3D pose estimation for humanoid robotics at WATonomous, and multi-frame video super-resolution in Mini-DLSS.",
      entities: ["WATonomous", "Mini-DLSS"],
    },
    {
      region: "swordHand",
      numeral: "02",
      artifact: "Hand",
      domain: "Edge Execution",
      shortEntities: "Ford · Tesla",
      tooltip: "Hand — Offline edge execution (Ford, Tesla)",
      railTitle: "Agamemnon · Sword Hand",
      railCaption: "Offline edge execution",
      stageNote: "The xiphos grip → offline in-vehicle ONNX inference at Ford & 500+ daily scans at Tesla.",
      personalContext: "The bronze grip on the hilt represents reliable execution under real-world constraints — offline in-vehicle ONNX inference and typed tool calling at Ford, and offline-first factory workflows at Tesla Giga Texas.",
      entities: ["Ford", "Tesla"],
    },
    {
      region: "shield",
      numeral: "03",
      artifact: "Shield",
      domain: "Grounded ML",
      shortEntities: "Critical ML · FDA-Gemini",
      tooltip: "Shield — Grounded & reliable ML (Critical ML Lab, FDA-Gemini)",
      railTitle: "Agamemnon · Shield",
      railCaption: "Grounding & model rigor",
      stageNote: "The bronze aspis → JoLA adaptation at the Critical ML Lab & verified clinical QA in FDA-Gemini.",
      personalContext: "The embossed Argive shield represents defending models against brittle adaptation and hallucination — parameter-efficient LLM fine-tuning at the Critical ML Lab and citation-grounded evaluation in the FDA-Gemini Benchmark.",
      entities: ["Critical ML Lab", "FDA-Gemini Benchmark"],
    },
  ] as const satisfies readonly AgamemnonRegionStudy[],
} as const;

export const agamemnonEntityRegions: Readonly<Record<string, AgamemnonInspectionRegion>> = Object.fromEntries(
  agamemnonStudies.items.flatMap((study) => study.entities.map((entity) => [entity, study.region])),
);

/**
 * The single Agamemnon shell is a development route until it is promoted to
 * `/`. It must stay out of search results and the sitemap.
 */
export const agamemnonRoute = {
  path: "/agamemnon/",
  metadata: {
    title: "Agamemnon — sculpture development preview",
    robots: { index: false, follow: false },
  },
} as const;
