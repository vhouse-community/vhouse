import { NotificationsPage } from "../../components/hub/hub";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("Notifications") };
}
export default function Page() { return <NotificationsPage />; }
