import { ArticlesPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Starting up") };
}
export default function Page() { return <ArticlesPage kind="guide"/>; }
