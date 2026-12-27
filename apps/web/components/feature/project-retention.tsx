"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { track } from "../../lib/product-events";
import Link from "../ui/locale-link";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { LoadError, Status, useResource } from "./shared";
import styles from "./project-retention.module.css";

type WatchedProject = { slug: string; name: string };
type WatchState = { active: boolean; signedIn: boolean };
type WatchlistData = { includeInRecap: boolean; projects: WatchedProject[] };
type RecapProject = WatchedProject & {
  views: number; clicks: number; helpful: number; pending: number;
  coverage: "none" | "partial" | "full";
};
type RecapData = {
  startDay: string; lastDay: string; includeWatched: boolean; projects: RecapProject[];
  watchedUpdates: { id: string; title: string; project: WatchedProject | null }[];
};

const projectPath = (slug: string) => `/projects/${encodeURIComponent(slug)}`;
const watchEndpoint = (slug: string) => projectPath(slug) + "/watch";
const put = (active: boolean) => ({ method: "PUT", body: JSON.stringify({ active }) });

export function ProjectWatchButton({ slug }: { slug: string }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<WatchState>(watchEndpoint(slug), attempt);
  const [saved, setSaved] = useState<WatchState>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const watch = saved ?? state.data;
  const login = !watch?.signedIn && watch;
  const Icon = watch?.active ? BellOff : Bell;

  if (state.error) return <button type="button" className="button" onClick={() => setAttempt((value) => value + 1)}>
    {t("Retry loading project follow")}
  </button>;

  return <div className={styles.watchAction} id="watch-project">
    {login ? <Link className="button" href={`/login?next=${encodeURIComponent(projectPath(slug) + "#watch-project")}`}>
      <Bell size={17} aria-hidden />{t("Follow project")}
    </Link> : <button type="button" className="button" aria-pressed={watch?.active ?? false}
      disabled={!watch || pending} onClick={async () => {
        if (!watch || pending) return;
        setPending(true);
        setFailed(false);
        try {
          const next = await api<WatchState>(watchEndpoint(slug), put(!watch.active));
          setSaved(next);
          if (next.active) track("project_follow", { project_id: slug, surface: "detail" });
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) setSaved({ active: false, signedIn: false });
          else setFailed(true);
        } finally { setPending(false); }
      }}>
      <Icon size={17} aria-hidden />{t("Follow project")}
    </button>}
    {watch?.active && <Link className="button" href="/following#project-watchlist">{t("Project watchlist")}</Link>}
    {failed && <Status error>{t("Could not update your project watchlist.")}</Status>}
  </div>;
}

export function ProjectWatchlist({ onChange }: { onChange: () => void }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<WatchlistData>(`/dashboard/watchlist?locale=${useLocale()}`, attempt);
  const [saved, setSaved] = useState<WatchlistData>();
  const [pending, setPending] = useState<string>();
  const [failed, setFailed] = useState(false);
  const data = saved ?? state.data;

  async function change(key: string, operation: () => Promise<WatchlistData>, optimistic?: WatchlistData) {
    if (pending) return;
    setPending(key);
    setFailed(false);
    if (optimistic) setSaved(optimistic);
    try { setSaved(await operation()); }
    catch {
      if (optimistic) setSaved(data);
      setFailed(true);
    } finally { setPending(undefined); }
  }

  return <section className={styles.panel} id="project-watchlist" aria-labelledby="project-watchlist-title">
    <h2 id="project-watchlist-title">{t("Project watchlist")}</h2>
    {state.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load your project watchlist.")}</LoadError>
      : !data ? <Status>{t("Loading…")}</Status> : <>
        {data.projects.length ? <ul className={styles.list}>{data.projects.map((project) => <li className={styles.actions} key={project.slug}>
          <Link href={projectPath(project.slug)}><bdi>{project.name}</bdi></Link>
          <button type="button" className="button" aria-label={t("Unfollow {name}", { name: project.name })} disabled={Boolean(pending)}
            onClick={() => void change(project.slug, async () => {
              try { await api(watchEndpoint(project.slug), put(false)); }
              catch (error) { if (!(error instanceof ApiError && error.status === 404)) throw error; }
              onChange();
              return { ...data, projects: data.projects.filter(({ slug }) => slug !== project.slug) };
            })}>{t("Unfollow project")}</button>
        </li>)}</ul> : <p>{t("Follow a project to see its build updates here.")} <Link href="/projects">{t("Discover projects")}</Link></p>}
        <label className={styles.preference}>
          <input type="checkbox" checked={data.includeInRecap} disabled={Boolean(pending)} onChange={(event) => {
            const active = event.target.checked;
            void change("recap", async () => ({ ...data, ...await api<{ includeInRecap: boolean }>("/dashboard/watchlist/recap", put(active)) }),
              { ...data, includeInRecap: active });
          }} />
          {t("Include followed project updates in my weekly recap")}
        </label>
        <Link href="/profile#weekly-recap">{t("View weekly recap")}</Link>
      </>}
    {failed && <Status error>{t("Could not update your project watchlist.")}</Status>}
  </section>;
}

export function WeeklyRecap() {
  const t = useTranslator();
  const { formatDay, formatNumber } = useFormats();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<RecapData>(`/dashboard/weekly-recap?locale=${useLocale()}`, attempt);
  useEffect(() => {
    if (state.data && location.hash === "#weekly-recap") document.getElementById("weekly-recap")?.scrollIntoView();
  }, [state.data]);

  return <section className={styles.panel} id="weekly-recap" aria-labelledby="weekly-recap-title">
    <h3 id="weekly-recap-title">{t("Weekly recap")}</h3>
    {state.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load your weekly recap.")}</LoadError>
      : !state.data ? <Status>{t("Loading…")}</Status> : <>
        <p>{t("Last completed week in Tehran")} · <time dateTime={state.data.startDay}>{formatDay(state.data.startDay)}</time>
          {" – "}<time dateTime={state.data.lastDay}>{formatDay(state.data.lastDay)}</time></p>
        {!state.data.projects.length && <p>{t("List a project to see its weekly activity here.")}</p>}
        {state.data.projects.map((project) => {
          const path = projectPath(project.slug);
          const action = project.pending ? { href: "#feedback-inbox", label: "Review feedback", method: "review" }
            : project.views || project.clicks || project.helpful ? { href: path + "#project-testing", label: "Request a test", method: "test" }
            : { href: path + "#launch-kit", label: "Share a project", method: "share" };
          return <article className={styles.recapRow} key={project.slug}>
            <h4><Link href={path}><bdi>{project.name}</bdi></Link></h4>
            {project.coverage === "none" ? <p>{t("This project was published after the recap week.")}</p> : <>
              <dl className={styles.metrics}>
                <div><dt>{t("Views")}</dt><dd>{formatNumber(project.views)}</dd></div>
                <div><dt>{t("Outbound clicks")}</dt><dd>{formatNumber(project.clicks)}</dd></div>
                <div><dt>{t("Helpful feedback")}</dt><dd>{formatNumber(project.helpful)}</dd></div>
              </dl>
              {project.coverage === "partial" && <p>{t("This project was published during the recap week.")}</p>}
              {project.views + project.clicks + project.helpful + project.pending === 0 && <p>{t("No activity recorded this week.")}</p>}
            </>}
            <Link className="button" href={action.href}
              onClick={() => track("weekly_recap_action", { project_id: project.slug, method: action.method })}>{t(action.label)}</Link>
          </article>;
        })}
        {state.data.includeWatched && <div>
          <h4>{t("Updates from followed projects")}</h4>
          {state.data.watchedUpdates.length ? <ul className={styles.list}>{state.data.watchedUpdates.map((update) =>
            <li key={update.id}>
              <Link href={`/community/posts/${encodeURIComponent(update.id)}`}
                onClick={() => track("weekly_recap_action", { project_id: update.project?.slug, method: "watched_update" })}>
                <bdi>{update.title}</bdi></Link> {update.project && <bdi>· {update.project.name}</bdi>}
            </li>)}</ul> : <p>{t("No followed project updates in this recap.")}</p>}
        </div>}
      </>}
  </section>;
}
