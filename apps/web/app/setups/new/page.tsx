import { getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { SetupComposer } from "../../../components/feature/setups";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Share a setup") };
}

export default function NewSetupPage() {
  return <SetupComposer />;
}
