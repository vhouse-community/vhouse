import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Makers } from "../../components/feature/makers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Builders") };
}

export default function MakersPage() {
  return <Makers />;
}
