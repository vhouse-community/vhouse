"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { isCurrentLaunchWeek } from "../../lib/launch-week";
import { compareProjectRank, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, type Category, type Project } from "../../lib/types";
import { ProjectCard } from "../feature/shared";
import { ProjectGrid } from "../feature/project-grid";
import { FilterSelect } from "../ui/select";
import styles from "./home.module.css";

const categories = Object.entries(categoryLabels) as [Category, string][];

type Sort = "top" | "new";
type FeedState =
  | { status: "loading" | "error" }
  | { status: "loaded"; projects: Project[] };

export function LaunchFeed() {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const [feed, setFeed] = useState<FeedState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState<Category | "all">("all");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState<Sort>("top");
  const allCategoriesButton = useRef<HTMLButtonElement>(null);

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
  const projects = allProjects.filter((project) => isCurrentLaunchWeek(project.createdAt));
  const recentProjects = projects.length === 0 ? allProjects
    .filter((project) => Number.isFinite(Date.parse(project.createdAt)) && Date.parse(project.createdAt) <= Date.now())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .filter((project) => (category === "all" || project.category === category) && (!kind || project.kind === kind)) : [];
  const winner = monthlyLeader(allProjects);
  const earlierWinner = category === "all" && !kind && winner && !projects.some((project) => project.slug === winner.slug)
    ? winner : undefined;
  const hotSlugs = new Set(hotProjects(projects).map(({ slug }) => slug));
  const ranks = rankProjects(projects);
  const filtered = projects
    .filter((project) => (category === "all" || project.category === category) && (!kind || project.kind === kind))
    .sort(sort === "top" ? compareProjectRank : (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  function updateVote(slug: string, result: { votes: number; voted: boolean }) {
    setFeed((current) => current.status === "loaded" ? {
      ...current,
      projects: current.projects.map((project) => project.slug === slug ? { ...project, ...result } : project),
    } : current);
  }

  return (
    <section className={`shell ${styles.launches}`} id="launches" aria-labelledby="launches-title" tabIndex={-1}>
      <div className={styles.sectionHeading}>
        <h2 id="launches-title">{t("This week's launches")}</h2>
        <Link className={styles.sectionLink} href="/projects">{t("All projects")} <ArrowUpRight size={16} aria-hidden /></Link>
      </div>
      <div className={styles.filterBar}>
        <div className={styles.filters} role="group" aria-label={t("Project categories")}>
          <button ref={allCategoriesButton} type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>{t("All")}</button>
          {categories.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>{t(label)}</button>
          ))}
        </div>
        <FilterSelect label={t("Project type")} value={kind} onChange={setKind}
          options={[["", t("All types")], ...Object.entries(projectKindLabels).map(([key, text]) => [key, t(text)] as const)]} />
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
            allCategoriesButton.current?.focus();
            setFeed({ status: "loading" });
            setRetry((value) => value + 1);
          }}>{t("Try again")}</button>
        </div>
      )}
      {feed.status === "loaded" && filtered.length === 0 && (
        <div className={styles.feedState} role="status">
          {projects.length === 0 ? (
            <>{t("Nothing has launched this week yet.")} <Link className={styles.sectionLink} href="/submit">{t("Be the first to launch")} <ArrowRight size={14} aria-hidden /></Link></>
          ) : (
            <>{t("Nothing launched in this category this week.")} <button className={styles.retry} type="button" onClick={() => {
              allCategoriesButton.current?.focus();
              setCategory("all");
              setKind("");
            }}>{t("View all categories")}</button></>
          )}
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
          {recentProjects.length ? <ProjectGrid key={JSON.stringify([category, kind])} projects={recentProjects} renderCard={(project) => (
            <ProjectCard project={project} headingLevel={3} onVote={(result) => updateVote(project.slug, result)} />
          )} /> : <p role="status">{t("No recent projects match these filters.")}</p>}
        </section>
      )}
      {filtered.length > 0 && (
        <section aria-label={t("This week's products")}>
          <ProjectGrid key={JSON.stringify([category, kind, sort])} projects={filtered} renderCard={(project) => (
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
