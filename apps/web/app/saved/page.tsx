import { SavedProjects } from "../../components/feature/project-actions";
import { FeedPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Saved posts") };
}
export default function Page() { return <><SavedProjects /><FeedPage mode="saved"/></>; }
