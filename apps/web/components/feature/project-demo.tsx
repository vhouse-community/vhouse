"use client";

import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PiFlagCheckered, PiUsersThree } from "react-icons/pi";
import { useId, useState } from "react";
import { getDemoProject } from "../../lib/demo-projects";
import { fa, type Project } from "../../lib/types";
import { ProjectPreview } from "../home/project-preview";
import styles from "./project-demo.module.css";

const photoLabels: Record<string, string> = {
  workspace: "میز کار و محیط توسعه",
  studio: "نمایی از فضای کار تیمی",
  mobile: "تلفن همراه و اپلیکیشن‌ها",
  landscape: "طبیعت و مسیرهای گردش",
  arcade: "فضای بازی‌های آرکید",
  space: "چشم‌انداز زمین از مدار",
  winter: "چشم‌انداز زمستانی",
};

export function ProjectGallery({ project }: { project: Project }) {
  const demo = getDemoProject(project);
  const [selected, setSelected] = useState(0);
  const reduced = useReducedMotion();
  const uploaded = project.images ?? [];
  const photo = uploaded.length
    ? { url: uploaded[selected]?.url, alt: `تصویر ${fa(selected + 1)} از ${project.name}` }
    : demo?.photos[selected - 1] && { url: `/demo/${demo.photos[selected - 1]}.webp`, alt: photoLabels[demo.photos[selected - 1]] };

  return (
    <section aria-label="تصاویر پروژه" className={styles.gallery}>
      <div className={styles.galleryFrame}>
        <AnimatePresence initial={false} mode="wait">
          <motion.div key={selected} initial={reduced ? false : { opacity: 0, scale: .99 }}
            animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : .16 }}>
            {photo && photo.url ? <Image src={photo.url} alt={photo.alt} width={900} height={506}
              className={styles.galleryPhoto} loading="eager" unoptimized /> : <ProjectPreview project={project} describe />}
          </motion.div>
        </AnimatePresence>
      </div>
      {uploaded.length > 1 && <div className={styles.thumbnails} role="group" aria-label="انتخاب تصویر">
        {uploaded.map((image, index) => (
          <button type="button" key={image.id} aria-pressed={selected === index} aria-label={`تصویر ${fa(index + 1)}`}
            onClick={() => setSelected(index)}>
            <Image src={image.url} width={112} height={64} alt="" unoptimized />
          </button>
        ))}
      </div>}
      {!uploaded.length && demo && <div className={styles.thumbnails} role="group" aria-label="انتخاب تصویر">
        <button type="button" aria-pressed={selected === 0} aria-label="پیش‌نمایش پروژه" onClick={() => setSelected(0)}>
          <ProjectPreview project={project} cover />
        </button>
        {demo.photos.map((image, index) => (
          <button type="button" key={image} aria-pressed={selected === index + 1}
            aria-label={photoLabels[image]} onClick={() => setSelected(index + 1)}>
            <Image src={`/demo/${image}.webp`} width={112} height={64} alt="" unoptimized />
          </button>
        ))}
        <span>پیش‌نمایش و عکس‌های الهام‌بخش آزمایشی</span>
      </div>}
    </section>
  );
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const revenueSteps = [0, 300, 500, 800, 1100] as const;

function RevenueMark({ value }: { value: number }) {
  const tier = revenueSteps.findLastIndex((minimum) => value >= minimum) + 1;
  const id = useId();
  return (
    <span className={styles.revenueMark} data-money-tier={tier}
      role="img" aria-label={`ردهٔ درآمد آزمایشی ${fa(tier)} از ۵`}>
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
  const demo = getDemoProject(project);
  if (!demo) return null;
  return (
    <dl className={styles.cardStats} aria-label="آمار آزمایشی">
      <div className={styles.revenueStat}>
        <dt>درآمد ماهانهٔ آزمایشی</dt>
        <dd><bdi dir="ltr">{dollars.format(demo.monthlyRevenueUSD[5])}</bdi><RevenueMark value={demo.monthlyRevenueUSD[5]} /></dd>
      </div>
      <div><dt><PiUsersThree aria-hidden /> آزمایش‌کنندهٔ نمونه</dt><dd>{fa(demo.testers)} نفر</dd></div>
    </dl>
  );
}

export function ProjectDemo({ project }: { project: Project }) {
  const demo = getDemoProject(project);
  const id = useId();
  if (!demo) return null;
  const { monthlyRevenueUSD } = demo;
  const step = Math.max(100, Math.ceil(Math.max(...monthlyRevenueUSD) / 300) * 100);
  const max = step * 3;
  const ticks = [max, step * 2, step, 0];
  const points = monthlyRevenueUSD.map((value, index) => [56 + index * 67, 112 - value / max * 96]);
  const line = points.map((point) => point.join(",")).join(" ");
  const summary = monthlyRevenueUSD.map((value, index) => `ماه ${fa(index + 1)}، ${dollars.format(value)}`).join("؛ ");

  return (
    <section className={styles.report} aria-labelledby={id}>
      <header><h2 id={id}>مسیر رشد پروژه</h2><span>دادهٔ ساختگی برای آزمایش</span></header>
      <div className={styles.aspiration}>
        <PiFlagCheckered size={23} aria-hidden />
        <div><h3>هدف بعدی</h3><p>{demo.aspiration}</p></div>
      </div>
      <DemoCardStats project={project} />
      <figure className={styles.chart}>
        <figcaption>برآورد درآمد در شش ماه <small>دلار آمریکا</small></figcaption>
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
          {monthlyRevenueUSD.map((value, index) => <span key={index}>ماه {fa(index + 1)} <strong dir="ltr">{dollars.format(value)}</strong></span>)}
        </div>
      </figure>
    </section>
  );
}
