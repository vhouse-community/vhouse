import { sectionMetadata } from "../../lib/seo";
import { getLocale } from "../../lib/locale-server";
import type { Metadata } from "next";
import { SetupsBoard } from "../../components/feature/setups";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/setups");
}

export default function SetupsPage() {
  return <SetupsBoard />;
}
