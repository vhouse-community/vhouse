import { blogWritingEnabled } from "../../lib/blog-writing";
import { getLocale } from "../../lib/locale-server";
import { sectionMetadata } from "../../lib/seo";
import { publicList } from "../../lib/site";
import { ArticlesPage, type Article } from "../../components/hub/hub";

export async function generateMetadata() {
  return sectionMetadata(await getLocale(), "/blog");
}

export default async function BlogPage() {
  const initial = await publicList<Article>("/hub/articles?kind=blog");
  return <ArticlesPage initial={initial.length ? initial : undefined} writing={blogWritingEnabled()} kind="blog" />;
}
