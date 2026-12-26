"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { HalftoneCanvas } from "@/components/home/halftone/halftone-canvas";
import {
  automataScenes,
  AUTOMATA_IDLE_SCENE,
  portraitControls,
  homeIntro,
  type HomeParagraph,
  type HomeSegment,
  type AutomataSceneId,
} from "@/content/home";
import { assetPath } from "@/lib/paths";
import { createSceneIntent, sceneIntent, type SceneIntentEvent } from "./halftone/scene-intent";

const isExternal = (href: string): boolean =>
  href.startsWith("http") || href.startsWith("mailto:");

function InlineMark({ src, alt }: { src: string; alt: string }) {
  return (
    <span className="editorial-mark" aria-hidden="true">
      <Image
        src={assetPath(src)}
        alt={alt}
        width={36}
        height={36}
        // Marks sit mid-sentence in the first screenful, so a lazy swap would
        // reflow the paragraph. They are ~1.5 KB each.
        loading="eager"
      />
    </span>
  );
}

type EntityInteraction = {
  activeScene: AutomataSceneId;
  onSceneIntent: (event: SceneIntentEvent, pointerType?: string) => void;
};

/**
 * Keyboard focus is deliberate and switches the scene; focus that follows a
 * tap or click does not, because the pointer has already said what it meant.
 */
const focusedByKeyboard = (element: Element): boolean => {
  try {
    return element.matches(":focus-visible");
  } catch {
    // Without :focus-visible support the source is unknown; favour the keyboard.
    return true;
  }
};

function Segment({ segment, activeScene, onSceneIntent }: { segment: HomeSegment } & EntityInteraction) {
  if (segment.kind === "text") return <>{segment.text}</>;

  const { label, href, mark } = segment;
  const marked = mark ? <InlineMark src={mark.src} alt={mark.alt} /> : null;
  const scene = segment.scene && automataScenes.some((entry) => entry.id === segment.scene) ? segment.scene : undefined;
  const interaction = {
    className: `editorial-link${scene === activeScene ? " editorial-link--active" : ""}`,
    "data-scene-target": scene,
    onPointerEnter: (event: React.PointerEvent) => {
      if (scene) onSceneIntent({ type: "hover", scene }, event.pointerType);
    },
    onPointerLeave: () => { if (scene) onSceneIntent({ type: "hover-end" }); },
    onFocus: (event: React.FocusEvent) => {
      if (scene && focusedByKeyboard(event.currentTarget)) onSceneIntent({ type: "focus", scene });
    },
  };

  if (!href) {
    return (
      <>
        {marked}
        {label}
      </>
    );
  }

  return (
    <>
      {marked}
      {isExternal(href) ? (
        <a
          {...interaction}
          href={href}
          target="_blank"
          rel="noreferrer"
        >
          {label}
        </a>
      ) : (
        <Link {...interaction} href={href}>
          {label}
        </Link>
      )}
    </>
  );
}

function Paragraph({ paragraph, ...interaction }: { paragraph: HomeParagraph } & EntityInteraction) {
  return (
    <p>
      {paragraph.map((segment, index) => (
        <Segment
          key={`${segment.kind}-${index}-${
            segment.kind === "text" ? segment.text.slice(0, 12) : segment.label
          }`}
          segment={segment}
          {...interaction}
        />
      ))}
    </p>
  );
}

export function EditorialHome() {
  const [intent, setIntent] = useState(() => createSceneIntent({
    order: automataScenes.map((scene) => scene.id), idle: AUTOMATA_IDLE_SCENE,
  }));
  const [paused, setPaused] = useState(false);
  const desktopRef = useRef(false);
  const finePointerRef = useRef(false);
  const dispatch = useCallback((event: SceneIntentEvent) => {
    const now = performance.now();
    setIntent((current) => sceneIntent(current, event, now));
  }, []);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 769px)");
    const pointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      desktopRef.current = desktop.matches;
      finePointerRef.current = pointer.matches;
      if (!desktop.matches || !pointer.matches) dispatch({ type: "hover-end" });
      dispatch({ type: "reduced-motion", value: motion.matches });
    };
    sync();
    for (const query of [desktop, pointer, motion]) query.addEventListener("change", sync);
    return () => {
      for (const query of [desktop, pointer, motion]) query.removeEventListener("change", sync);
    };
  }, [dispatch]);
  useEffect(() => {
    if (intent.wakeAt === null) return;
    const timer = window.setTimeout(() => dispatch({ type: "tick" }), Math.max(0, intent.wakeAt - performance.now()));
    return () => window.clearTimeout(timer);
  }, [intent.wakeAt, dispatch]);
  const onSceneIntent = (event: SceneIntentEvent, pointerType?: string) => {
    // The stacked layout puts the panel below the prose, where a switch would
    // change a picture the reader cannot see. The numbered control covers it.
    if (!desktopRef.current) return;
    // Hover needs a pointer that really hovers. Keyboard focus does not: a
    // keyboard user on a touch-screen laptop still tabs through deliberately.
    if (event.type === "hover" && (!finePointerRef.current || pointerType === "touch")) return;
    dispatch(event);
  };

  const sceneIndex = Math.max(0, automataScenes.findIndex((scene) => scene.id === intent.scene));
  const scene = automataScenes[sceneIndex];
  const nextScene = automataScenes[(sceneIndex + 1) % automataScenes.length];
  const counter = `${String(sceneIndex + 1).padStart(2, "0")} / ${String(automataScenes.length).padStart(2, "0")}`;

  const advanceScene = () => {
    dispatch({ type: "control" });
  };

  return (
    <main
      id="main-content"
      className="editorial-home"
    >
      <div className="editorial-home__copy">
        <div className="editorial-home__inner">
          <div className="editorial-heading">
            <h1 className="editorial-name">{homeIntro.name}</h1>
            {automataScenes.length > 1 ? (
              <button
                type="button"
                className="editorial-refresh"
                onClick={advanceScene}
                // The visible counter leads the name so a speech-input user can
                // say what they see (WCAG 2.5.3, Label in Name).
                aria-label={`${counter}, ${nextScene.advanceLabel}`}
                title={portraitControls.advance}
              >
                <span aria-hidden="true">{counter}</span>
                <ArrowRight aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="editorial-prose">
            {homeIntro.paragraphs.map((paragraph, index) => (
              <Paragraph key={index} paragraph={paragraph} activeScene={scene.id} onSceneIntent={onSceneIntent} />
            ))}
          </div>

          <nav className="editorial-socials" aria-label="Profile links">
            {homeIntro.links.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target={isExternal(link.href) ? "_blank" : undefined}
                rel={isExternal(link.href) ? "noreferrer" : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </div>

      <div className="editorial-home__visual">
        <div className="editorial-halftone__stage">
          <picture className="editorial-halftone__fallback" aria-hidden="true">
            <source media="(max-width: 539px)" srcSet={assetPath(scene.editions[0].src)} />
            {/* Native responsive selection also supplies the canvas sampler. */}
            <img
              className="editorial-halftone__image"
              src={assetPath(scene.editions[1].src)}
              srcSet={scene.editions.map((edition) => `${assetPath(edition.src)} ${edition.width}w`).join(", ")}
              sizes="(max-width: 768px) 522px, min(30.8vw, calc(58.667vh - 42.24px))"
              width={1024}
              height={1536}
              alt=""
              decoding="async"
              loading="eager"
            />
          </picture>
          <HalftoneCanvas scene={scene} paused={paused} className="editorial-halftone" />
        </div>

        <div className="editorial-panel__rail">
          <span className="editorial-panel__identity" aria-hidden="true">
            <span className="editorial-panel__label">{scene.label}</span>
            <span className="editorial-panel__caption">{scene.caption}</span>
          </span>
          <span className="editorial-panel__rule" aria-hidden="true" />
          <button
            type="button"
            className="editorial-pause"
            onClick={() => setPaused((current) => !current)}
            aria-label={paused ? portraitControls.resume : portraitControls.pause}
            aria-pressed={paused}
            title={paused ? portraitControls.resume : portraitControls.pause}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </button>
        </div>

        {/* The canvas is decorative, so the scene is described here. */}
        <p className="editorial-visual__description">{scene.alt}</p>
        <p className="editorial-visual__description" aria-live="polite" aria-atomic="true" data-scene-announcement>
          {intent.announce ? scene.alt : ""}
        </p>
      </div>
    </main>
  );
}
