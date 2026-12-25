import { GroupsPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Peer groups") };
}
export default function Page() { return <GroupsPage peer/>; }
