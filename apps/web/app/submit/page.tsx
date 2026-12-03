import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Submit } from "../../components/feature/forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("List a product") };
}

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ edit?: string | string[] }> }) {
  const { edit } = await searchParams;
  return <Submit edit={typeof edit === "string" ? edit : ""} />;
}
