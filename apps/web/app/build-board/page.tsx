import { sectionMetadata } from "../../lib/seo";
import { FeedPage } from "../../components/hub/hub";
import { getLocale } from "../../lib/locale-server";
export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/build-board");
}
export default function Page() { return <FeedPage mode="board"/>; }
