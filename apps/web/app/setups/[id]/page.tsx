import { getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { SetupDetail } from "../../../components/feature/setups";
import { getSetupPage } from "../../../lib/public-pages";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const setup = await getSetupPage((await params).id);
  return setup ? { title: setup.title, description: setup.summary } : { title: t("Setup") };
}

export default async function SetupEntryPage({ params }: Props) {
  const { id } = await params;
  return <SetupDetail id={id} key={id} initialSetup={await getSetupPage(id)} />;
}
