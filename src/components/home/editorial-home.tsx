"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { MythicPixelCanvas } from "@/components/home/mythic-animation/mythic-pixel-canvas";
import type { MythicScene } from "@/components/home/mythic-animation/config";
import { experiences, profile, projects } from "@/content/portfolio";

type View = "home" | "experience" | "work" | "about";

const viewFromHash = (hash: string): View => {
  const view = hash.replace("#", "");
  return view === "experience" || view === "work" || view === "about"
    ? view
    : "home";
};

const visuals: Record<View, { scene: MythicScene; label: string }> = {
  home: {
    scene: "sisyphus",
    label: "Sisyphus / momentum against gravity",
  },
  experience: {
    scene: "sisyphus",
    label: "Sisyphus / persistence under load",
  },
  work: {
    scene: "icarus",
    label: "Icarus / lift yielding to gravity",
  },
  about: {
    scene: "northstar",
    label: "North star / a fixed point for navigation",
  },
};

const sceneLabels: Record<MythicScene, string> = {
  sisyphus: "Sisyphus / momentum against gravity",
  icarus: "Icarus / lift yielding to gravity",
  northstar: "North star / a fixed point for navigation",
};

const viewHeadings: Record<Exclude<View, "home">, string> = {
  experience: "Experience",
  work: "Selected work",
  about: "About",
};

export function EditorialHome() {
  const [activeView, setActiveView] = useState<View>("home");
  const [sceneOverride, setSceneOverride] = useState<MythicScene | null>(null);
  const [paused, setPaused] = useState(false);
  const copyRef = useRef<HTMLDivElement>(null);
  const homeHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const syncView = () => {
      setActiveView(viewFromHash(window.location.hash));
      setSceneOverride(null);
    };
    syncView();
    window.addEventListener("hashchange", syncView);
    return () => window.removeEventListener("hashchange", syncView);
  }, []);

  useEffect(() => {
    if (activeView === "home") return;
    const frame = window.requestAnimationFrame(() => {
      detailHeadingRef.current?.focus({ preventScroll: true });
      detailHeadingRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeView]);

  const selectView = (view: View) => {
    setActiveView(view);
    setSceneOverride(null);
  };

  const closeView = () => {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    setActiveView("home");
    setSceneOverride(null);
    window.requestAnimationFrame(() => {
      copyRef.current?.scrollTo({ top: 0, behavior: "auto" });
      homeHeadingRef.current?.focus({ preventScroll: true });
    });
  };
  const visual = visuals[activeView];
  const activeScene = sceneOverride ?? visual.scene;
  const activeSceneLabel =
    activeScene === visual.scene ? visual.label : sceneLabels[activeScene];

  return (
    <main id="main-content" className="editorial-home">
      <span id="experience" className="editorial-anchor" aria-hidden="true" />
      <span id="work" className="editorial-anchor" aria-hidden="true" />
      <span id="about" className="editorial-anchor" aria-hidden="true" />
      <div ref={copyRef} className="editorial-home__copy">
        <div className="editorial-home__inner">
          <header className="editorial-intro">
            <h1 ref={homeHeadingRef} tabIndex={-1}>
              {profile.name}
            </h1>
            <p className="editorial-intro__lead">
              I build reliable AI systems for the physical world—on-device
              inference, robotics, and computer vision. I study Mechatronics
              Engineering at Waterloo. Dhruva means “north star.”
            </p>

            <nav className="editorial-intro__actions" aria-label="Explore portfolio">
              <a href="#work" onClick={() => selectView("work")}>
                Selected work
              </a>
              <a href="#experience" onClick={() => selectView("experience")}>
                Experience
              </a>
              <a href="#about" onClick={() => selectView("about")}>
                About
              </a>
            </nav>
          </header>

          {activeView !== "home" ? (
            <section
              key={activeView}
              className="editorial-detail"
              aria-labelledby={`editorial-${activeView}-heading`}
            >
              <div className="editorial-detail__heading">
                <h2
                  ref={detailHeadingRef}
                  id={`editorial-${activeView}-heading`}
                  tabIndex={-1}
                >
                  {viewHeadings[activeView]}
                </h2>
                <button type="button" onClick={closeView}>
                  close
                </button>
              </div>

              {activeView === "experience" ? (
                <ol className="editorial-list">
                  {experiences.map((experience) => (
                    <li key={experience.organization}>
                      <span>{experience.period}</span>
                      <div>
                        <h3>{experience.organization}</h3>
                        <p>{experience.role}</p>
                        <p>{experience.summary}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}

              {activeView === "work" ? (
                <ol className="editorial-list editorial-list--projects">
                  {projects.map((project) => (
                    <li key={project.slug}>
                      <span>{project.metrics[0]?.value}</span>
                      <div>
                        <h3>{project.title}</h3>
                        <p>{project.summary}</p>
                        <div className="editorial-list__links">
                          {project.caseStudyHref ? (
                            <Link href={project.caseStudyHref}>
                              Case study <ArrowUpRight aria-hidden="true" />
                            </Link>
                          ) : null}
                          {project.links.map((link) => (
                            <Link
                              key={link.label}
                              href={link.href}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {link.label} <ArrowUpRight aria-hidden="true" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}

              {activeView === "about" ? (
                <div className="editorial-about">
                  <p>
                    I study Mechatronics Engineering at Waterloo with an
                    Artificial Intelligence option. My work tends to sit at the
                    seam between model behavior and system constraints: latency,
                    offline operation, noisy sensors, hardware integration, and
                    human workflows.
                  </p>
                  <p>
                    I&apos;m most useful on teams building ambitious AI products
                    that have to leave the lab—especially robotics, autonomy,
                    on-device inference, computer vision, and ML infrastructure.
                  </p>
                  <p className="editorial-about__tools">
                    Python · C++ · PyTorch · ONNX Runtime · OpenCV · CUDA · ROS ·
                    gRPC · Android · Linux
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          <nav className="editorial-socials" aria-label="Profile links">
            {profile.links
              .filter((link) => link.label !== "Resume")
              .map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  target={link.href.startsWith("mailto:") ? undefined : "_blank"}
                  rel={link.href.startsWith("mailto:") ? undefined : "noreferrer"}
                >
                  {link.label.toLowerCase()}
                </Link>
              ))}
          </nav>
        </div>
      </div>

      <aside
        className="editorial-home__visual"
        data-scene={activeScene}
      >
        <MythicPixelCanvas
          scene={activeScene}
          label={activeSceneLabel}
          paused={paused}
        />
        <div className="mythic-control-panel">
          <div className="mythic-control-row">
            <div
              className="mythic-scene-toggle"
              aria-label="Choose myth"
              role="group"
            >
              <button
                type="button"
                aria-pressed={activeScene === "sisyphus"}
                onClick={() => setSceneOverride("sisyphus")}
              >
                Sisyphus
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                aria-pressed={activeScene === "icarus"}
                onClick={() => setSceneOverride("icarus")}
              >
                Icarus
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                aria-pressed={activeScene === "northstar"}
                onClick={() => setSceneOverride("northstar")}
              >
                North star
              </button>
            </div>
            <button
              className="mythic-pause-toggle"
              type="button"
              aria-label={paused ? "Play myth animation" : "Pause myth animation"}
              aria-pressed={paused}
              onClick={() => setPaused((current) => !current)}
            >
              {paused ? "Play" : "Pause"}
            </button>
          </div>
        </div>
      </aside>
    </main>
  );
}
