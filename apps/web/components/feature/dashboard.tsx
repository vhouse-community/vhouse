"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { api } from "../../lib/api";
import { fa, stageLabels, type Project } from "../../lib/types";
import { isApiStatus, Page, Status, useResource } from "./shared";
import styles from "./feature.module.css";
import dashboard from "./dashboard.module.css";

type Counts = { views: number; clicks: number };
type DailyCounts = Counts & { day: string };
type ProjectStats = Project & Counts & { series: DailyCounts[] };
type Range = 7 | 30;

const percent = new Intl.NumberFormat("fa-IR", { style: "percent", maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("fa-IR", { month: "numeric", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function formatDay(day: string, formatter = fullDate) {
  return formatter.format(new Date(`${day}T00:00:00Z`));
}

function totals(series: DailyCounts[]) {
  return series.reduce(({ views, clicks }, day) => ({
    views: views + day.views,
    clicks: clicks + day.clicks,
  }), { views: 0, clicks: 0 });
}

function Trend({ series }: { series: DailyCounts[] }) {
  const peak = Math.max(...series.map(({ views, clicks }) => Math.max(views, clicks)));
  if (peak === 0) {
    return <p className={dashboard.noActivity}>در این بازه بازدید یا کلیکی ثبت نشده.</p>;
  }

  const step = Math.ceil(peak / 2);
  const ticks = peak === 1 ? [1, 0] : [step * 2, step, 0];
  const max = ticks[0];

  return (
    <>
      <div className={dashboard.chart} style={{ "--days": series.length } as CSSProperties} aria-hidden="true">
        <div className={dashboard.ticks}>
          {ticks.map((tick) => <span key={tick}>{fa(tick)}</span>)}
        </div>
        <div className={dashboard.plot}>
          <div className={dashboard.gridlines}>
            {ticks.map((tick) => <span key={tick} />)}
          </div>
          <div className={dashboard.bars}>
            {series.map(({ day, views, clicks }) => (
              <div className={dashboard.barPair} key={day}
                title={`${formatDay(day)}، ${fa(views)} بازدید، ${fa(clicks)} کلیک`}>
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
                {formatDay(day, shortDate)}
              </span>
            );
          })}
        </div>
      </div>
      <details className={dashboard.daily}>
        <summary>آمار روزانه</summary>
        <table>
          <thead><tr><th scope="col">روز</th><th scope="col">بازدید</th><th scope="col">کلیک</th></tr></thead>
          <tbody>
            {series.slice().reverse().map(({ day, views, clicks }) => (
              <tr key={day}>
                <th scope="row"><time dateTime={day}>{formatDay(day)}</time></th>
                <td>{fa(views)}</td>
                <td>{fa(clicks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function ProjectRow({ project, range }: { project: ProjectStats; range: Range }) {
  const { views, clicks } = range === 30 ? project : totals(project.series.slice(-range));
  return (
    <article className={dashboard.project}>
      <div className={dashboard.projectName}>
        <Link href={`/projects/${project.slug}`}><h3><bdi>{project.name}</bdi></h3></Link>
        <span className={styles.stage}>{stageLabels[project.stage]}</span>
      </div>
      <dl className={dashboard.projectMetrics}>
        <div><dt>بازدید</dt><dd>{fa(views)}</dd></div>
        <div><dt>کلیک</dt><dd>{fa(clicks)}</dd></div>
        <div><dt>کل رأی‌ها</dt><dd>{fa(project.votes)}</dd></div>
      </dl>
      <div className={styles.actions}>
        <Link className="button" href={`/submit?edit=${encodeURIComponent(project.slug)}`}
          aria-label={`ویرایش ${project.name}`}>ویرایش</Link>
        <Link className="button" href={`/community?tab=updates&project=${encodeURIComponent(project.slug)}`}
          aria-label={`ثبت پیشرفت ${project.name}`}>ثبت پیشرفت</Link>
      </div>
    </article>
  );
}

function Analytics({ projects }: { projects: ProjectStats[] }) {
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
          <h2 id="analytics-title">روند بازدید و کلیک</h2>
          <div className={dashboard.filters}>
            <label className={dashboard.projectFilter}>
              <span>محصول</span>
              <select value={slug} onChange={(event) => setSlug(event.target.value)}>
                <option value="">همه محصولات</option>
                {projects.map((project) => <option key={project.slug} value={project.slug}>{project.name}</option>)}
              </select>
            </label>
            <div role="group" aria-label="بازه زمانی" className={dashboard.ranges}>
              {([7, 30] as const).map((days) => (
                <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)}>
                  {fa(days)} روز
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className={dashboard.period} aria-live="polite">
          <time dateTime={series[0].day}>{formatDay(series[0].day)}</time>
          {" تا "}
          <time dateTime={series[series.length - 1].day}>{formatDay(series[series.length - 1].day)}</time>
        </p>
        <dl className={dashboard.summary} aria-live="polite">
          <div><dt><span className={dashboard.viewKey} aria-hidden="true" />بازدید</dt><dd>{fa(views)}</dd></div>
          <div><dt><span className={dashboard.clickKey} aria-hidden="true" />کلیک روی محصول</dt><dd>{fa(clicks)}</dd></div>
          <div>
            <dt>نرخ کلیک</dt>
            <dd>{views > 0 ? percent.format(clicks / views) : <><span aria-hidden="true">—</span><span className={dashboard.srOnly}>بدون بازدید قابل محاسبه نیست</span></>}</dd>
          </div>
        </dl>
        <Trend series={series} />
        <p className={dashboard.note}>برای هر محصول، بازدید و کلیک هر مرورگر روزی یک‌بار به وقت تهران شمرده می‌شه.</p>
      </section>
      <section aria-labelledby="projects-title">
        <div className={dashboard.projects}>
          <div className={dashboard.projectsHeader}>
            <h2 id="projects-title">محصولات من</h2>
            <Link href="/submit" className="button">معرفی محصول</Link>
          </div>
          {filtered.map((project) => <ProjectRow key={project.slug} project={project} range={range} />)}
        </div>
      </section>
    </div>
  );
}

export function Dashboard() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const { data, error } = useResource<ProjectStats[]>("/dashboard");
  const guest = isApiStatus(error, 401);

  async function logout() {
    setPending(true);
    setLogoutFailed(false);
    try {
      await api("/auth/logout", { method: "POST" });
      window.dispatchEvent(new CustomEvent("shipir:session"));
      router.replace("/");
    } catch {
      setLogoutFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Page title="محصولت چطور پیش می‌ره؟" description="آمار هر پروژه و دسترسی سریع به ویرایش و ثبت پیشرفت." action={<div className={styles.actions}>
      {data && <Link href="/dashboard/profile" className="button">ویرایش پروفایل</Link>}
      {data && <button className="button" disabled={pending} type="button" onClick={logout}>خروج از حساب</button>}
      {!data?.length && <Link href="/submit" className="button primary">معرفی محصول</Link>}
    </div>}>
      {logoutFailed && <Status error>خروج از حساب انجام نشد. دوباره امتحان کن.</Status>}
      {guest ? (
        <div className={styles.actions}>
          <span>برای دیدن آمار وارد حساب شو.</span>
          <Link href="/login?next=%2Fdashboard" className="button primary">ورود</Link>
        </div>
      ) : error ? <Status error>دریافت آمار ممکن نبود. صفحه رو تازه کن.</Status> : !data ? <Status>در حال بارگیری آمار…</Status> : data.length ? (
        <Analytics projects={data} />
      ) : <Status>هنوز پروژه‌ای نداری. اولین محصولت رو معرفی کن.</Status>}
    </Page>
  );
}
