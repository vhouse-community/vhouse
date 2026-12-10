"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { PiFlagCheckered, PiUsersThree } from "react-icons/pi";
import { useId } from "react";
import { getDemoProject } from "../../lib/demo-projects";
import { type Project } from "../../lib/types";
import styles from "./project-demo.module.css";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const revenueSteps = [0, 300, 500, 800, 1100] as const;

function RevenueMark({ value }: { value: number }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const tier = revenueSteps.findLastIndex((minimum) => value >= minimum) + 1;
  const id = useId();
  return (
    <span className={styles.revenueMark} data-money-tier={tier}
      role="img" aria-label={t("Sample revenue tier {index} of 5", { index: formatNumber(tier) })}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-metal`} x2="1" y2="1">
            <stop className={styles.coinHighlight} />
            <stop offset=".5" className={styles.coinMidtone} />
            <stop offset="1" className={styles.coinShade} />
          </linearGradient>
        </defs>
        <ellipse cx="23" cy="36" rx="16" ry="4" fill="#000" opacity=".28" />
        <g transform="rotate(-19 22 22)">
          <ellipse cx="24" cy="24" rx="14" ry="17" className={styles.coinRim} />
          <ellipse cx="20" cy="21" rx="14" ry="17" fill={`url(#${id}-metal)`} stroke="#fffa" />
          <ellipse cx="20" cy="21" rx="10.5" ry="13" fill="none" stroke="#000" strokeOpacity=".18" />
          <text x="21" y="30" className={styles.dollarDepth}>$</text>
          <text x="19" y="28" className={styles.dollarFace}>$</text>
        </g>
      </svg>
    </span>
  );
}

export function DemoCardStats({ project }: { project: Project }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const demo = getDemoProject(project);
  if (!demo) return null;
  return (
    <dl className={styles.cardStats} aria-label={t("Sample stats")}>
      <div className={styles.revenueStat}>
        <dt>{t("Sample monthly revenue")}</dt>
        <dd><bdi dir="ltr">{dollars.format(demo.monthlyRevenueUSD[5])}</bdi><RevenueMark value={demo.monthlyRevenueUSD[5]} /></dd>
      </div>
      <div><dt><PiUsersThree aria-hidden /> {t("Sample testers")}</dt><dd>{t("{count} people", { count: formatNumber(demo.testers) })}</dd></div>
    </dl>
  );
}

export function ProjectDemo({ project }: { project: Project }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const demo = getDemoProject(project);
  const id = useId();
  if (!demo) return null;
  const { monthlyRevenueUSD } = demo;
  const step = Math.max(100, Math.ceil(Math.max(...monthlyRevenueUSD) / 300) * 100);
  const max = step * 3;
  const ticks = [max, step * 2, step, 0];
  const points = monthlyRevenueUSD.map((value, index) => [56 + index * 67, 112 - value / max * 96]);
  const line = points.map((point) => point.join(",")).join(" ");
  const summary = monthlyRevenueUSD.map((value, index) => t("Month {index}, {amount}", { index: formatNumber(index + 1), amount: dollars.format(value) })).join("; ");

  return (
    <section className={styles.report} aria-labelledby={id}>
      <header><h2 id={id}>{t("Project growth")}</h2><span>{t("Illustrative data")}</span></header>
      <div className={styles.aspiration}>
        <PiFlagCheckered size={23} aria-hidden />
        <div><h3>{t("Next milestone")}</h3><p>{t(demo.aspiration)}</p></div>
      </div>
      <DemoCardStats project={project} />
      <figure className={styles.chart}>
        <figcaption>{t("Six-month revenue estimate")} <small>USD</small></figcaption>
        <svg viewBox="0 0 418 128" role="img" aria-label={summary}>
          {ticks.map((value, index) => {
            const y = 16 + index * 32;
            return <g key={value}>
              <text x="49" y={y + 4} textAnchor="end" className={styles.axisLabel}>{dollars.format(value)}</text>
              <line x1="56" x2="391" y1={y} y2={y} className={styles.gridLine} />
            </g>;
          })}
          <polygon points={`56,112 ${line} 391,112`} className={styles.area} />
          <polyline points={line} className={styles.line} />
          {points.map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" className={styles.point} />)}
        </svg>
        <div className={styles.months} aria-hidden="true">
          {monthlyRevenueUSD.map((value, index) => <span key={index}>{t("Month")} {formatNumber(index + 1)} <strong dir="ltr">{dollars.format(value)}</strong></span>)}
        </div>
      </figure>
    </section>
  );
}
