import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Community } from "../../components/feature/community";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Help requests") };
}

export default function HelpPage() {
  return <Community kind="help" />;
}
