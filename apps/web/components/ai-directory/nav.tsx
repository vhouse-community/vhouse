"use client";

import { useEffect, useRef } from "react";
import { Boxes, Building2, ChartColumn, Cpu, Globe2, Newspaper, Puzzle, Trophy, Wrench } from "lucide-react";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import type { DirectoryOverview } from "../../lib/ai-directory";
import styles from "./directory.module.css";

const sections = [
  { id: "tools", href: "/tools", label: "Tools", icon: Wrench, count: "tool" },
  { id: "iran", href: "/tools/iran", label: "Works in Iran", icon: Globe2, count: null },
  { id: "benchmarks", href: "/tools/benchmarks", label: "Benchmarks", icon: ChartColumn, count: null },
  { id: "leaderboard", href: "/tools/leaderboard", label: "Ranking", icon: Trophy, count: null },
  { id: "models", href: "/tools/models", label: "Models", icon: Boxes, count: "model" },
  { id: "companies", href: "/tools/companies", label: "Companies", icon: Building2, count: "company" },
  { id: "skills", href: "/tools/skills", label: "Agent skills", icon: Puzzle, count: "skill" },
  { id: "hardware", href: "/tools/hardware", label: "Hardware", icon: Cpu, count: "hardware" },
  { id: "news", href: "/tools/news", label: "News", icon: Newspaper, count: null },
] as const;

export type DirectorySection = (typeof sections)[number]["id"];

export function DirectoryNav({ active, counts }: { active: DirectorySection; counts?: DirectoryOverview["counts"] }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const list = useRef<HTMLUListElement>(null);

  // On a phone the current section can sit outside the scrolled strip.
  useEffect(() => {
    const strip = list.current;
    const item = strip?.querySelector<HTMLElement>("[aria-current]");
    if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
    const box = item.getBoundingClientRect();
    const frame = strip.getBoundingClientRect();
    strip.scrollLeft += box.left + box.width / 2 - (frame.left + frame.width / 2);
  }, [active]);

  return (
    <nav className={styles.nav} aria-label={t("AI directory sections")}>
      <ul ref={list}>
        {sections.map(({ id, href, label, icon: Icon, count }) => {
          const total = count ? counts?.[count] : undefined;
          return (
            <li key={id}>
              <Link href={href} aria-current={id === active ? "page" : undefined}>
                <Icon size={16} aria-hidden />{t(label)}
                {total ? <small>{formatNumber(total)}</small> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
