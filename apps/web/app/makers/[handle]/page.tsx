import type { Metadata } from "next";
import { MakerDetail } from "../../../components/feature/makers";
import { getMakerPage } from "../../../lib/public-pages";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const maker = await getMakerPage((await params).handle);
  return maker ? { title: maker.name, description: maker.bio || `پروفایل ${maker.name} در شیپ‌آی‌آر` } : { title: "سازنده" };
}

export default async function MakerPage({ params }: Props) {
  const { handle } = await params;
  const maker = await getMakerPage(handle);
  return <MakerDetail key={handle} handle={handle} initialMaker={maker} />;
}
