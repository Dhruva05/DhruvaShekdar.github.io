import type { MythicSceneId } from "@/components/home/halftone/mythic-rig";
import { profile } from "@/content/portfolio";

/**
 * A small square logo or monogram rendered inline, immediately before an
 * entity name, at roughly the cap height of the surrounding prose.
 */
export type HomeMark = {
  src: string;
  alt: string;
};

/**
 * The home page reads as continuous prose rather than as cards or lists, so
 * each paragraph is modelled as an ordered run of segments.
 *
 * - `text` is literal copy.
 * - `entity` is a named organization or project. It may carry an inline mark,
 *   an outbound `href`, or both. Without an `href` it renders as plain text
 *   preceded by its mark.
 */
export type HomeSegment =
  | { kind: "text"; text: string }
  | {
    kind: "entity";
    label: string;
    href?: string;
    mark?: HomeMark;
    /**
     * The automata scene this entity summons when hovered or focused. It must
     * name a scene registered in `automataScenes`; an entity without one leaves
     * the current scene in place.
     */
    scene?: AutomataSceneId;
  };

export type HomeParagraph = HomeSegment[];

export type HomeSocialLink = {
  label: string;
  href: string;
};

export type MythicSceneSource = {
  /** Which simulation to run. */
  scene: MythicSceneId;
  /**
   * Short title for the monospace rail beneath the panel. Kept to one or two
   * words: it is set at 10px with wide tracking, so anything longer wraps.
   */
  label: string;
  /** Describes the animation for users who cannot see the canvas. */
  alt: string;
  /**
   * Seconds into the loop to hold when the visitor prefers reduced motion. Pick
   * a pose that reads clearly as a still.
   */
  stillTime: number;
  /**
   * Tone overrides for the dot screen. Line art needs a low floor and a gamma
   * well below 1, because fine cross-hatching averages to light grey at this dot
   * pitch. `desaturation` near 1 keeps compression artefacts from printing as
   * stray coloured dots.
   */
  exposure?: {
    palette?: "cobalt";
    inkFloor?: number;
    gamma?: number;
    desaturation?: number;
  };
};

/**
 * Inline marks.
 *
 * `ford` and `criticalMl` are cropped from logo files already committed to this
 * repository. RBC, Tesla, WATonomous, and Waterloo have no rights-clear logo
 * here, so they use neutral serif monogram tiles instead of a scraped
 * trademark. Dropping an official file at the same path replaces the monogram
 * with no code change.
 */
export const marks = {
  ford: {
    src: "/images/marks/ford.webp",
    alt: "Ford",
  },
  criticalMl: {
    src: "/images/marks/critical-ml.webp",
    alt: "Critical Machine Learning Lab",
  },
  rbc: {
    src: "/images/marks/rbc.svg",
    alt: "RBC Capital Markets",
  },
  tesla: {
    src: "/images/marks/tesla.svg",
    alt: "Tesla",
  },
  watonomous: {
    src: "/images/marks/watonomous.svg",
    alt: "WATonomous",
  },
  waterloo: {
    src: "/images/marks/waterloo.svg",
    alt: "University of Waterloo",
  },
} satisfies Record<string, HomeMark>;

const text = (value: string): HomeSegment => ({ kind: "text", text: value });

export const homeIntro = {
  name: profile.name,
  /**
   * Read aloud, these paragraphs should sound like an introduction rather than
   * a resume. Keep every claim traceable to `src/content/portfolio.ts`.
   */
  paragraphs: [
    [
      text("I build AI systems for the physical world. Currently on the A.I. team at "),
      {
        kind: "entity",
        label: "Ford",
        href: "https://www.ford.com",
        mark: marks.ford,
        scene: "talos",
      },
      text(", working on offline, in-vehicle inference, and researching model adaptation at the "),
      {
        kind: "entity",
        label: "Critical ML Lab",
        href: "https://criticalml.org",
        mark: marks.criticalMl,
        scene: "athena",
      },
      text("."),
    ],
    [
      text("Most recently, I finished as an AI Engineer at "),
      {
        kind: "entity",
        label: "RBC Capital Markets",
        href: "https://www.rbccm.com",
        mark: marks.rbc,
      },
      text(", shipping real agent solutions to private Global Markets teams: Debt Capital Markets, the Risk Solutions Group, and Senior Relationship Management."),
    ],
    [
      text("Previously, I built offline-first software at "),
      {
        kind: "entity",
        label: "Tesla",
        href: "https://www.tesla.com",
        mark: marks.tesla,
      },
      text(" Giga Texas. I lead humanoid perception at "),
      {
        kind: "entity",
        label: "WATonomous",
        href: "https://www.watonomous.ca",
        mark: marks.watonomous,
        scene: "kourai",
      },
      text(" and study Mechatronics Engineering at "),
      {
        kind: "entity",
        label: "Waterloo",
        href: "https://uwaterloo.ca",
        mark: marks.waterloo,
      },
      text("."),
    ],
    [
      text("I build for real-world constraints. Recent projects include "),
      {
        kind: "entity",
        label: "Mini-DLSS",
        href: "/projects/mini-dlss",
        scene: "lynceus",
      },
      text(", a temporal video super-resolution pipeline, and the "),
      {
        kind: "entity",
        label: "FDA-Gemini Benchmark",
        href: "/projects/fda-gemini-benchmark",
      },
      text(" for grounded clinical question answering."),
    ],
  ] satisfies HomeParagraph[],
  links: [
    { label: "github", href: "https://github.com/Dhruva05" },
    {
      label: "linkedin",
      href: "https://www.linkedin.com/in/dhruva-shekdar-906573280/",
    },
    {
      label: "resume",
      href: "https://drive.google.com/file/d/1BftZPhvnSqCXvA4zlN97Al6nff7yuFhL/view?usp=share_link",
    },
    { label: "email", href: `mailto:${profile.email}` },
  ] satisfies HomeSocialLink[],
};

/**
 * The animated mythic scenes shown in the visual panel. The refresh control
 * beside the name advances through this list in order.
 *
 * The artwork lives in `public/images/mythic` as layer sheets, and each scene
 * animates those layers independently before the halftone screen samples the
 * result. Motion is defined in
 * `src/components/home/halftone/mythic-scene.ts`.
 *
 * Retired. Nothing on the live page renders this set; `automataScenes` below
 * drives `HalftoneCanvas`. It stays, with its layer sheets, only until task G10
 * removes it after the user confirms cleanup. Do not add a scene here.
 */
const INK_EXPOSURE = {
  palette: "cobalt",
  inkFloor: 0.06,
  gamma: 0.55,
  desaturation: 0.94,
} as const;

export const mythicScenes: MythicSceneSource[] = [
  {
    scene: "sisyphus",
    label: "Sisyphus",
    alt: "Animated ink illustration of Sisyphus pushing his boulder up a hill, losing it near the crest, and beginning again",
    // Mid-climb, with the figure braced against the rock.
    stillTime: 4,
    exposure: INK_EXPOSURE,
  },
  {
    scene: "icarus",
    label: "Icarus",
    alt: "Animated ink illustration of Icarus beating his wings to hold altitude, then tumbling as they go slack and he falls",
    // Mid-soar, at the bottom of a downstroke, before the wax gives out.
    stillTime: 2,
    exposure: INK_EXPOSURE,
  },
];

/* --- Portrait scenes ---------------------------------------------------- */

/**
 * Retired: the four generated illustrations the automata scenes replaced.
 * Nothing on the live page cycles them; they stay until task G10.
 *
 * These are finished 2:3 images with opaque white grounds, not the transparent
 * layer sheets above: there is nothing to articulate, so a portrait scene is a
 * single asset placed by `portrait-frame.ts` and screened by `portrait-field.ts`.
 * Athena leads because it is the strongest portrait of the four.
 */
export type PortraitSceneId = "athena" | "sisyphus" | "icarus" | "atlas";

export type PortraitAsset = {
  /**
   * Bare public path. Pass it through `assetPath` at the point of use; storing
   * the prefixed URL here would bake the local base path into content.
   */
  src: string;
  width: number;
  height: number;
};

export type PortraitScene = {
  id: PortraitSceneId;
  /**
   * Short title for the monospace rail beneath the panel, at 10px with wide
   * tracking. One word: the rail is a single flex line beside the rule.
   */
  label: string;
  /**
   * Second line of the rail. Names the idea the image carries, so the rail says
   * something the label does not.
   */
  caption: string;
  /**
   * Describes what the panel actually shows and how it moves, for anyone who
   * cannot see the canvas. Written against the renderer this integration builds:
   * a screened still that drifts and re-screens. It must not claim the walking,
   * falling, or wingbeat action the layered scenes used to animate.
   */
  alt: string;
  /** Accessible name for the control that advances to this scene. */
  advanceLabel: string;
  /**
   * Delivery editions, smallest first. The renderer picks the first edition at
   * least as wide as the panel needs in device pixels, so a phone never decodes
   * the 1024px master edition.
   */
  editions: [PortraitAsset, PortraitAsset];
};

/**
 * Tone for the portraits, distinct from `INK_EXPOSURE` on purpose.
 *
 * The layer sheets are cross-hatched line art that averages to light grey at a
 * 3.4px pitch, so they need their mid-tones pulled hard upward and their colour
 * discarded. These illustrations arrive already shaded, with a restrained
 * magenta accent; the same curve flattens the modelled form and throws away the
 * colour they were generated for. Values track `DARK_SUBJECT_TONE` in
 * `halftone-field.ts`, which is the documented starting point for a dark subject
 * on light paper.
 */
export const PORTRAIT_TONE = {
  inkFloor: 0.16,
  gamma: 0.85,
  desaturation: 0.22,
} as const;

const portraitEditions = (slug: string): PortraitScene["editions"] => [
  {
    src: `/images/mythic/generated/${slug}-cobalt-640.webp`,
    width: 640,
    height: 960,
  },
  {
    src: `/images/mythic/generated/${slug}-cobalt.webp`,
    width: 1024,
    height: 1536,
  },
];

export const portraitScenes: PortraitScene[] = [
  {
    id: "athena",
    label: "Athena",
    caption: "Wisdom",
    alt: "Halftone portrait of Athena in a crested helmet and classical drapery, drifting slowly behind a shifting screen of cobalt dots",
    advanceLabel: "Show Athena",
    editions: portraitEditions("athena"),
  },
  {
    id: "sisyphus",
    label: "Sisyphus",
    caption: "The ascent",
    alt: "Halftone illustration of Sisyphus bracing both hands against a boulder on a steep slope, drifting slowly behind a shifting screen of cobalt dots",
    advanceLabel: "Show Sisyphus",
    editions: portraitEditions("sisyphus"),
  },
  {
    id: "icarus",
    label: "Icarus",
    caption: "Flight",
    alt: "Halftone illustration of Icarus aloft on two wide feathered wings with drapery trailing, drifting slowly behind a shifting screen of cobalt dots",
    advanceLabel: "Show Icarus",
    editions: portraitEditions("icarus"),
  },
  {
    id: "atlas",
    label: "Atlas",
    caption: "The burden",
    alt: "Halftone illustration of Atlas kneeling to carry a celestial sphere on his shoulders and hands, drifting slowly behind a shifting screen of cobalt dots",
    advanceLabel: "Show Atlas",
    editions: portraitEditions("atlas"),
  },
];

/**
 * Accessible names for the panel's two controls.
 *
 * The visible control is a number and a glyph, so its accessible name is the
 * only thing that explains it. `advance` is a fallback for the generic case;
 * prefer the next scene's own `advanceLabel` when the cycle position is known.
 */
export const portraitControls = {
  advance: "Show the next illustration",
  pause: "Pause the illustration",
  resume: "Resume the illustration",
} as const;

/* --- Automata scenes ----------------------------------------------------- */

/**
 * Myths of made minds, each screened into dots and then annotated as a machine
 * would see it: a scan, a detection box, a pose skeleton, and a label. See
 * `docs/automata-plan.md` for the concept, the scene map, and the task split.
 *
 * These are the live scenes: `HalftoneCanvas` renders them, and entities in the
 * prose summon them. `portraitScenes` above is retired. It stays, with its
 * Sisyphus, Icarus, and Atlas editions, only until task G10 removes it after the
 * user confirms cleanup. Athena's editions are shared by both lists.
 */
export type AutomataSceneId =
  | "talos"
  | "athena"
  | "kourai"
  | "lynceus"
  | "hephaestus"
  | "pythia";

/** Normalised 0..1 coordinates in the asset's own 2:3 frame. */
export type Point = { x: number; y: number };

export type SceneAnnotation = {
  /** Detection box in normalised asset coordinates. Contains every keypoint. */
  box: { x: number; y: number; width: number; height: number };
  keypoints: Record<string, Point>;
  /**
   * Parent → child pairs, in draw order. The first bone's parent is the root;
   * every later parent must already have been drawn, so the skeleton grows
   * outward from one point instead of appearing in scattered strokes.
   */
  bones: [string, string][];
  /**
   * Mono label typed above the box. Two or three upper-case words, no numbers:
   * the overlay is an illustration, not inference, so it carries no scores.
   */
  label: string;
};

export type AutomataScene = {
  id: AutomataSceneId;
  /** One word for the 10px tracked rail. */
  label: string;
  /** Second rail line: the idea the scene stands for in Dhruva's work. */
  caption: string;
  /** What the panel shows and how it moves, for anyone who cannot see it. */
  alt: string;
  /** Accessible name for the control that advances to this scene. */
  advanceLabel: string;
  editions: [PortraitAsset, PortraitAsset];
  annotation: SceneAnnotation;
};

type AutomataCopy = Pick<AutomataScene, "label" | "caption" | "alt" | "advanceLabel"> & {
  overlayLabel: string;
};

/**
 * Copy for every planned scene, including those whose artwork is not generated
 * yet, so the words are settled before the pictures arrive.
 *
 * Honesty rules, pinned by `home.test.ts`:
 * - The overlay is described as stylised. It shows no confidence, accuracy, or
 *   latency, because none would be real.
 * - Figures hold a pose. Nothing here claims walking, flight, or a hammer
 *   stroke that the renderer cannot perform on a still.
 *
 * Alt text for Talos, Kourai, and Lynceus describes their accepted artwork
 * (task O5). The Kourai are golden in myth but steel-blue here, so the alt says
 * neither. Hephaestus and Pythia still describe the pose their prompts ask for;
 * task O9 checks them against their art.
 */
export const automataSceneCopy: Record<AutomataSceneId, AutomataCopy> = {
  talos: {
    label: "Talos",
    caption: "Autonomy",
    overlayLabel: "TALOS · PATROL",
    alt: "Halftone illustration of Talos, the bronze automaton of Crete, caught mid-stride with a stone in one hand, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace his body",
    advanceLabel: "Show Talos",
  },
  athena: {
    label: "Athena",
    caption: "Wisdom",
    overlayLabel: "ATHENA · COUNSEL",
    alt: "Halftone portrait of Athena in a crested helmet and classical drapery, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace her head and shoulders",
    advanceLabel: "Show Athena",
  },
  kourai: {
    label: "Kourai",
    caption: "Embodiment",
    overlayLabel: "KOURAI · ATTEND",
    alt: "Halftone illustration of one of the Kourai, the mechanical maidens Hephaestus built as attendants, offering a small bowl in one outstretched hand, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace her body",
    advanceLabel: "Show the Kourai",
  },
  lynceus: {
    label: "Lynceus",
    caption: "Sight",
    overlayLabel: "LYNCEUS · SEE",
    alt: "Halftone illustration of Lynceus the Argonaut shading his eyes with one hand and gazing into the distance, one foot raised on a rock, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace his body",
    advanceLabel: "Show Lynceus",
  },
  hephaestus: {
    label: "Hephaestus",
    caption: "Production",
    overlayLabel: "HEPHAESTUS · FORGE",
    alt: "Halftone illustration of Hephaestus at his anvil with a hammer held ready, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace his body",
    advanceLabel: "Show Hephaestus",
  },
  pythia: {
    label: "Pythia",
    caption: "Grounding",
    overlayLabel: "PYTHIA · ANSWER",
    alt: "Halftone illustration of Pythia, the oracle of Delphi, seated on her tripod with a laurel branch, screened in cobalt dots while a scanline passes and a stylised detection box and pose skeleton trace her body",
    advanceLabel: "Show Pythia",
  },
};

/**
 * Annotations, measured against the 640 × 960 editions with a 5% grid, then
 * checked by rendering every keypoint over its joint at 2× zoom (task O5).
 * `mythic-motion-audit.mjs --pass annotations` re-renders them from the live
 * page and fails any keypoint that lands on the white ground instead of the
 * figure (task G7).
 *
 * Sides are anatomical, as a pose model names them: a figure's right is on the
 * viewer's left when the torso faces out of the picture. Each full figure
 * shares one limb tree rooted at the pelvis, so the skeleton grows up the
 * spine, out along the arms, and down the legs in the same order every time.
 * Visible mechanical hinges anchor Talos's joints. Covered joints are inferred
 * from the pose, not measured ground truth; Athena's neck is the neck base.
 */
const LIMB_BONES: SceneAnnotation["bones"] = [
  ["pelvis", "neck"],
  ["neck", "head"],
  ["neck", "shoulderRight"],
  ["shoulderRight", "elbowRight"],
  ["elbowRight", "wristRight"],
  ["neck", "shoulderLeft"],
  ["shoulderLeft", "elbowLeft"],
  ["elbowLeft", "wristLeft"],
  ["pelvis", "hipRight"],
  ["hipRight", "kneeRight"],
  ["kneeRight", "ankleRight"],
  ["pelvis", "hipLeft"],
  ["hipLeft", "kneeLeft"],
  ["kneeLeft", "ankleLeft"],
];

/**
 * Talos is caught mid-stride, so his box is the widest of the three full figures
 * and nearly meets the top of the frame.
 */
const talosAnnotation: SceneAnnotation = {
  box: { x: 0.1, y: 0.01, width: 0.835, height: 0.93 },
  keypoints: {
    pelvis: { x: 0.49, y: 0.47 },
    neck: { x: 0.525, y: 0.148 },
    head: { x: 0.555, y: 0.065 },
    shoulderRight: { x: 0.35, y: 0.19 },
    elbowRight: { x: 0.225, y: 0.302 },
    wristRight: { x: 0.17, y: 0.445 },
    shoulderLeft: { x: 0.625, y: 0.215 },
    elbowLeft: { x: 0.66, y: 0.36 },
    wristLeft: { x: 0.785, y: 0.44 },
    hipRight: { x: 0.44, y: 0.5 },
    kneeRight: { x: 0.365, y: 0.655 },
    ankleRight: { x: 0.19, y: 0.815 },
    hipLeft: { x: 0.55, y: 0.5 },
    kneeLeft: { x: 0.628, y: 0.619 },
    ankleLeft: { x: 0.7, y: 0.87 },
  },
  bones: LIMB_BONES,
  label: automataSceneCopy.talos.overlayLabel,
};

/**
 * The kore offers a bowl with her right hand. Her hips sit under the peplos
 * overfold, so they are placed from the visible thighs and the waist; her knees
 * show through the drapery.
 */
const kouraiAnnotation: SceneAnnotation = {
  box: { x: 0.09, y: 0.06, width: 0.745, height: 0.88 },
  keypoints: {
    pelvis: { x: 0.53, y: 0.45 },
    neck: { x: 0.5, y: 0.2 },
    head: { x: 0.485, y: 0.125 },
    shoulderRight: { x: 0.405, y: 0.225 },
    elbowRight: { x: 0.32, y: 0.31 },
    wristRight: { x: 0.21, y: 0.265 },
    shoulderLeft: { x: 0.62, y: 0.225 },
    elbowLeft: { x: 0.67, y: 0.365 },
    wristLeft: { x: 0.76, y: 0.46 },
    hipRight: { x: 0.475, y: 0.465 },
    kneeRight: { x: 0.515, y: 0.64 },
    ankleRight: { x: 0.41, y: 0.87 },
    hipLeft: { x: 0.585, y: 0.465 },
    kneeLeft: { x: 0.6, y: 0.655 },
    ankleLeft: { x: 0.585, y: 0.875 },
  },
  bones: LIMB_BONES,
  label: automataSceneCopy.kourai.overlayLabel,
};

/**
 * Lynceus shades his eyes with his right hand, left foot raised on a rock.
 * His head point sits on the eye rather than the skull centre: sight is the
 * whole scene.
 */
const lynceusAnnotation: SceneAnnotation = {
  box: { x: 0.16, y: 0.105, width: 0.71, height: 0.77 },
  keypoints: {
    pelvis: { x: 0.5, y: 0.46 },
    neck: { x: 0.45, y: 0.235 },
    head: { x: 0.405, y: 0.163 },
    shoulderRight: { x: 0.35, y: 0.255 },
    elbowRight: { x: 0.197, y: 0.215 },
    wristRight: { x: 0.29, y: 0.155 },
    shoulderLeft: { x: 0.58, y: 0.27 },
    elbowLeft: { x: 0.655, y: 0.385 },
    wristLeft: { x: 0.73, y: 0.47 },
    hipRight: { x: 0.43, y: 0.48 },
    kneeRight: { x: 0.375, y: 0.61 },
    ankleRight: { x: 0.37, y: 0.8 },
    hipLeft: { x: 0.55, y: 0.49 },
    kneeLeft: { x: 0.66, y: 0.55 },
    ankleLeft: { x: 0.64, y: 0.715 },
  },
  bones: LIMB_BONES,
  label: automataSceneCopy.lynceus.overlayLabel,
};

/**
 * Athena is a bust, so there are no limbs to trace. The skeleton climbs the
 * profile from the base of the neck to the helmet, forks into the crest, and
 * then spans the shoulders. Her head turns to the viewer's left but her
 * shoulders face out of the picture, so the brooch shoulder, on the viewer's
 * left, is her right.
 */
const athenaAnnotation: SceneAnnotation = {
  box: { x: 0.05, y: 0.02, width: 0.89, height: 0.95 },
  keypoints: {
    neck: { x: 0.47, y: 0.67 },
    chin: { x: 0.345, y: 0.548 },
    nose: { x: 0.305, y: 0.452 },
    brow: { x: 0.335, y: 0.372 },
    crown: { x: 0.5, y: 0.17 },
    crestTop: { x: 0.47, y: 0.023 },
    crestTail: { x: 0.79, y: 0.55 },
    shoulderRight: { x: 0.23, y: 0.66 },
    shoulderLeft: { x: 0.82, y: 0.73 },
  },
  bones: [
    ["neck", "chin"],
    ["chin", "nose"],
    ["nose", "brow"],
    ["brow", "crown"],
    ["crown", "crestTop"],
    ["crown", "crestTail"],
    ["neck", "shoulderRight"],
    ["neck", "shoulderLeft"],
  ],
  label: automataSceneCopy.athena.overlayLabel,
};

const automataScene = (
  id: AutomataSceneId,
  annotation: SceneAnnotation,
): AutomataScene => {
  const { label, caption, alt, advanceLabel } = automataSceneCopy[id];
  return { id, label, caption, alt, advanceLabel, editions: portraitEditions(id), annotation };
};

/**
 * Registered scenes, in the order the numbered control cycles them. This is
 * also the order their entities appear in the prose: Ford, Critical ML Lab,
 * WATonomous, Mini-DLSS.
 *
 * Only scenes with accepted artwork belong here. Hephaestus and Pythia join in
 * task O9.
 */
export const automataScenes: AutomataScene[] = [
  automataScene("talos", talosAnnotation),
  automataScene("athena", athenaAnnotation),
  automataScene("kourai", kouraiAnnotation),
  automataScene("lynceus", lynceusAnnotation),
];

/**
 * The scene shown before any entity is hovered. Talos states the thesis, AI
 * for the physical world, before a word is read. If his artwork is ever
 * withdrawn, Athena takes the slot; switching is this one line.
 */
export const AUTOMATA_IDLE_SCENE: AutomataSceneId = "talos";
