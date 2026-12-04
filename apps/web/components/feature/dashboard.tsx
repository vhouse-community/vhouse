"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { api } from "../../lib/api";
import { stageLabels, type Project } from "../../lib/types";
import { LoadError, isApiStatus, Page, ProjectOwners, Status, useResource } from "./shared";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";
import dashboard from "./dashboard.module.css";

type Counts = { views: number; clicks: number };
type DailyCounts = Counts & { day: string };
type ProjectStats = Project & Counts & { series: DailyCounts[] };
type Range = 7 | 30;

function totals(series: DailyCounts[]) {
  return series.reduce(({ views, clicks }, day) => ({
    views: views + day.views,
    clicks: clicks + day.clicks,
  }), { views: 0, clicks: 0 });
}

function Trend({ series }: { series: DailyCounts[] }) {
  const { formatNumber, formatDay } = useFormats();
  const t = useTranslator();
  const peak = Math.max(...series.map(({ views, clicks }) => Math.max(views, clicks)));
  if (peak === 0) {
    return <p className={dashboard.noActivity}>{t("No views or clicks in this period.")}</p>;
  }

  const step = Math.ceil(peak / 2);
  const ticks = peak === 1 ? [1, 0] : [step * 2, step, 0];
  const max = ticks[0];

  return (
    <>
      <div className={dashboard.chart} style={{ "--days": series.length } as CSSProperties} aria-hidden="true">
        <div className={dashboard.ticks}>
          {ticks.map((tick) => <span key={tick}>{formatNumber(tick)}</span>)}
        </div>
        <div className={dashboard.plot}>
          <div className={dashboard.gridlines}>
            {ticks.map((tick) => <span key={tick} />)}
          </div>
          <div className={dashboard.bars}>
            {series.map(({ day, views, clicks }) => (
              <div className={dashboard.barPair} key={day}
                title={t("{date}, {views} views, {clicks} clicks", { date: formatDay(day), views: formatNumber(views), clicks: formatNumber(clicks) })}>
                <span className={dashboard.viewBar} style={{ height: `${views / max * 100}%` }} />
                <span className={dashboard.clickBar} style={{ height: `${clicks / max * 100}%` }} />
              </div>
            ))}
          </div>
        </div>
        <div className={dashboard.dates}>
          {(series.length === 7 ? [0, 2, 4, 6] : [0, 7, 14, 21, 29]).map((index) => {
            const { day } = series[index];
            return (
              <span key={day} style={{ gridColumn: index + 1 }} className={index === 21 ? dashboard.wideDate : undefined}>
                {formatDay(day, true)}
              </span>
            );
          })}
        </div>
      </div>
      <details className={dashboard.daily}>
        <summary>{t("Daily stats")}</summary>
        <table>
          <thead><tr><th scope="col">{t("Date")}</th><th scope="col">{t("Views")}</th><th scope="col">{t("Clicks")}</th></tr></thead>
          <tbody>
            {series.slice().reverse().map(({ day, views, clicks }) => (
              <tr key={day}>
                <th scope="row"><time dateTime={day}>{formatDay(day)}</time></th>
                <td>{formatNumber(views)}</td>
                <td>{formatNumber(clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function ProjectRow({ project, range }: { project: ProjectStats; range: Range }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const { views, clicks } = range === 30 ? project : totals(project.series.slice(-range));
  return (
    <article className={dashboard.project}>
      <div className={dashboard.projectName}>
        <Link href={`/projects/${project.slug}`}><h3><bdi>{project.name}</bdi></h3></Link>
        <span className={styles.stage}>{t(stageLabels[project.stage])}</span>
        {project.owners && project.owners.length > 1 && <ProjectOwners project={project} />}
      </div>
      <dl className={dashboard.projectMetrics}>
        <div><dt>{t("Views")}</dt><dd>{formatNumber(views)}</dd></div>
        <div><dt>{t("Clicks")}</dt><dd>{formatNumber(clicks)}</dd></div>
        <div><dt>{t("Total votes")}</dt><dd>{formatNumber(project.votes)}</dd></div>
      </dl>
      <div className={styles.actions}>
        <Link className="button" href={`/submit?edit=${encodeURIComponent(project.slug)}`}
          aria-label={t("Edit {name}", { name: project.name })}>{t("Edit")}</Link>
        <Link className="button" href={`/community?tab=updates&project=${encodeURIComponent(project.slug)}`}
          aria-label={t("Post update {name}", { name: project.name })}>{t("Post update")}</Link>
      </div>
    </article>
  );
}

function Analytics({ projects }: { projects: ProjectStats[] }) {
  const { formatNumber, formatDay, formatPercent } = useFormats();
  const t = useTranslator();
  const [range, setRange] = useState<Range>(30);
  const [slug, setSlug] = useState("");
  const filtered = projects.filter((project) => !slug || project.slug === slug);
  const days = projects[0].series.slice(-range);
  const series = days.map(({ day }, index) => {
    let views = 0;
    let clicks = 0;
    for (const project of filtered) {
      const counts = project.series[project.series.length - days.length + index];
      views += counts.views;
      clicks += counts.clicks;
    }
    return { day, views, clicks };
  });
  const { views, clicks } = totals(series);

  return (
    <div className={dashboard.analytics}>
      <section className={dashboard.panel} aria-labelledby="analytics-title">
        <div className={dashboard.toolbar}>
          <h2 id="analytics-title">{t("Views and clicks over time")}</h2>
          <div className={dashboard.filters}>
            <div className={dashboard.projectFilter}>
              <FilterSelect label={t("Product")} value={slug} onChange={setSlug}
                options={[["", t("All products")], ...projects.map((project) => [project.slug, project.name] as const)]} />
            </div>
            <div role="group" aria-label={t("Date range")} className={dashboard.ranges}>
              {([7, 30] as const).map((days) => (
                <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)}>
                  {t("{count} days", { count: formatNumber(days) })}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className={dashboard.period} aria-live="polite">
          <time dateTime={series[0].day}>{formatDay(series[0].day)}</time>
          {" "}{t("to")}{" "}
          <time dateTime={series[series.length - 1].day}>{formatDay(series[series.length - 1].day)}</time>
        </p>
        <dl className={dashboard.summary} aria-live="polite">
          <div><dt><span className={dashboard.viewKey} aria-hidden="true" />{t("Views")}</dt><dd>{formatNumber(views)}</dd></div>
          <div><dt><span className={dashboard.clickKey} aria-hidden="true" />{t("Product clicks")}</dt><dd>{formatNumber(clicks)}</dd></div>
          <div>
            <dt>{t("Click-through rate")}</dt>
            <dd>{views > 0 ? formatPercent(clicks / views) : <><span aria-hidden="true">—</span><span className={dashboard.srOnly}>{t("Unavailable without views")}</span></>}</dd>
          </div>
        </dl>
        <Trend series={series} />
        <p className={dashboard.note}>{t("Views and clicks count once per browser, per product, per day in Tehran time.")}</p>
      </section>
      <section aria-labelledby="projects-title">
        <div className={dashboard.projects}>
          <div className={dashboard.projectsHeader}>
            <h2 id="projects-title">{t("My products")}</h2>
            <Link href="/submit" className="button">{t("List a product")}</Link>
          </div>
          {filtered.map((project) => <ProjectRow key={project.slug} project={project} range={range} />)}
        </div>
      </section>
    </div>
  );
}

export function Dashboard() {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useResource<ProjectStats[]>("/dashboard", attempt);
  const guest = isApiStatus(error, 401);

  async function logout() {
    setPending(true);
    setLogoutFailed(false);
    try {
      await api("/auth/logout", { method: "POST" });
      window.dispatchEvent(new CustomEvent("vhouse:session"));
      router.replace("/");
    } catch {
      setLogoutFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Page wide title={t("How are your products doing?")} description={t("Track your projects, edit details, and post progress updates.")} action={<div className={styles.actions}>
      {data && <Link href="/dashboard/profile" className="button">{t("Edit profile")}</Link>}
      {data && <button className="button" disabled={pending} type="button" onClick={logout}>{t("Sign out")}</button>}
      {!data?.length && <Link href="/submit" className="button primary">{t("List a product")}</Link>}
    </div>}>
      {logoutFailed && <Status error>{t("Could not sign out. Try again.")}</Status>}
      {guest ? (
        <div className={styles.actions}>
          <span>{t("Sign in to view analytics.")}</span>
          <Link href="/login?next=%2Fdashboard" className="button primary">{t("Sign in")}</Link>
        </div>
      ) : error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load analytics.")}</LoadError> : !data ? <LoadingIndicator label={t("Loading analytics…")} /> : data.length ? (
        <Analytics projects={data} />
      ) : <Status>{t("You have no projects yet. List your first product.")}</Status>}
    </Page>
  );
}
