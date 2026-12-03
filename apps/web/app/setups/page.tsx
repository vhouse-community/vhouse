import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { SetupsBoard } from "../../components/feature/setups";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return {
  title: t("Setups"),
  description: t("Share and discover the skill stacks, prompts, and workflows builders use to start new projects."),
};
}

export default function SetupsPage() {
  return <SetupsBoard />;
}
