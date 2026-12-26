import { sectionMetadata } from "../../lib/seo";
import { ArticlesPage } from "../../components/hub/hub";
import { getLocale } from "../../lib/locale-server";
export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/starting-up");
}
export default function Page() { return <ArticlesPage kind="guide"/>; }
