"use client";

import { useState } from "react";
import { ArrowUp, ArrowUpRight, Check, FlaskConical, Plus, Shuffle } from "lucide-react";
import { track } from "../../lib/product-events";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { ProjectIcon } from "./project-icon";
import s from "./cup-journey.module.css";

const steps = [
  { icon: Plus, title: "Add your project", body: "New or old, built with AI" },
  { icon: FlaskConical, title: "Test two projects", body: "At least 40 characters each" },
  { icon: ArrowUp, title: "Collect votes", body: "One vote per account" },
] as const;

/** Explains the cup to visitors and doubles as the progress tracker once their project is in. */
export function CupSteps({ mine }: { mine?: { feedbackCount: number; eligible: boolean } }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const current = !mine ? -1 : mine.eligible ? 2 : 1;
  return <ol className={s.steps} aria-label={t("How the cup works")}>{steps.map(({ icon: Icon, title, body }, i) =>
    <li key={title} data-state={i < current ? "done" : i === current ? "current" : undefined} aria-current={i === current ? "step" : undefined}>
      <span className={s.badge} aria-hidden="true">{i < current ? <Check size={20}/> : <Icon size={20}/>}</span>
      <div>
        <h2>{t(title)}</h2>
        <p>{t(body)}</p>
        {i === 1 && mine && !mine.eligible && <div className={s.meter}>
          <progress value={mine.feedbackCount} max={2} aria-label={t("Projects reviewed")}/>
          <bdi>{formatNumber(mine.feedbackCount)} / {formatNumber(2)}</bdi>
        </div>}
      </div>
    </li>)}</ol>;
}

type Waiting = {
  slug: string; name: string; tagline: string; testPrompt: string | null; testerCount: number;
  imageUrl: string | null; maker: { handle: string };
};

/** Gives everyone one concrete thing to do, including visitors without a project. Least-tested projects come first. */
export function CupSpotlight({ waiting, path }: {
  waiting: Waiting[]; path: (slug: string) => string;
}) {
  const t = useTranslator();
  // Follow a project by slug, so a live refresh never swaps the card someone is reading.
  const [shown, setShown] = useState(waiting[0]?.slug);
  const index = Math.max(0, waiting.findIndex(entry => entry.slug === shown));
  const entry = waiting[index];
  if (!entry) return null;
  const { slug, name, imageUrl } = entry;
  return <section className={s.spotlight} aria-labelledby="cup-spotlight">
    <header>
      <h2 id="cup-spotlight">{t("Looking for a tester")}</h2>
      {waiting.length > 1 && <button type="button" onClick={() => setShown(waiting[(index + 1) % waiting.length].slug)} aria-label={t("Show another")} title={t("Show another")}>
        <Shuffle size={16} aria-hidden/><span>{t("Show another")}</span>
      </button>}
    </header>
    <div className={s.ticket} aria-live="polite">
      <div className={s.who}>
        <ProjectIcon size="sm" project={{ name, slug, images: imageUrl ? [{ id: slug, url: imageUrl, kind: "icon" }] : [] }}/>
        <div><strong><bdi>{name}</bdi></strong><small><bdi>@{entry.maker.handle}</bdi></small></div>
      </div>
      <p className={s.ask} dir="auto">{entry.testPrompt || entry.tagline}</p>
      <Link className={s.go} href={path(slug)} onClick={() => track("vibe_project_open", { project_id: slug, method: "next" })}>
        {t("Test {name}", { name })} <ArrowUpRight size={18} aria-hidden/>
      </Link>
    </div>
  </section>;
}
