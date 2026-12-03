import type { Metadata } from "next";
import { Community } from "../../components/feature/community";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; project?: string | string[] }> }) {
  const { tab, project } = await searchParams;
  const kind = tab === "updates" ? "update" : "discussion";
  const projectSlug = typeof project === "string" ? project : undefined;
  return <Community key={`${kind}:${projectSlug ?? ""}`} kind={kind} projectSlug={projectSlug} />;
}
