import { Explore } from "../../components/feature/explore";
import { openGraphLocale } from "../../lib/locale";
import { localePath } from "../../lib/locale-path";
import { getLocale, getTranslator } from "../../lib/locale-server";

export async function generateMetadata() {
  const t = await getTranslator();
  const locale = await getLocale();
  const title = t("Explore");
  return { title, openGraph: { title: `${title} | vhouse`, url: localePath("/explore", locale), locale: openGraphLocale(locale) }, twitter: { title: `${title} | vhouse` } };
}

export default function ExplorePage() {
  return <Explore />;
}
