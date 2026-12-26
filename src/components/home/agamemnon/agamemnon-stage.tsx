"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { agamemnonPosters, agamemnonStudies, agamemnonViewerContent } from "@/content/agamemnon";
import { assetPath } from "@/lib/paths";
import { bronzeAudio } from "@/lib/audio/bronze-audio";
import type { AgamemnonViewerStatus } from "./agamemnon-3d-viewer";
import type { AgamemnonInspectionRegion } from "./agamemnon-manifest";

const Agamemnon3DViewer = dynamic(
  () => import("./agamemnon-3d-viewer").then((module) => module.Agamemnon3DViewer),
  { ssr: false },
);

/**
 * The canonical pixelated poster is the native fallback: it is what shows
 * before hydration, without JavaScript, and whenever WebGL is unavailable.
 * While the temporary fixture stands in for the sculpture, the rail says so.
 */
export function AgamemnonStage({
  interactive,
  selectedRegion = "figure",
  hoverRegion,
  onFocusChange,
}: {
  interactive: boolean;
  selectedRegion?: AgamemnonInspectionRegion | "figure";
  hoverRegion?: AgamemnonInspectionRegion | null;
  onFocusChange?: (region: AgamemnonInspectionRegion | "figure") => void;
}) {
  const [status, setStatus] = useState<AgamemnonViewerStatus>({ state: "loading", notice: null });
  const [cameraAngle, setCameraAngle] = useState({ azimuth: 0.18, polar: 1.36, visitedQuadrants: [true, false, false, false] });
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    setMuted(bronzeAudio.muted);
  }, []);

  const toggleSound = useCallback(() => {
    const nextMuted = bronzeAudio.toggleMuted();
    setMuted(nextMuted);
    if (!nextMuted) {
      bronzeAudio.playBronzeGong(1.0, 2.0);
    }
  }, []);

  const onStatus = useCallback((next: AgamemnonViewerStatus) => setStatus(next), []);

  const onCameraChange = useCallback((state: { azimuth: number; polar: number; visitedQuadrants: readonly boolean[] }) => {
    setCameraAngle({
      azimuth: state.azimuth,
      polar: state.polar,
      visitedQuadrants: [...state.visitedQuadrants],
    });
  }, []);

  const showingViewer = status.state === "ready";
  const activeRegion = hoverRegion ?? selectedRegion;
  const activeStudy = activeRegion === "figure"
    ? null
    : agamemnonStudies.items.find((item) => item.region === activeRegion) ?? null;

  return (
    <section className="agamemnon-home__stage agamemnon-stage" aria-label="Agamemnon 3D viewer" data-viewer-state={status.state}>
      <div className="agamemnon-panel">
        <picture className="agamemnon-fallback" aria-hidden="true">
          <img className="agamemnon-poster" src={assetPath(agamemnonPosters[1])}
            srcSet={`${assetPath(agamemnonPosters[0])} 640w, ${assetPath(agamemnonPosters[1])} 960w`}
            sizes="(max-width: 1023px) calc(100vw - 16px), 47vw"
            alt="" width={960} height={1440} decoding="async" loading="eager" />
        </picture>
        {interactive && (
          <Agamemnon3DViewer
            interactive={interactive}
            selectedRegion={selectedRegion}
            hoverRegion={hoverRegion}
            cameraAngle={cameraAngle}
            muted={muted}
            onToggleSound={toggleSound}
            onFocusChange={onFocusChange}
            onStatus={onStatus}
            onCameraChange={onCameraChange}
          />
        )}
      </div>
      <p className="agamemnon-stage__context" data-active-study={activeRegion}>
        {activeStudy ? activeStudy.stageNote : agamemnonStudies.overviewNote}
      </p>
      <div className="agamemnon-rail">
        <span>
          <span>{activeStudy ? activeStudy.railTitle : agamemnonViewerContent.label}</span>
          <span className={status.notice ? "agamemnon-rail__notice" : undefined}>
            {status.notice ?? (activeStudy ? activeStudy.railCaption : agamemnonViewerContent.caption)}
          </span>
        </span>
      </div>
      {/* The canvas names itself once ready; until then the poster is what is shown. */}
      {!showingViewer && <p className="agamemnon-home__description">{agamemnonViewerContent.posterDescription}</p>}
    </section>
  );
}
