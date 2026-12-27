import { IranDirectoryBoard } from "../../../components/feature/iran-directory";
import { getLocale } from "../../../lib/locale-server";
import { getIranDirectory } from "../../../lib/public-pages";
import { sectionMetadata } from "../../../lib/seo";

export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/tools/iran");
}

export default async function IranDirectoryPage() {
  return <IranDirectoryBoard directory={await getIranDirectory()} />;
}
