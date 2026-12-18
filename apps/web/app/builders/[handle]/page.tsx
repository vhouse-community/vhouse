import { getLocale, getTranslator } from "../../../lib/locale-server";
import { openGraphLocale } from "../../../lib/locale";
import { localePath } from "../../../lib/locale-path";
import type { Metadata } from "next";
import { MakerDetail } from "../../../components/feature/makers";
import { getMakerPage } from "../../../lib/public-pages";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const locale = await getLocale();
  const maker = await getMakerPage((await params).handle);
  if (!maker) return { title: t("Builder") };
  const description = maker.bio || t("{name} on vhouse", { name: maker.name });
  return { title: maker.name, description, openGraph: { title: maker.name, description, type: "profile", locale: openGraphLocale(locale), url: localePath(`/builders/${maker.handle}`, locale) }, twitter: { card: "summary_large_image", title: maker.name, description } };
}

export default async function MakerPage({ params }: Props) {
  const { handle } = await params;
  const maker = await getMakerPage(handle);
  return <MakerDetail key={handle} handle={handle} initialMaker={maker} />;
}
