import { sectionMetadata } from "../../lib/seo";
import { getLocale } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Makers } from "../../components/feature/makers";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/builders");
}

export default function MakersPage() {
  return <Makers />;
}
