"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { isCurrentLaunchWeek, isPreviousLaunchWeek } from "../../lib/launch-week";
import { compareProjectRank, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { type Project } from "../../lib/types";
import { ProjectCard } from "../feature/shared";
import { ProjectGrid } from "../feature/project-grid";
import { FilterSelect } from "../ui/select";
import styles from "./home.module.css";


type Sort = "top" | "new";
type FeedState =
  | { status: "loading" | "error" }
  | { status: "loaded"; projects: Project[] };

export function LaunchFeed() {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const [feed, setFeed] = useState<FeedState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [sort, setSort] = useState<Sort>("top");

  useEffect(() => {
    const controller = new AbortController();
    api<Project[]>("/projects", { signal: controller.signal }).then(
      (rows) => setFeed({ status: "loaded", projects: rows }),
      () => {
        if (!controller.signal.aborted) setFeed({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [retry]);

  const allProjects = feed.status === "loaded" ? feed.projects : [];
  const thisWeek = allProjects.filter((project) => isCurrentLaunchWeek(project.createdAt));
  // Until the first launch of a new week, keep last week's ranking on the homepage.
  const lastWeek = thisWeek.length === 0 ? allProjects.filter((project) => isPreviousLaunchWeek(project.createdAt)) : [];
  const showingLastWeek = lastWeek.length > 0;
  const projects = showingLastWeek ? lastWeek : thisWeek;
  const compare = sort === "top" ? compareProjectRank : (a: Project, b: Project) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  // With no launches this week or last, the earlier-projects list is what the sort control orders.
  const recentProjects = projects.length === 0 ? allProjects
    .filter((project) => Number.isFinite(Date.parse(project.createdAt)) && Date.parse(project.createdAt) <= Date.now())
    .sort(compare) : [];
  const winner = monthlyLeader(allProjects);
  const earlierWinner = winner && !projects.some((project) => project.slug === winner.slug)
    ? winner : undefined;
  const hotSlugs = new Set(hotProjects(projects).map(({ slug }) => slug));
  const ranks = rankProjects(projects);
  const filtered = projects.slice().sort(compare);

  function updateVote(slug: string, result: { votes: number; voted: boolean }) {
    setFeed((current) => current.status === "loaded" ? {
      ...current,
      projects: current.projects.map((project) => project.slug === slug ? { ...project, ...result } : project),
    } : current);
  }

  return (
    <section className={`shell ${styles.launches}`} id="launches" aria-labelledby="launches-title" tabIndex={-1}>
      <div className={styles.sectionHeading}>
        <h2 id="launches-title">{showingLastWeek ? t("Last week's launches") : t("This week's launches")}</h2>
        <Link className={styles.sectionLink} href="/projects">{t("All projects")} <ArrowUpRight size={16} aria-hidden /></Link>
      </div>
      <div className={styles.filterBar}>
        <FilterSelect label={t("Sort projects")} value={sort} onChange={(value) => setSort(value as Sort)}
          options={[["top", t("Most votes")], ["new", t("Newest")]]} />
      </div>
      {feed.status === "loading" && (
        <div role="status" className={styles.placeholder}>
          <span className={styles.hidden}>{t("Loading projects")}</span>
          <div /><div /><div />
        </div>
      )}
      {feed.status === "error" && (
        <div className={styles.feedState} role="alert">
          {t("Could not load projects.")}
          <button type="button" className={styles.retry} onClick={() => {
            document.getElementById("launches")?.focus();
            setFeed({ status: "loading" });
            setRetry((value) => value + 1);
          }}>{t("Try again")}</button>
        </div>
      )}
      {feed.status === "loaded" && thisWeek.length === 0 && (
        <div className={styles.feedState} role="status">
          {t("Nothing has launched this week yet.")} <Link className={styles.sectionLink} href="/submit">{t("Be the first to launch")} <ArrowRight size={14} aria-hidden /></Link>
        </div>
      )}
      {earlierWinner && projects.length > 0 && (
        <section className={styles.monthlyPick} aria-labelledby="earlier-winner-title">
          <h3 id="earlier-winner-title">{t("Top project this month")}</h3>
          <ProjectGrid projects={[earlierWinner]} renderCard={(project) => (
            <ProjectCard project={project} monthlyWinner onVote={(result) => updateVote(project.slug, result)} />
          )} />
        </section>
      )}
      {feed.status === "loaded" && projects.length === 0 && allProjects.length > 0 && (
        <section aria-labelledby="recent-projects-title">
          <h3 id="recent-projects-title">{t("Recent projects to explore")}</h3>
          <p>{t("These projects launched earlier. Try one, share feedback, or meet its builder.")}</p>
          {recentProjects.length ? <ProjectGrid key={`recent:${sort}`} projects={recentProjects} renderCard={(project) => (
            <ProjectCard project={project} headingLevel={3} onVote={(result) => updateVote(project.slug, result)} />
          )} /> : <p role="status">{t("No recent projects match these filters.")}</p>}
        </section>
      )}
      {filtered.length > 0 && (
        <section aria-label={showingLastWeek ? t("Last week's products") : t("This week's products")}>
          <ProjectGrid key={`${showingLastWeek ? "last" : "this"}:${sort}`} projects={filtered} renderCard={(project) => (
              <ProjectCard project={project} rank={ranks.get(project.slug)}
                hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug} weekly onVote={(result) => updateVote(project.slug, result)} />
          )} />
        </section>
      )}
      {feed.status === "loaded" && filtered.length > 0 && (
        <p role="status" className={styles.hidden}>{formatNumber(filtered.length)} {t("Product")}</p>
      )}
    </section>
  );
}
