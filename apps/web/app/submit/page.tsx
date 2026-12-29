import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { cupEnabled } from "../../lib/cup-server";
import { Submit, type SharedProject } from "../../components/feature/forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("List a product"), robots: { index: false } };
}

type Params = Record<"cup" | "edit" | "title" | "text" | "url", string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value.trim() : "");

// The installed app's share target sends title, text and url here (see app/manifest.ts).
function sharedProject(params: Params): SharedProject | undefined {
  const text = one(params.text);
  const link = (one(params.url) || text).match(/https?:\/\/[^\s]+/)?.[0];
  const website = link && URL.canParse(link) ? link : undefined;
  const tagline = text.replace(link ?? "", "").trim();
  const shared = { name: one(params.title).slice(0, 80) || undefined, tagline: tagline.slice(0, 160) || undefined, website };
  return Object.values(shared).some(Boolean) ? shared : undefined;
}

export default async function SubmitPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  return <Submit cup={params.cup === "vibe" && await cupEnabled()} edit={one(params.edit)} shared={sharedProject(params)} />;
}
