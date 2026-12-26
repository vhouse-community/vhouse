import { sectionMetadata } from "../../lib/seo";
import { GroupsPage } from "../../components/hub/hub";
import { getLocale } from "../../lib/locale-server";
export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/peer-groups");
}
export default function Page() { return <GroupsPage peer/>; }
