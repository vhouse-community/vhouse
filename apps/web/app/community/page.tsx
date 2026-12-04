import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Community } from "../../components/feature/community";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Community") };
}

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; project?: string | string[] }> }) {
  const { tab, project } = await searchParams;
  const kind = tab === "help" ? "help" : tab === "updates" ? "update" : tab === "discussions" || tab === "discussion" ? "discussion" : "all";
  const projectSlug = typeof project === "string" ? project : undefined;
  return <Community key={`${kind}:${projectSlug ?? ""}`} kind={kind} projectSlug={projectSlug} />;
}
