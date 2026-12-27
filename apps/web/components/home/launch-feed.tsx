"use client";

import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { searchableTagline } from "../../lib/project-languages";
import { Orbit } from "./orbit";
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { FireIcon, FlaskIcon, GitBranchIcon, LightbulbIcon, RocketLaunchIcon, SquaresFourIcon, TrophyIcon, type Icon } from "@phosphor-icons/react";
import Link from "../ui/locale-link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import { isCurrentLaunchWeek, isPreviousLaunchWeek } from "../../lib/launch-week";
import { compareProjectRank, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { projectOwners, stageLabels, type Post, type Project, type Stage } from "../../lib/types";
import { normalizeSearch, ProjectCard, useResource } from "../feature/shared";
import { ProjectGrid } from "../feature/project-grid";
import { FilterSelect } from "../ui/select";
import styles from "./home.module.css";

type Sort = "top" | "new";
type FeedState =
  | { status: "loading" | "error" }
  | { status: "loaded"; projects: Project[] };

const stages = Object.keys(stageLabels) as Stage[];
const railLimit = 12;
const byNewest = (a: Project, b: Project) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
const tehranMonth = new Intl.DateTimeFormat("en-US-u-ca-persian", { timeZone: "Asia/Tehran", year: "numeric", month: "numeric" });

function matches(project: Project, search: string) {
  if (!search) return true;
  const owners = projectOwners(project).flatMap(({ name, handle }) => [name, `@${handle}`]);
  return normalizeSearch([project.name, searchableTagline(project), ...owners, ...project.tags].join(" ")).includes(search);
}

export function LaunchFeed() {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const tests = useResource<Post[]>("/posts/test-requests");
  const allChip = useRef<HTMLButtonElement>(null);
  const locale = useLocale();
  const [feed, setFeed] = useState<FeedState>({ status: "loading" });
  const [retry, setRetry] = useState(0);
  const [sort, setSort] = useState<Sort>("top");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<Stage | "">("");

  useEffect(() => {
    const controller = new AbortController();
    api<Project[]>(`/projects?locale=${locale}`, { signal: controller.signal }).then(
      (rows) => setFeed({ status: "loaded", projects: rows }),
      () => {
        if (!controller.signal.aborted) setFeed({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [retry, locale]);

  const now = Date.now();
  const launched = (feed.status === "loaded" ? feed.projects : [])
    .filter(({ createdAt }) => Number.isFinite(Date.parse(createdAt)) && Date.parse(createdAt) <= now);
  const search = normalizeSearch(query);
  const searched = launched.filter((project) => matches(project, search));
  const visible = stage ? searched.filter((project) => project.stage === stage) : searched;
  const filtering = Boolean(search || stage);

  // Until the first launch of a new week, keep last week's ranking on the homepage.
  const thisWeek = launched.filter(({ createdAt }) => isCurrentLaunchWeek(createdAt));
  const showingLastWeek = thisWeek.length === 0 && launched.some(({ createdAt }) => isPreviousLaunchWeek(createdAt));
  const weekProjects = launched.filter(({ createdAt }) => showingLastWeek ? isPreviousLaunchWeek(createdAt) : isCurrentLaunchWeek(createdAt));
  const ranks = rankProjects(weekProjects);
  const hotSlugs = new Set(hotProjects(weekProjects).map(({ slug }) => slug));
  const winner = monthlyLeader(launched);
  const weekSlugs = new Set(weekProjects.map(({ slug }) => slug));
  const month = tehranMonth.format(new Date(now));

  const hot = visible.filter(({ slug }) => weekSlugs.has(slug)).sort(compareProjectRank).slice(0, 8);
  const inHot = new Set(hot.map(({ slug }) => slug));
  const newest = visible.slice().sort(byNewest).slice(0, railLimit);
  // The week's leaders already open the page, so the month row continues after them.
  const monthTop = visible.filter((project) => !inHot.has(project.slug) && project.votes > 0 && tehranMonth.format(new Date(project.createdAt)) === month)
    .sort(compareProjectRank).slice(0, railLimit);
  const inStage = (value: Stage) => stage ? [] : visible.filter((project) => project.stage === value);
  const byStage = (value: Stage) => inStage(value).sort(compareProjectRank).slice(0, railLimit);
  const all = visible.slice().sort(sort === "top" ? compareProjectRank : byNewest);

  function updateVote(slug: string, result: { votes: number; voted: boolean }) {
    setFeed((current) => current.status === "loaded" ? {
      ...current,
      projects: current.projects.map((project) => project.slug === slug ? { ...project, ...result } : project),
    } : current);
  }

  function clearFilters() {
    setQuery("");
    setStage("");
    allChip.current?.focus();
  }

  const card = (project: Project, weekly = false) => weekSlugs.has(project.slug) && weekly
    ? <ProjectCard project={project} rank={ranks.get(project.slug)} hot={hotSlugs.has(project.slug)} weekly headingLevel={4}
        monthlyWinner={winner?.slug === project.slug} onVote={(result) => updateVote(project.slug, result)} />
    : <ProjectCard project={project} headingLevel={4} monthlyWinner={winner?.slug === project.slug}
        onVote={(result) => updateVote(project.slug, result)} />;

  const testCard = (post: Post) => <div key={post.id}>
    <Link href={`/community/posts/${encodeURIComponent(post.id)}`}><bdi>{post.title}</bdi> <ArrowUpRight size={16} aria-hidden /></Link>
    <span><bdi>{post.project?.name}</bdi> · {t("{minutes} min", { minutes: formatNumber(post.testRequest?.minutes ?? 0) })}</span>
  </div>;

  return (
    <>
      <section className={`shell ${styles.hero}`} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <h1 id="hero-title">
            {t("Build it. Ship it.")}
            <span className={styles.heroTyping}><span>{t("Build together.")}</span></span>
          </h1>
          <p className={styles.intro}>{t("Discover what Iranian makers are building, share your project and get feedback.")}</p>
          <div className={styles.heroActions}>
            {!!tests.data?.length && <a className="button" href="#test-this-week">{t("Test new products")}</a>}
            <a className={`button primary ${styles.heroButton}`} href="#launches"><span>{t("Discover projects")}</span><ArrowDown size={18} aria-hidden /></a>
            <Link className={`button ${styles.heroButton}`} href="/submit"><RocketLaunchIcon size={18} weight="fill" aria-hidden /><span>{t("Share a project")}</span></Link>
          </div>
        </div>
        <div className={styles.heroArt}>
          <Orbit projects={launched.slice().sort(compareProjectRank).slice(0, 6)} />
        </div>
      </section>
    {Boolean(tests.data?.length) && <section className={`shell ${styles.feedback}`} id="test-this-week" aria-labelledby="test-this-week-title">
      <h2 id="test-this-week-title">{t("Open test requests")}</h2>
      {tests.data?.slice(0, 3).map(testCard)}
      {(tests.data?.length ?? 0) > 3 && <details>
        <summary>{t("Show more")}</summary>
        {tests.data?.slice(3).map(testCard)}
      </details>}
    </section>}
    <section className={`shell ${styles.launches}`} id="launches" aria-labelledby="launches-title" tabIndex={-1}>
      <div className={styles.discoverHead}>
        <h2 id="launches-title">{t("Discover projects")}</h2>
        <Link className={styles.sectionLink} href="/projects">{t("All projects")} <ArrowUpRight size={16} aria-hidden /></Link>
      </div>

      <div className={styles.discoverBar} role="search" aria-label={t("Find projects")}>
        <label className={styles.searchField}>
          <Search size={18} aria-hidden />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Search projects, makers or tags")} aria-label={t("Search projects")} />
          {query && <button type="button" className={styles.searchClear} onClick={() => setQuery("")} aria-label={t("Clear search")}><X size={16} aria-hidden /></button>}
        </label>
        <div className={styles.stageChips} role="group" aria-label={t("Development stage")}>
          <button type="button" ref={allChip} aria-pressed={stage === ""} onClick={() => setStage("")}>
            {t("All")}<span className={styles.chipCount}>{formatNumber(searched.length)}</span>
          </button>
          {stages.map((value) => {
            const count = searched.filter((project) => project.stage === value).length;
            return (
              <button type="button" key={value} data-stage={value} aria-pressed={stage === value}
                onClick={() => setStage(stage === value ? "" : value)} disabled={count === 0 && stage !== value && feed.status === "loaded"}>
                {t(stageLabels[value])}<span className={styles.chipCount}>{formatNumber(count)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feed.status === "loading" && (
        <div role="status" className={styles.railSkeleton}>
          <span className={styles.hidden}>{t("Loading projects")}</span>
          <div /><div /><div />
        </div>
      )}
      {feed.status === "error" && (
        <div className={styles.feedState} role="alert">
          {t("Could not load projects.")}
          <button type="button" className={styles.retry} onClick={() => {
            allChip.current?.focus();
            setFeed({ status: "loading" });
            setRetry((value) => value + 1);
          }}>{t("Try again")}</button>
        </div>
      )}

      {feed.status === "loaded" && (
        <>
          {filtering && (
            <p className={styles.filterSummary} aria-live="polite">
              {t("{count} results", { count: formatNumber(visible.length) })}
              <button type="button" className={styles.retry} onClick={clearFilters}>{t("Clear filters")}</button>
            </p>
          )}
          {filtering && visible.length === 0 && (
            <div className={styles.feedState} role="status">{t("No projects match these filters.")}</div>
          )}
          {!filtering && weekProjects.length === 0 && (
            <div className={styles.feedState} role="status">
              {t("Nothing has launched this week yet.")} <Link className={styles.sectionLink} href="/submit">{t("Be the first to launch")} <ArrowRight size={14} aria-hidden /></Link>
            </div>
          )}

          <Rail id="hot" Icon={FireIcon} accent="orange" title={showingLastWeek ? t("Hot last week") : t("Hot this week")} minimum={1}
            total={visible.filter(({ slug }) => weekSlugs.has(slug)).length} projects={hot} render={(project) => card(project, true)} />
          {!filtering && launched.some(p => p.feedback) && <section className={styles.feedback}>
            <h3>{t("Builders want feedback")}</h3>
            {launched.filter(p => p.feedback).slice(0, 3).map(p => <div key={p.slug}>
              <Link href={`/projects/${p.slug}`}><bdi>{p.name}</bdi></Link>
              <Link href={`/community/posts/${p.feedback!.id}`}><bdi>{p.feedback!.title}</bdi> <ArrowUpRight size={16} aria-hidden /></Link>
            </div>)}
          </section>}
          <Rail id="new" Icon={RocketLaunchIcon} accent="lime" title={t("Just launched")}
            href="/projects?sort=recent" projects={newest} render={(project) => card(project, true)} />
          <Rail id="month" Icon={TrophyIcon} accent="gold" title={t("Top this month")}
            projects={monthTop} render={(project) => card(project)} />
          <Rail id="beta" Icon={FlaskIcon} accent="blue" title={t("Beta projects")}
            total={inStage("beta").length} href="/projects?stage=beta" projects={byStage("beta")} render={(project) => card(project)} />
          <Rail id="open-source" Icon={GitBranchIcon} accent="gold" title={t("Open source")}
            total={inStage("open-source").length} href="/projects?stage=open-source" projects={byStage("open-source")} render={(project) => card(project)} />
          <Rail id="ideas" Icon={LightbulbIcon} accent="violet" title={t("Fresh ideas")}
            total={inStage("idea").length} href="/projects?stage=idea" projects={byStage("idea")} render={(project) => card(project)} />

          {all.length > 0 && (
            <section className={styles.allProjects} aria-labelledby="all-projects-title">
              <div className={styles.railHead}>
                <span className={styles.railIcon} data-accent="ink"><SquaresFourIcon size={17} weight="fill" aria-hidden /></span>
                <div className={styles.railTitle}>
                  <h3 id="all-projects-title">{filtering ? t("Results") : t("All projects")}</h3>
                  <span className={styles.railCount}>{formatNumber(all.length)}</span>
                </div>
                <FilterSelect label={t("Sort projects")} value={sort} onChange={(value) => setSort(value as Sort)}
                  options={[["top", t("Most votes")], ["new", t("Newest")]]} />
              </div>
              <ProjectGrid key={`${sort}:${search}:${stage}`} pageSize={18} projects={all} renderCard={(project) => card(project, true)} />
            </section>
          )}
        </>
      )}
    </section>
    </>
  );
}

function Rail({ id, Icon, accent, title, total, href, projects, render, minimum = 2 }: {
  id: string;
  Icon: Icon;
  accent: string;
  title: string;
  total?: number;
  minimum?: number;
  href?: string;
  projects: Project[];
  render: (project: Project) => ReactNode;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  function measure() {
    const element = track.current;
    if (!element) return;
    // RTL scroll positions run from 0 to negative values, so compare magnitudes.
    const position = Math.abs(element.scrollLeft);
    const max = element.scrollWidth - element.clientWidth;
    setEdges({ start: position <= 2, end: position >= max - 2 });
  }

  useEffect(() => {
    measure();
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [projects.length]);

  function scroll(step: 1 | -1) {
    const element = track.current;
    if (!element) return;
    const direction = getComputedStyle(element).direction === "rtl" ? -1 : 1;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({ left: step * direction * element.clientWidth * 0.9, behavior: reduce ? "auto" : "smooth" });
  }

  // A lone card leaves a mostly empty row; the stage chips still reach it.
  if (projects.length < minimum) return null;
  const headingId = `rail-${id}-title`;
  return (
    <section className={styles.rail} aria-labelledby={headingId}>
      <div className={styles.railHead}>
        <span className={styles.railIcon} data-accent={accent}><Icon size={17} weight="fill" aria-hidden /></span>
        <div className={styles.railTitle}>
          <h3 id={headingId}>{title}</h3>
          {total !== undefined && total > 0 && <span className={styles.railCount}>{formatNumber(total)}</span>}
        </div>
        <div className={styles.railActions}>
          {href && <Link className={styles.sectionLink} href={href}>{t("See all")} <ArrowUpRight size={16} aria-hidden /></Link>}
          {!(edges.start && edges.end) && <>
            <button type="button" className={styles.railArrow} onClick={() => scroll(-1)} disabled={edges.start} aria-label={t("Show previous projects in {section}", { section: title })}>
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button type="button" className={styles.railArrow} onClick={() => scroll(1)} disabled={edges.end} aria-label={t("Show more projects in {section}", { section: title })}>
              <ChevronRight size={18} aria-hidden />
            </button>
          </>}
        </div>
      </div>
      <div className={styles.railTrack} ref={track} onScroll={measure} role="list">
        {projects.map((project) => <div role="listitem" key={project.slug}>{render(project)}</div>)}
      </div>
    </section>
  );
}
