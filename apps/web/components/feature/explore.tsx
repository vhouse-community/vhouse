"use client";

import { discoveryOrder, readSlugs, savedKey, seenKey } from "../../lib/discovery";
import { ProjectActions } from "./project-actions";
import { openMenuEvent } from "../../lib/sidebar";
import {
  ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock,
  Code2, FlaskConical, Hand, Info, LayoutGrid, Menu, MessageSquare, Palette,
  Pause, Play, Search, Shapes, Sparkles, Workflow, X,
} from "lucide-react";
import Image from "next/image";
import Link from "../ui/locale-link";
import { useReducedMotion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { track } from "../../lib/product-events";
import { compareProjectRank, getProjectLevel } from "../../lib/project-ranking";
import { LevelModel } from "../ranking/level-model";
import { categoryLabels, projectKindLabels, projectOwners, projectScreens, stageLabels, type Category, type Project } from "../../lib/types";
import { LoadingIndicator } from "../ui/loading-indicator";
import { FilterSelect } from "../ui/select";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { searchableTagline } from "../../lib/project-languages";
import { MediaViewer } from "./media-viewer";
import { ProjectIcon } from "./project-icon";
import { LoadError, MakerAvatar, normalizeSearch, useResource, Vote } from "./shared";
import styles from "./explore.module.css";

const preferencesKey = "vhouse:explore-preferences";
type Preferences = { category: string; priority: boolean; positions: Record<string, string> };
const categories = Object.keys(categoryLabels) as Category[];
const categoryIcons = { dev: Code2, productivity: Workflow, design: Palette, ai: Sparkles, other: Shapes };

function readPreferences(): Preferences {
  const fallback = { category: "", priority: false, positions: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) ?? "null");
    if (!saved) return fallback;
    return {
      category: typeof saved.category === "string" && Object.hasOwn(categoryLabels, saved.category) ? saved.category : "",
      priority: saved.priority === true,
      positions: saved.positions && typeof saved.positions === "object" ? saved.positions : {},
    };
  } catch { return fallback; }
}

export function Explore() {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [attempt, retry] = useState(0);
  const { data, error } = useResource<Project[]>(`/projects?locale=${useLocale()}`, attempt);
  const [active, setActive] = useState(0);
  const [preferences, setPreferences] = useState<Preferences>();
  const currentPreferences = useRef<Preferences>(undefined);
  useEffect(() => {
    const saved = readPreferences();
    currentPreferences.current = saved;
    setPreferences(saved);
  }, []);

  function remember(next: Preferences) {
    currentPreferences.current = next;
    try { localStorage.setItem(preferencesKey, JSON.stringify(next)); } catch { /* Continue without storage. */ }
  }

  function changePreferences(change: Partial<Pick<Preferences, "category" | "priority">>) {
    if (!currentPreferences.current) return;
    const next = { ...currentPreferences.current, ...change };
    remember(next);
    setPreferences(next);
    setHint(false);
  }
  const [hint, setHint] = useState(true);
  const reduced = useReducedMotion();
  const [autoplay, setAutoplay] = useState<boolean>();
  const [votes, setVotes] = useState<Record<string, Pick<Project, "votes" | "voted">>>({});
  const feed = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const resetSearchPosition = useRef(false);
  const [searching, setSearching] = useState(false);
  // Keep the reel at its pre-keyboard height so opening search never reflows the page.
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const allCategories = useRef<HTMLButtonElement>(null);
  const mobileCategory = useRef<HTMLDivElement>(null);
  const categoryStrip = useRef<HTMLDivElement>(null);
  const testCountId = useId();
  const [frozen, setFrozen] = useState<number>();
  const leader = useMemo(() => data?.filter(({ votes }) => votes > 0).sort(compareProjectRank)[0]?.slug, [data]);
  const ordered = useMemo(() => data && discoveryOrder(data, readSlugs(seenKey), readSlugs(savedKey)), [data]);
  const category = preferences?.category ?? "";
  const priority = preferences?.priority ?? false;
  const positionKey = `${category}:${priority}`;
  const projects = useMemo(() => {
    if (!preferences || !ordered) return undefined;
    const term = normalizeSearch(query);
    const matches = ordered.filter((p) => (!category || p.category === category) && (!term || normalizeSearch([
      p.name, searchableTagline(p), ...p.tags, ...projectOwners(p).flatMap((owner) => [owner.name, owner.handle]),
    ].join(" ")).includes(term)));
    return priority ? matches.sort((a, b) => Number(Boolean(b.openTest)) - Number(Boolean(a.openTest))) : matches;
  }, [ordered, query, preferences, category, priority]);
  const testCount = projects?.filter((project) => project.openTest).length;

  useLayoutEffect(() => {
    const strip = categoryStrip.current;
    const selected = strip?.querySelector('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const { left, right } = strip.getBoundingClientRect();
    const selectedBounds = selected.getBoundingClientRect();
    const offset = Math.min(0, selectedBounds.left - left - 4) + Math.max(0, selectedBounds.right - right + 4);
    if (offset) strip.scrollBy({ left: offset, behavior: "instant" });
  }, [category]);

  useLayoutEffect(() => {
    const slug = query || resetSearchPosition.current ? undefined : currentPreferences.current?.positions[positionKey];
    if (projects) resetSearchPosition.current = false;
    const index = Math.max(0, projects?.findIndex(project => project.slug === slug) ?? 0);
    setActive(index);
    if (feed.current) feed.current.scrollTo({ top: index * feed.current.clientHeight, behavior: "instant" });
  }, [positionKey, projects, query]);

  const viewed = useRef(new Set<string>());
  const currentSlug = projects?.[active]?.slug;
  useEffect(() => {
    if (!currentSlug) return;
    let timer: number | undefined;
    function schedule(slug: string) {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        const current = currentPreferences.current;
        if (current && !query) remember({ ...current, positions: { ...current.positions, [positionKey]: slug } });
        if (viewed.current.has(slug)) return;
        viewed.current.add(slug);
        if (viewed.current.size === 1) track("explore_open");
        if (viewed.current.size === 3) track("explore_three");
        try {
          localStorage.setItem(seenKey, JSON.stringify([slug, ...readSlugs(seenKey).filter(s => s !== slug)].slice(0, 300)));
        } catch { /* Continue without history. */ }
      }, 750);
    }
    const resume = () => schedule(currentSlug);
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [currentSlug, positionKey, query]);

  function changeQuery(value: string) {
    if (value === query) return;
    resetSearchPosition.current = !value;
    setQuery(value);
    setActive(0);
  }

  useLayoutEffect(() => {
    if (searching) input.current?.focus({ preventScroll: true });
  }, [searching]);

  function openSearch() {
    setFrozen(root.current?.getBoundingClientRect().height);
    setSearching(true);
  }

  function closeSearch() {
    changeQuery("");
    setSearching(false);
    setFrozen(undefined);
  }

  function step(direction: number) {
    const el = feed.current;
    if (el) el.scrollTo({ top: (active + direction) * el.clientHeight, behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <div ref={root} className={styles.explore} style={frozen ? { height: frozen } : undefined}>
      <header className={styles.header}>
        {!searching && <button className={`${styles.round} ${styles.menu}`} aria-label={t("Open menu")} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(openMenuEvent))}><Menu size={21} /></button>}
        {!searching && projects?.[active] && <>
          <span className={styles.remaining}>{t("{count} left", { count: formatNumber(projects.length - active - 1) })}</span>
          <ProjectActions key={projects[active].slug} project={{ ...projects[active], ...votes[projects[active].slug] }} surface="explore" />
        </>}
        {searching ? <div className={styles.search}>
          <Search size={19} aria-hidden />
          <input ref={input} type="search" enterKeyHint="search" dir="auto" value={query} aria-label={t("Search products")}
            placeholder={t("Search by project, maker or technology")} onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeSearch();
              if (event.key === "Enter") feed.current?.focus();
            }} />
          <button aria-label={t("Clear search")} onClick={closeSearch}><X size={19} /></button>
        </div> : <button className={styles.round} aria-label={t("Search products")} onClick={openSearch}><Search size={21} /></button>}
        {!!projects?.length && <div className={styles.steps}>
          <button className={styles.round} disabled={!active} aria-label={t("Previous project")} onClick={() => step(-1)}><ChevronUp /></button>
          <button className={styles.round} disabled={active === projects.length - 1} aria-label={t("Next project")} onClick={() => step(1)}><ChevronDown /></button>
        </div>}
      </header>
      <div className={styles.filters}>
        <div ref={mobileCategory} className={styles.mobileCategory}>
          <FilterSelect variant="field" label={t("Category")} value={category}
            onChange={(value) => changePreferences({ category: value })}
            options={[["", t("All categories")], ...categories.map((key) => [key, t(categoryLabels[key])] as const)]} />
        </div>
        <div ref={categoryStrip} className={styles.categories} role="group" aria-label={t("Category")}>
          <button ref={allCategories} type="button" aria-pressed={!category} onClick={() => changePreferences({ category: "" })}>
            <LayoutGrid size={16} aria-hidden />{t("All categories")}
          </button>
          {categories.map((key) => {
            const Icon = categoryIcons[key];
            return <button key={key} type="button" aria-pressed={category === key} onClick={() => changePreferences({ category: key })}>
              <Icon size={16} aria-hidden />{t(categoryLabels[key])}
            </button>;
          })}
        </div>
        <label className={styles.testPriority}>
          <FlaskConical size={17} aria-hidden />
          <span className={styles.testLabel}>{t("Open tests first")}</span>
          <span className={styles.mobileTestLabel}>{t("Ready to test")}</span>
          <input type="checkbox" checked={priority} aria-label={t("Open tests first")}
            aria-describedby={testCount === undefined ? undefined : testCountId}
            onChange={(event) => changePreferences({ priority: event.target.checked })} />
          {testCount !== undefined && <>
            <span className={styles.testCount} aria-hidden>{formatNumber(testCount)}</span>
            <span id={testCountId} className={styles.srOnly}>{t("Open tests in these results: {count}", { count: formatNumber(testCount) })}</span>
          </>}
        </label>
      </div>
      {error ? <LoadError onRetry={() => retry(attempt + 1)}>{t("Could not load projects.")}</LoadError>
        : !projects ? <LoadingIndicator label={t("Loading projects…")} />
        : !projects.length ? <div className={styles.empty}>
          <Search size={25} aria-hidden />
          <p role="status">{t(query || category ? "No projects match these filters." : "No projects yet.")}</p>
          {(query || category) && <button type="button" onClick={() => {
            closeSearch();
            changePreferences({ category: "", priority: false });
            const categoryTrigger = mobileCategory.current?.querySelector<HTMLButtonElement>("button");
            (categoryTrigger?.getClientRects().length ? categoryTrigger : allCategories.current)?.focus({ preventScroll: true });
          }}>{t("Clear filters")}</button>}
        </div>
        : <div ref={feed} key={`${positionKey}:${query}`} className={styles.feed} tabIndex={0} role="region" aria-label={t("Explore projects")}
          onPointerDown={() => setHint(false)}
          onScroll={({ currentTarget: el }) => {
            const index = Math.round(el.scrollTop / el.clientHeight);
            if (index !== active && projects[index]) {
              if (el.contains(document.activeElement)) el.focus({ preventScroll: true });
              track("explore_swipe", { project_id: projects[index].slug, position: index + 1 });
              setActive(index);
              setHint(false);
            }
          }}
          onKeyDown={(event) => {
            if ((event.target as HTMLElement).closest("dialog")) return;
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            step(event.key === "ArrowUp" ? -1 : 1);
          }}>
          {projects.map((project, index) => (
            <article key={project.slug} inert={active !== index} aria-hidden={active !== index} className={styles.reel} aria-label={project.name}>
              {Math.abs(index - active) <= 1 && <Reel project={{ ...project, ...votes[project.slug] }}
                onVote={(result) => setVotes((old) => ({ ...old, [project.slug]: result }))} active={active === index}
                playing={autoplay ?? !reduced} setPlaying={setAutoplay} hint={hint && !index} top={project.slug === leader} />}
            </article>
          ))}
        </div>}
    </div>
  );
}

function Reel({ project, active, playing, setPlaying, hint, top, onVote }: {
  onVote: (result: Pick<Project, "votes" | "voted">) => void;
  project: Project; active: boolean; playing: boolean; setPlaying: (value: boolean) => void; hint: boolean; top: boolean;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const { formatDate, formatNumber } = useFormats();
  const [failed, setFailed] = useState<string[]>([]);
  const tier = getProjectLevel(project.votes);
  const votesToNext = tier.next ? tier.next.minimum - project.votes : 0;
  const stack = [...project.tags.map((tag) => `#${tag}`), ...(project.aiStack ?? []).map(({ name }) => name)];
  const screens = projectScreens(project).filter(({ url }) => !failed.includes(url));
  const count = screens.length;
  const [portrait, setPortrait] = useState(false);
  const [selected, select] = useState(0);
  const current = selected % (count || 1);
  const [viewing, view] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<number | null>(null);
  const dragged = useRef(false);
  const rtl = locale === "fa";
  // Visual direction of "next": images advance toward the reading direction.
  const forward = rtl ? -1 : 1;
  const running = active && playing && drag === null && !viewing && !hidden && count > 1;
  const items = screens.map(({ url }, i) => ({
    url, alt: t("Image {index} of {name}", { index: formatNumber(i + 1), name: project.name }),
  }));

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => select((current + 1) % count), 6000);
    return () => window.clearTimeout(timer);
  }, [count, current, running]);

  function choose(index: number) {
    setPlaying(false);
    select((index + count) % count);
  }

  function release(clientX: number | null) {
    const delta = clientX === null || start.current === null ? 0 : clientX - start.current;
    start.current = null;
    setDrag(null);
    if (Math.abs(delta) > 36 && count > 1) {
      dragged.current = true;
      choose(current + (Math.sign(delta) === forward ? -1 : 1));
    }
  }

  return (
    <>
      {count > 0 && <Image unoptimized loading={active ? "eager" : "lazy"} fill src={items[current].url} className={styles.blur} alt=""
        onLoad={({ currentTarget: img }) => setPortrait(img.naturalHeight > 1.6 * img.naturalWidth)} />}
      <div className={styles.media} onKeyDown={(event) => {
        if (count < 2 || viewing || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        choose(current + ((event.key === "ArrowLeft") === rtl ? 1 : -1));
      }}>
        {count > 0 ? <>
          <div className={styles.gallery} data-portrait={portrait} data-dragging={drag !== null} role="group" aria-label={t("Project images")}
            style={{ "--drag": `${count > 1 ? drag ?? 0 : (drag ?? 0) / 4}px` } as CSSProperties}
            onPointerDown={(event) => {
              start.current = event.clientX;
              dragged.current = false;
              setDrag(0);
              (event.target as HTMLElement).setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => { if (start.current !== null) setDrag(event.clientX - start.current); }}
            onPointerCancel={() => release(null)}
            onPointerUp={(event) => release(event.clientX)}
            onClickCapture={(event) => {
              if (dragged.current && event.detail) event.stopPropagation();
            }}>
            {items.map(({ url, alt }, i) => {
              let offset = (i - current + count) % count;
              if (offset > count / 2) offset -= count;
              const near = Math.abs(offset) <= 1;
              const side = offset > 0 ? "next" : offset < 0 ? "previous" : undefined;
              return <button key={url} className={styles.frame} data-side={side} data-far={!near || undefined}
                style={{ "--pos": offset * forward } as CSSProperties}
                tabIndex={side ? -1 : 0} aria-hidden={!near || undefined}
                aria-label={side ? alt : t("View {label} full size", { label: alt })}
                onClick={() => side ? choose(i) : view(true)}>
                <Image unoptimized loading={active && near ? "eager" : "lazy"} width={720} height={1200} draggable={false} src={url} alt=""
                  onError={() => setFailed((old) => [...old, url])} />
              </button>;
            })}
            {hint && <Hand className={styles.hint} aria-hidden />}
          </div>
          {count > 1 && <div className={styles.controls}>
            <button className={styles.round} aria-label={t(playing ? "Pause images" : "Play images")} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <div className={styles.tracks}>
              {items.map(({ url }, i) => <button key={url} className={styles.track} aria-current={i === current}
                data-playing={running && i === current} aria-label={t("Image {index}", { index: formatNumber(i + 1) })}
                onClick={() => choose(i)} />)}
            </div>
            <button className={styles.round} aria-label={t("Previous image")} onClick={() => choose(current - 1)}><ChevronLeft size={20} /></button>
            <button className={styles.round} aria-label={t("Next image")} onClick={() => choose(current + 1)}><ChevronRight size={20} /></button>
          </div>}
        </> : <div className={styles.blank}><ProjectIcon project={project} size="lg" /><bdi>{project.name}</bdi></div>}
      </div>
      <div className={styles.info}>
        <div className={styles.identity}>
          <ProjectIcon project={project} />
          <div className={styles.title}>
            <div className={styles.name}>
              <h2 dir="auto">{project.name}</h2>
              {top && <Fire label={t("Top project")} />}
            </div>
            <div className={styles.maker}><MakerAvatar maker={project.maker} className={styles.avatar} /><bdi>{project.maker.name}</bdi></div>
          </div>
          <Vote surface="explore" project={project} variant="compact" className={styles.vote} onVote={onVote} />
        </div>
        {project.openTest ? <Link className={styles.request} data-kind="test" href={`/community/posts/${project.openTest.id}#test-feedback`}
          onClick={() => track("explore_test_open", { project_id: project.slug })}>
          <span className={styles.requestIcon}><FlaskConical size={19} aria-hidden /></span>
          <span className={styles.requestCopy}>
            <strong>{t("Test this project")}</strong>
            <bdi title={project.openTest.title}>{project.openTest.title}</bdi>
          </span>
          <span className={styles.requestTime}><Clock size={13} aria-hidden />{t("{minutes} min", { minutes: formatNumber(project.openTest.minutes) })}</span>
          <ArrowUpRight size={17} className={styles.requestArrow} aria-hidden />
        </Link> : project.feedback ? <Link className={styles.request} href={`/community/posts/${project.feedback.id}`}
          onClick={() => track("explore_feedback_open", { project_id: project.slug })}>
          <span className={styles.requestIcon}><MessageSquare size={19} aria-hidden /></span>
          <span className={styles.requestCopy}>
            <strong>{t("Feedback")}</strong>
            <bdi title={project.feedback.title}>{project.feedback.title}</bdi>
          </span>
          <ArrowUpRight size={17} className={styles.requestArrow} aria-hidden />
        </Link>
          : <p className={styles.tagline} dir="auto">{project.tagline}</p>}
        {project.description !== project.tagline && <p className={styles.description} dir="auto">{project.description}</p>}
        <div className={styles.level} data-level={tier.level}>
          <LevelModel className={styles.model} level={tier.level} category={project.category} />
          <div className={styles.levelText}>
            <span className={styles.badge}>{t("Level")} {formatNumber(tier.level)}</span>
            <strong>{t(tier.name)}</strong>
            <span className={styles.meter} style={{ "--progress": tier.progress } as CSSProperties}>
              <progress aria-label={t("Project level progress")} max={1} value={tier.progress} />
            </span>
            <span className={styles.toNext}>{tier.next
              ? t(votesToNext === 1 ? "Needs 1 vote to reach level {level}" : "Needs {count} votes to reach level {level}", { count: formatNumber(votesToNext), level: formatNumber(tier.next.level) })
              : t("Highest project level")}</span>
          </div>
        </div>
        <dl className={styles.facts}>
          <div><dt>{t("Total votes")}</dt><dd>{formatNumber(project.votes)}</dd></div>
          <div><dt>{t("Stage")}</dt><dd>{t(stageLabels[project.stage])}</dd></div>
          <div><dt>{t("Category")}</dt><dd>{t(categoryLabels[project.category])}</dd></div>
          {project.kind && <div><dt>{t("Project type")}</dt><dd>{t(projectKindLabels[project.kind])}</dd></div>}
          <div><dt>{t("Launch date")}</dt><dd>{formatDate(project.createdAt)}</dd></div>
        </dl>
        {stack.length > 0 && <div className={styles.chips}>
          {stack.map((item, i) => <span key={`${i}:${item}`} dir="auto">{item}</span>)}
        </div>}
        <div className={styles.actions}>
          {project.website && <a className={styles.visit} href={project.website} onClick={() => track("project_website_click", { project_id: project.slug, surface: "explore" })} target="_blank" rel="noopener noreferrer">{t("Visit website")}<ArrowUpRight size={20} aria-hidden /></a>}
          <Link prefetch={false} href={`/projects/${encodeURIComponent(project.slug)}`} onClick={() => track("explore_project_open", { project_id: project.slug })}><Info size={20} aria-hidden />{t("Details")}</Link>
        </div>
      </div>
      {viewing && count > 0 && <MediaViewer items={items} start={current} onClose={() => view(false)} />}
    </>
  );
}

/** A cartoon flame that flickers beside the name of the current top-voted project. */
function Fire({ label }: { label: string }) {
  return (
    <span className={styles.fire} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 32" aria-hidden>
        <path className={styles.flameBack} d="M13 2c3 5 8 8 8 15.5A8.5 8.5 0 0 1 6 23c-1.4-3 .2-6.5 2.2-8.6.3 2.2 1.5 3.3 2.6 3.4C9.6 12 11 6.5 13 2Z" />
        <path className={styles.flameOuter} d="M12 1c1 6 7 9 7 17a7 7 0 0 1-14 0c0-3 1.5-5 3-6.5.1 2.5 1.6 3.5 2.6 3.5C9 10 10 5 12 1Z" />
        <path className={styles.flameMid} d="M12 11c1 3 4.5 4.5 4.5 8.5a4.5 4.5 0 0 1-9 0c0-2 1-3.2 2-4 .3 1.3 1 2 1.8 2C10.6 15 11 13 12 11Z" />
        <path className={styles.flameCore} d="M12 18.5c.8 1.5 2.3 2.2 2.3 3.8a2.3 2.3 0 0 1-4.6 0c0-1.3 1-2.2 2.3-3.8Z" />
        <path className={styles.shine} d="M8.4 17.5c-.6 1.6-.5 3.3.4 4.6" />
        <circle className={styles.ember} cx="7" cy="10" r="1.2" />
        <circle className={styles.ember} cx="17.5" cy="8" r="1" />
        <circle className={styles.ember} cx="12" cy="4" r=".8" />
      </svg>
    </span>
  );
}
