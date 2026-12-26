"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  agamemnonAestheticNote,
  agamemnonEntityRegions,
  agamemnonStudies,
  agamemnonViewerContent,
} from "@/content/agamemnon";
import { homeIntro, type HomeSegment } from "@/content/home";
import { assetPath } from "@/lib/paths";
import { AgamemnonStage } from "./agamemnon-stage";
import type { AgamemnonInspectionRegion } from "./agamemnon-manifest";

function ShellSegment({
  segment,
  activeRegion,
  onEntityHover,
  onEntityLeave,
}: {
  segment: HomeSegment;
  activeRegion: AgamemnonInspectionRegion | "figure";
  onEntityHover: (region: AgamemnonInspectionRegion) => void;
  onEntityLeave: () => void;
}) {
  if (segment.kind === "text") return <>{segment.text}</>;
  const [first, ...rest] = segment.label.split(" ");
  const region = agamemnonEntityRegions[segment.label];
  const isHighlighted = !!region && activeRegion === region;

  const handlers = region ? {
    "data-region-highlight": isHighlighted ? "true" : undefined,
    onMouseEnter: () => onEntityHover(region),
    onMouseLeave: () => onEntityLeave(),
    onFocus: () => onEntityHover(region),
    onBlur: () => onEntityLeave(),
  } : {};

  // The mark and the first word never wrap apart; the mark is decorative
  // because the linked label already names the organization.
  const text = segment.mark ? <>
    <span className="agamemnon-home__entity">
      <span className="agamemnon-home__mark-badge" aria-hidden="true">
        <Image className="agamemnon-home__mark" src={assetPath(segment.mark.src)} alt="" aria-hidden="true" width={16} height={16} loading="eager" />
      </span>
      {first}
    </span>{rest.length ? ` ${rest.join(" ")}` : ""}
  </> : segment.label;

  if (!segment.href) return <span {...handlers}>{text}</span>;
  if (segment.href.startsWith("/")) {
    return <Link href={segment.href} className="agamemnon-home__link agamemnon-home__link--project" prefetch={false} {...handlers}>{text}</Link>;
  }
  return <a href={segment.href} className="agamemnon-home__link" target="_blank" rel="noreferrer" {...handlers}>{text}</a>;
}

/**
 * The single Agamemnon experience: the portfolio introduction beside one
 * sculpture viewer, in one palette. There is no view switch, query state or
 * history handling; quality is chosen once per viewer mount.
 */
export function AgamemnonHome() {
  // The viewer mounts only after hydration, so the static export ships the
  // poster and copy, and WebGL starts in the browser.
  const [interactive, setInteractive] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<AgamemnonInspectionRegion | "figure">("figure");
  const [hoverRegion, setHoverRegion] = useState<AgamemnonInspectionRegion | null>(null);

  useEffect(() => setInteractive(true), []);

  const onEntityHover = useCallback((region: AgamemnonInspectionRegion) => {
    setHoverRegion(region);
  }, []);

  const onEntityLeave = useCallback(() => {
    setHoverRegion(null);
  }, []);

  const onToggleStudy = useCallback((region: AgamemnonInspectionRegion) => {
    setSelectedRegion((prev) => (prev === region ? "figure" : region));
  }, []);

  const activeRegion = hoverRegion ?? selectedRegion;
  const activeStudy = activeRegion === "figure"
    ? null
    : agamemnonStudies.items.find((item) => item.region === activeRegion) ?? null;

  return (
    <main className="agamemnon-home" id="main-content">
      <div className="agamemnon-home__copy">
        <noscript><p className="agamemnon-home__unavailable">{agamemnonViewerContent.noJavaScript}</p></noscript>
        <h1 className="agamemnon-home__name">{homeIntro.name}</h1>
        <div className="agamemnon-home__prose">
          {homeIntro.paragraphs.map((paragraph, index) => (
            <p key={index}>
              {paragraph.map((segment, segmentIndex) => (
                <ShellSegment
                  key={segmentIndex}
                  segment={segment}
                  activeRegion={activeRegion}
                  onEntityHover={onEntityHover}
                  onEntityLeave={onEntityLeave}
                />
              ))}
            </p>
          ))}
        </div>
        <section className="agamemnon-aesthetic" aria-label={agamemnonAestheticNote.kicker}>
          <h2 className="agamemnon-aesthetic__kicker">{agamemnonAestheticNote.kicker}</h2>
          <p className="agamemnon-aesthetic__body">
            {agamemnonAestheticNote.lead}
            <em>{agamemnonAestheticNote.workTitle}</em>
            {agamemnonAestheticNote.body}
          </p>
        </section>
        <section className="agamemnon-studies" aria-label={agamemnonStudies.kicker}>
          <div className="agamemnon-studies__header">
            <span className="agamemnon-studies__kicker">{agamemnonStudies.kicker}</span>
            {selectedRegion !== "figure" && (
              <button
                type="button"
                className="agamemnon-studies__clear"
                onClick={() => setSelectedRegion("figure")}
              >
                Full figure
              </button>
            )}
          </div>
          <div className="agamemnon-studies__grid" role="group" aria-label="Sculpture region meanings">
            {agamemnonStudies.items.map((study) => {
              const isActive = activeRegion === study.region;
              const isPinned = selectedRegion === study.region;
              return (
                <button
                  key={study.region}
                  type="button"
                  className="agamemnon-studies__tile"
                  data-study-active={isActive ? "true" : "false"}
                  aria-pressed={isPinned}
                  disabled={!interactive}
                  onClick={() => onToggleStudy(study.region)}
                  onMouseEnter={() => onEntityHover(study.region)}
                  onMouseLeave={onEntityLeave}
                >
                  <span className="agamemnon-studies__tile-top">
                    <span className="agamemnon-studies__numeral">{study.numeral}</span>
                    <span className="agamemnon-studies__artifact">{study.artifact}</span>
                  </span>
                  <span className="agamemnon-studies__domain">{study.domain}</span>
                  <span className="agamemnon-studies__entities">{study.shortEntities}</span>
                </button>
              );
            })}
          </div>
          <p className="agamemnon-studies__readout" data-active={activeStudy ? "true" : "false"}>
            {activeStudy ? activeStudy.personalContext : agamemnonStudies.overviewContext}
          </p>
        </section>
        <nav className="agamemnon-home__socials" aria-label="Profile links">
          {homeIntro.links.map((link) => <a key={link.label} href={link.href}
            target={link.href.startsWith("mailto:") ? undefined : "_blank"}
            rel={link.href.startsWith("mailto:") ? undefined : "noreferrer"}>{link.label}</a>)}
        </nav>
      </div>
      <AgamemnonStage
        interactive={interactive}
        selectedRegion={selectedRegion}
        hoverRegion={hoverRegion}
        onFocusChange={setSelectedRegion}
      />
    </main>
  );
}
