"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { Category } from "../../lib/types";
import styles from "./level-crest.module.css";

const face = "M-105 -11 -58 -46 55 -46 105 -11 54 25 -58 25Z";
const inset = "M-86 -11 -51 -37 49 -37 85 -11 49 15 -51 15Z";
const glyphs: Record<Category, string> = {
  dev: "m-30 0 13-10m-13 10 13 10m47-10-13-10m13 10-13 10m-11-23-12 26",
  productivity: "M-28-10h56M-28 0h42M-28 10h23m59-20h11m-7 7h7m-4 7h4",
  design: "M0-15 30 0 0 15-30 0ZM0-15V15M-30 0H30",
  ai: "M-32 7h13l7-17 12 23L11-4l7 11h14",
  other: "M-31 0C-24-17 24-17 31 0 24 17-24 17-31 0ZM0-10V10M-12 0h24",
};

function CategoryField({ category }: { category: Category }) {
  switch (category) {
    case "dev":
      return <g className={styles.circuit} strokeDasharray="4 5">
        <path d="M26 213h37l34-36h35M21 167h42l17-17h25M374 118h-36l-33 35h-35M368 171h-42l-17 17h-21" />
        <circle cx="26" cy="213" r="3" /><circle cx="374" cy="118" r="3" />
      </g>;
    case "productivity":
      return <g className={styles.modules}>
        <path d="M34 139h52l-11 16H23zM41 120h52l-11 16H30zM50 101h52l-11 16H39z" />
        <path d="M321 176h52l-11 16h-52zM315 195h52l-11 16h-52zM307 214h52l-11 16h-52z" />
      </g>;
    case "design":
      return <g className={styles.mosaic}>
        <path d="M62 139l13 10-13 10-13-10zM79 110l9 7-9 7-9-7zM93 157l8 6-8 6-8-6z" />
        <path d="M327 190l17 13-17 13-17-13zM343 163l9 7-9 7-9-7zM297 218l9 7-9 7-9-7z" />
      </g>;
    case "ai":
      return <g className={styles.network}>
        <path d="M39 182 81 131l38 40-80 11m242-30 41 36 38-50-79 14" />
        <circle cx="39" cy="182" r="4" /><circle cx="81" cy="131" r="5" /><circle cx="119" cy="171" r="3" />
        <circle cx="281" cy="152" r="4" /><circle cx="322" cy="188" r="5" /><circle cx="360" cy="138" r="3" />
      </g>;
    case "other":
      return <g className={styles.orbits}>
        <ellipse cx="200" cy="173" rx="177" ry="43" transform="rotate(-17 200 173)" strokeDasharray="25 8 2 8" />
        <ellipse cx="200" cy="176" rx="158" ry="29" transform="rotate(17 200 176)" strokeDasharray="10 5" />
      </g>;
  }
}

function ApexEffects({ level }: { level: number }) {
  switch (level) {
    case 1: return <circle cx="0" cy="4" r="27" strokeDasharray="2 5" />;
    case 2: return <path d="M-38 5h16m44 0h16m-72 11 17-4m34 0 17 4" />;
    case 3: return <path d="M-34 5l8-8 8 8-8 8zm52 0 8-8 8 8-8 8zM-11 18l11 8 11-8" />;
    case 4: return <path d="M-49 14q49-30 98 0M-35 21q35-17 70 0M-57 8l6-8 4 8m94 0 4-8 6 8" />;
    default: return <path d="M-55 8Q0-24 55 8M-61 18Q0-4 61 18M-39-3v10m-5-5h10M39-3v10m-5-5h10M0-30v8m-4-4h8" />;
  }
}

export function LevelCrest({ category, level, compact = false }: {
  category: Category;
  level: number;
  compact?: boolean;
}) {
  const id = useId();
  const root = useRef<SVGSVGElement>(null);
  const [visible, setVisible] = useState(false);
  const gradient = (name: string) => `url(#${id}-${name})`;

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting && entry.intersectionRatio >= .25);
    }, { threshold: 0.25 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <svg ref={root} className={styles.crest} data-category={category} data-crest-level={level}
      data-playing={visible || undefined} data-compact={compact || undefined}
      viewBox={compact ? `60 ${122 - (level - 1) * 32} 280 ${198 + (level - 1) * 32}` : "0 -12 400 342"} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#18242f" /><stop offset=".2" stopColor="white" />
          <stop offset=".25" stopColor="var(--tier)" /><stop offset=".51" stopColor="#23313d" />
          <stop offset=".76" stopColor="var(--tier-deep)" /><stop offset=".94" stopColor="var(--tier)" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x2="0" y2="1">
          <stop stopColor="#19202c" /><stop offset=".55" stopColor="var(--tier-deep)" />
          <stop offset="1" stopColor="#080e16" />
        </linearGradient>
        <linearGradient id={`${id}-inner`} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#111923" /><stop offset=".48" stopColor="var(--tier-deep)" />
          <stop offset="1" stopColor="#0e121c" />
        </linearGradient>
        <linearGradient id={`${id}-beam`} x2="0" y2="1">
          <stop stopColor="var(--tier)" stopOpacity="0" /><stop offset="1" stopColor="var(--tier)" stopOpacity=".6" />
        </linearGradient>
        <radialGradient id={`${id}-power`}>
          <stop stopColor="white" stopOpacity=".95" /><stop offset=".27" stopColor="var(--tier)" stopOpacity=".72" />
          <stop offset="1" stopColor="var(--tier-deep)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className={styles.field}>
        <CategoryField category={category} />
      </g>
      <g className={styles.base}>
        <ellipse cx="200" cy="291" rx="123" ry="25" fill="none" stroke="var(--tier)" strokeOpacity=".21" strokeDasharray="5 8" />
        <path d="M101 278a99 19 0 0 0 198 0v10a99 19 0 0 1-198 0z" fill={gradient("side")} stroke="var(--tier)" strokeOpacity=".38" />
        <ellipse cx="200" cy="278" rx="99" ry="20" fill="#101923" stroke={gradient("metal")} strokeWidth="3" />
        <ellipse cx="200" cy="278" rx="79" ry="14" fill={gradient("power")} stroke="var(--tier)" strokeOpacity=".73" />
        <path className={styles.beam} d="M163 179h74l39 99a77 15 0 0 1-152 0Z" fill={gradient("beam")} />
      </g>
      <g className={styles.beacon}>
        <g transform={`translate(200 ${154 - (level - 1) * 32})`}>
          <g className={styles.apexFloat}>
            <g className={styles.apexAura}><ApexEffects level={level} /></g>
            <g className={styles.apex} data-crest-apex>
              <path d="M0-19 22 14 0 9-22 14Z" fill={gradient("metal")} stroke="var(--tier)" />
              <path d="M0-13 14 9 0 5-14 9Z" fill={gradient("inner")} stroke="var(--tier)" strokeWidth="1.3" />
              <path d="M0-9v13" stroke="#fff" strokeOpacity=".72" />
            </g>
          </g>
        </g>
        {Array.from({ length: level }, (_, index) => (
          <g key={index} transform={`translate(200 ${222 - index * 32})`}>
            <g className={styles.plate} data-crest-plate style={{ "--plate-index": index } as CSSProperties}>
              <path d="M-105-11 -58 25 54 25 105-11v12L54 38H-58L-105 1z" fill={gradient("side")}
                stroke="var(--tier)" strokeOpacity=".65" />
              <path d={face} fill={gradient("metal")} stroke="var(--tier)" strokeWidth="1.1" />
              <path d={inset} fill={gradient("inner")} stroke="#edf7ff" strokeOpacity=".5" />
              <path d="M-90 1l32 25h112l35-25" fill="none" stroke="var(--tier)" strokeWidth="1.8" />
              {index === level - 1 && (
                <path className={styles.glyph} d={glyphs[category]} transform="translate(0 -11)" />
              )}
            </g>
          </g>
        ))}
      </g>
      {level >= 4 && <g className={styles.sparks} fill="var(--tier)">
        <path d="m116 72 4 8-4 8-4-8zm174 39 3 7-3 7-3-7zM97 221l3 6-3 6-3-6z" />
        {level === 5 && <path d="m271 49 4 9-4 9-4-9zM310 225l3 7-3 7-3-7zM142 38l3 6-3 6-3-6z" />}
      </g>}
    </svg>
  );
}
