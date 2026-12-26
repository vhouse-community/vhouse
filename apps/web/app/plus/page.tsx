import { sectionMetadata } from "../../lib/seo";
import { PlusPage } from "../../components/hub/hub";
import { getLocale } from "../../lib/locale-server";
export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/plus");
}
export default function Page() { return <PlusPage />; }
