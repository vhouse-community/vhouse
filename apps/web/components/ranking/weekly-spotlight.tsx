"use client";

import { ArrowLeft, ArrowRight, ArrowUpLeft, Flame, Globe } from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRef, useState } from "react";
import { getProjectLevel, hotVoteMinimum, voteNumber } from "../../lib/project-ranking";
import { categoryLabels, fa, type Project } from "../../lib/types";
import { MakerProfile, ProjectKindLabel, Tags } from "../feature/shared";
import { ProjectPreview } from "../home/project-preview";
import { HotFire } from "./hot-fire";
import { LevelCrest } from "./level-crest";
import { LevelProgress, ProjectRank } from "./project-rank";
import styles from "./ranking.module.css";

export function WeeklySpotlight({ projects }: { projects: Project[] }) {
  const [selectedSlug, setSelectedSlug] = useState<string>();
  const reduceMotion = useReducedMotion();
  const rail = useRef<HTMLDivElement>(null);
  const active = projects.find((project) => project.slug === selectedSlug) ?? projects[0];
  if (!active) return null;

  const tier = getProjectLevel(active.votes);
  const index = projects.indexOf(active);
  const multiple = projects.length > 1;

  function select(position: number) {
    setSelectedSlug(projects[position].slug);
    const track = rail.current;
    const card = track?.children[position];
    if (track && card && track.scrollWidth > track.clientWidth) {
      const offset = card.getBoundingClientRect().right - track.getBoundingClientRect().right;
      track.scrollTo({ left: track.scrollLeft + offset, behavior: reduceMotion ? "instant" : "smooth" });
    }
  }

  function move(direction: number) {
    select((index + direction + projects.length) % projects.length);
  }

  function settleSwipe() {
    const track = rail.current;
    if (!track || track.scrollWidth <= track.clientWidth) return;
    const edge = track.getBoundingClientRect().right;
    const positions = Array.from(track.children, (card) => Math.abs(card.getBoundingClientRect().right - edge));
    const closest = positions.indexOf(Math.min(...positions));
    if (projects[closest]) setSelectedSlug(projects[closest].slug);
  }

  return (
    <section className={styles.spotlight} aria-labelledby="weekly-spotlight-title">
      <div className={styles.spotlightHeading}>
        <h3 id="weekly-spotlight-title"><Flame size={19} aria-hidden /> داغ‌های هفته</h3>
        <details className={styles.rules}>
          <summary>رتبه‌بندی چطور کار می‌کنه؟</summary>
          <p>تا سه پروژه از تازه‌های این هفته با دست‌کم {fa(hotVoteMinimum)} رأی اینجا نمایش داده می‌شن. رتبه با تعداد رأی تعیین می‌شه و در صورت تساوی، پروژهٔ تازه‌تر جلوتر قرار می‌گیره.</p>
        </details>
      </div>
      <div className={styles.contenders} role="group" aria-label="انتخاب پروژهٔ داغ"
        ref={rail} onScrollEnd={settleSwipe} data-multiple={multiple || undefined}>
        {projects.map((project, position) => {
          const selected = active.slug === project.slug;
          return (
            <button key={project.slug} type="button" aria-pressed={selected}
              aria-controls="weekly-spotlight-selection" onClick={() => select(position)}>
              <span className={styles.art} data-slide={project.slug}>
                <span role={selected ? "img" : undefined}
                  aria-label={selected ? `تصویر پروژهٔ ${project.name}` : undefined}
                  aria-hidden={selected ? undefined : true}>
                  <ProjectPreview project={project} cover />
                </span>
                {selected && <HotFire />}
              </span>
              <span className={styles.contenderCopy}>
                <bdi>{project.name}</bdi>
                <span className={styles.contenderVotes}><bdi>{voteNumber(project.votes)}</bdi> رأی</span>
              </span>
            </button>
          );
        })}
      </div>
      {multiple && <div className={styles.navigation}>
        <span dir="ltr" aria-live="polite">{voteNumber(index + 1)} / {voteNumber(projects.length)}</span>
        <div className={styles.arrows}>
          <button type="button" aria-label="پروژهٔ قبلی" onClick={() => move(-1)}><ArrowRight size={18} aria-hidden /></button>
          <button type="button" aria-label="پروژهٔ بعدی" onClick={() => move(1)}><ArrowLeft size={18} aria-hidden /></button>
        </div>
      </div>}
      <div className={styles.panel} id="weekly-spotlight-selection">
        <div className={styles.copy}>
          <ProjectRank votes={active.votes} rank={index + 1} hot weekly />
          <div className={styles.identity} aria-live="polite" aria-atomic="true">
            <ProjectKindLabel project={active} />
            {active.kind && <span className={styles.category}>{categoryLabels[active.category]}</span>}
            <strong dir="auto">{active.name}</strong>
            <p dir="auto">{active.tagline}</p>
          </div>
          {active.tags.length > 0 && <Tags tags={active.tags} />}
          <MakerProfile maker={active.maker} />
          <div className={styles.levelReadout} data-level={tier.level}>
            <LevelCrest key={`${active.slug}:${tier.level}`} category={active.category} level={tier.level} compact />
            <LevelProgress votes={active.votes} />
          </div>
        </div>
        <div className={styles.projectActions}>
          <Link className={styles.projectLink} href={`/projects/${active.slug}`}>دیدن پروژه <ArrowUpLeft size={17} aria-hidden /></Link>
          <a className={styles.websiteLink} href={active.website} target="_blank" rel="noopener noreferrer">
            <Globe size={15} aria-hidden /> وب‌سایت
          </a>
        </div>
      </div>
    </section>
  );
}
