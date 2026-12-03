"use client";

import { ArrowRight, ArrowUpRight, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { isCurrentLaunchWeek } from "../../lib/launch-week";
import { compareProjectRank, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, type Category, type Project } from "../../lib/types";
import { ProjectCard } from "../feature/shared";
import styles from "./home.module.css";

const categories = Object.entries(categoryLabels) as [Category, string][];
const numberFormatter = new Intl.NumberFormat("en-US");

type Sort = "top" | "new";
type FeedState =
  | { status: "loading" | "error" }
  | { status: "loaded"; projects: Project[] };

export function LaunchFeed() {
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
        <h2 id="launches-title">This week's launches</h2>
        <Link className={styles.sectionLink} href="/projects">All projects <ArrowUpRight size={16} aria-hidden /></Link>
      </div>
      <div className={styles.filterBar}>
        <div className={styles.filters} role="group" aria-label="Project categories">
          <button ref={allCategoriesButton} type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>All</button>
          {categories.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>{label}</button>
          ))}
        </div>
        <label className={styles.sort}>
          <span className={styles.hidden}>Project type</span>
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">All types</option>
            {Object.entries(projectKindLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
          <ChevronsUpDown size={14} aria-hidden />
        </label>
        <label className={styles.sort}>
          <span className={styles.hidden}>Sort projects</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="top">Most votes</option>
            <option value="new">Newest</option>
          </select>
          <ChevronsUpDown size={14} aria-hidden />
        </label>
      </div>
      {feed.status === "loading" && (
        <div role="status" className={styles.placeholder}>
          <span className={styles.hidden}>Loading projects</span>
          <div /><div /><div />
        </div>
      )}
      {feed.status === "error" && (
        <div className={styles.feedState} role="alert">
          Could not load projects.
          <button type="button" className={styles.retry} onClick={() => {
            allCategoriesButton.current?.focus();
            setFeed({ status: "loading" });
            setRetry((value) => value + 1);
          }}>Try again</button>
        </div>
      )}
      {feed.status === "loaded" && filtered.length === 0 && (
        <div className={styles.feedState} role="status">
          {projects.length === 0 ? (
            <>Nothing has launched this week yet. <Link className={styles.sectionLink} href="/submit">Be the first to launch <ArrowRight size={14} aria-hidden /></Link></>
          ) : (
            <>Nothing launched in this category this week. <button className={styles.retry} type="button" onClick={() => {
              allCategoriesButton.current?.focus();
              setCategory("all");
              setKind("");
            }}>View all categories</button></>
          )}
        </div>
      )}
      {earlierWinner && (
        <section className={styles.monthlyPick} aria-labelledby="earlier-winner-title">
          <h3 id="earlier-winner-title">Top project this month</h3>
          <ProjectCard project={earlierWinner} monthlyWinner onVote={(result) => updateVote(earlierWinner.slug, result)} />
        </section>
      )}
      {filtered.length > 0 && (
        <section aria-label="This week's products">
          <div className={styles.launchGrid}>
            {filtered.map((project) => (
              <ProjectCard key={project.slug} project={project} rank={ranks.get(project.slug)}
                hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug} weekly onVote={(result) => updateVote(project.slug, result)} />
            ))}
          </div>
        </section>
      )}
      {feed.status === "loaded" && filtered.length > 0 && (
        <p role="status" className={styles.hidden}>{numberFormatter.format(filtered.length)} Product</p>
      )}
    </section>
  );
}
