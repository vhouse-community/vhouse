import { PlusPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Plus") };
}
export default function Page() { return <PlusPage />; }
