import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cupEnabledNow } from "../../lib/cup-server";
import { siteUrl } from "../../lib/site";
import { VibeCup } from "../../components/feature/vibe-cup";

import { getTranslator } from "../../lib/locale-server";

export async function generateMetadata(): Promise<Metadata> {
  if (!await cupEnabledNow()) notFound();
  const t = await getTranslator();
  const title = t("Vibe Coding Cup");
  const description = t("Find testers for your AI-built project. Review two others to qualify for the prize.") + " " + t("The eligible project with the most votes wins $20");
  const url = siteUrl("/vibe");
  const images = [{ url: siteUrl("/vibe-cup.png"), width: 1200, height: 630, alt: title }];

  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "vhouse", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

type Params = { project?: string; enter?: string; entered?: string; pick?: string };
export default async function CupPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!await cupEnabledNow()) notFound();
  const { project, enter, entered, pick } = await searchParams;
  return <VibeCup project={typeof project === "string" ? project : ""} enter={enter === "1"} entered={entered === "1"} pick={typeof pick === "string" ? pick : ""} />;
}
