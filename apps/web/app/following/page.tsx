import { FeedPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Following") };
}
export default function Page() { return <FeedPage mode="following"/>; }
