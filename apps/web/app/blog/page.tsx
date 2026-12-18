import { blogWritingEnabled } from "../../lib/blog-writing";
import { getTranslator } from "../../lib/locale-server";
export async function generateMetadata() { const t = await getTranslator(); return { title: t("Blog") }; }
import { ArticlesPage } from "../../components/hub/hub";
export default function BlogPage() { return <ArticlesPage writing={blogWritingEnabled()} kind="blog" />; }
