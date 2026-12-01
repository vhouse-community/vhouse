"use client";

import { ArrowLeft, ArrowUpLeft, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { isCurrentLaunchWeek } from "../../lib/launch-week";
import { compareProjectRank, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, type Category, type Project } from "../../lib/types";
import { ProjectCard } from "../feature/shared";
import { WeeklySpotlight } from "../ranking/weekly-spotlight";
import styles from "./home.module.css";

const categories = Object.entries(categoryLabels) as [Category, string][];
const persianNumbers = new Intl.NumberFormat("fa-IR");
// Pause the spotlight during the December 1 Tehran calendar day.
const spotlightPauseStart = Date.parse("2026-12-01T00:00:00+03:30");
const spotlightResume = Date.parse("2026-12-02T00:00:00+03:30");

function spotlightPaused(now = Date.now()) {
  return now >= spotlightPauseStart && now < spotlightResume;
}

type Sort = "top" | "new";
type FeedState =
  | { status: "loading" | "error" }
  | { status: "loaded"; projects: Project[] };

export function LaunchFeed() {
  const [feed, setFeed] = useState<FeedState>({ status: "loading" });
  const [pauseSpotlight, setPauseSpotlight] = useState(spotlightPaused);
  const [retry, setRetry] = useState(0);
  const [category, setCategory] = useState<Category | "all">("all");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState<Sort>("top");
  const allCategoriesButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!pauseSpotlight) return;
    const timer = window.setTimeout(() => setPauseSpotlight(false), Math.max(0, spotlightResume - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pauseSpotlight]);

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
  const leaders = pauseSpotlight ? [] : hotProjects(projects);
  const hotSlugs = new Set(leaders.map(({ slug }) => slug));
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
        <h2 id="launches-title">تازه‌های این هفته</h2>
        <Link className={styles.sectionLink} href="/projects">همه پروژه‌ها <ArrowUpLeft size={16} aria-hidden /></Link>
      </div>
      <div className={styles.filterBar}>
        <div className={styles.filters} role="group" aria-label="دسته‌بندی پروژه‌ها">
          <button ref={allCategoriesButton} type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>همه</button>
          {categories.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>{label}</button>
          ))}
        </div>
        <label className={styles.sort}>
          <span className={styles.hidden}>نوع پروژه</span>
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">همه نوع‌ها</option>
            {Object.entries(projectKindLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
          <ChevronsUpDown size={14} aria-hidden />
        </label>
        <label className={styles.sort}>
          <span className={styles.hidden}>مرتب‌سازی پروژه‌ها</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="top">بیشترین رأی</option>
            <option value="new">تازه‌ترین</option>
          </select>
          <ChevronsUpDown size={14} aria-hidden />
        </label>
      </div>
      {feed.status === "loading" && (
        <div role="status" className={styles.placeholder}>
          <span className={styles.hidden}>در حال بارگذاری پروژه‌ها</span>
          <div /><div /><div />
        </div>
      )}
      {feed.status === "error" && (
        <div className={styles.feedState} role="alert">
          پروژه‌ها بارگذاری نشدن.
          <button type="button" className={styles.retry} onClick={() => {
            allCategoriesButton.current?.focus();
            setFeed({ status: "loading" });
            setRetry((value) => value + 1);
          }}>دوباره امتحان کن</button>
        </div>
      )}
      {feed.status === "loaded" && filtered.length === 0 && (
        <div className={styles.feedState} role="status">
          {projects.length === 0 ? (
            <>این هفته هنوز چیزی منتشر نشده. <Link className={styles.sectionLink} href="/submit">اولین نفر باش <ArrowLeft size={14} aria-hidden /></Link></>
          ) : (
            <>این هفته توی این دسته محصولی منتشر نشده. <button className={styles.retry} type="button" onClick={() => {
              allCategoriesButton.current?.focus();
              setCategory("all");
              setKind("");
            }}>دیدن همه دسته‌ها</button></>
          )}
        </div>
      )}
      {category === "all" && !kind && leaders.length > 0 && <WeeklySpotlight projects={leaders} />}
      {earlierWinner && (
        <section className={styles.monthlyPick} aria-labelledby="earlier-winner-title">
          <h3 id="earlier-winner-title">پروژهٔ برتر این ماه</h3>
          <ProjectCard project={earlierWinner} monthlyWinner onVote={(result) => updateVote(earlierWinner.slug, result)} />
        </section>
      )}
      {filtered.length > 0 && (
        <section aria-label="محصولات این هفته">
          {category === "all" && !kind && leaders.length > 0 && <h3 className={styles.weeklyGridHeading}>همهٔ تازه‌های هفته</h3>}
          <div className={styles.launchGrid}>
            {filtered.map((project) => (
              <ProjectCard key={project.slug} project={project} rank={ranks.get(project.slug)}
                hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug} weekly onVote={(result) => updateVote(project.slug, result)} />
            ))}
          </div>
        </section>
      )}
      {feed.status === "loaded" && filtered.length > 0 && (
        <p role="status" className={styles.hidden}>{persianNumbers.format(filtered.length)} محصول</p>
      )}
    </section>
  );
}
