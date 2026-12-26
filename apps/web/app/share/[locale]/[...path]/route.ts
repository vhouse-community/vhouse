import { notFound } from "next/navigation";
import { translator } from "../../../../lib/locale";
import { clamp, ogCard } from "../../../../lib/og";
import { sectionCopy } from "../../../../lib/seo";
import { publicList, type PublicArticle } from "../../../../lib/site";

export async function GET(_: Request, { params }: { params: Promise<{ locale: string; path: string[] }> }) {
  const { locale, path } = await params;
  if (locale !== "fa" && locale !== "en" && locale !== "ru") notFound();
  const route = path.join("/") === "home" ? "/" : "/" + path.join("/");
  const section = sectionCopy(locale, route);
  const article = path.length === 2 && path[0] === "blog"
    ? (await publicList<PublicArticle>("/hub/articles?kind=blog")).find(item => item.slug === path[1])
    : undefined;
  if (!article && !section) notFound();
  const response = await ogCard({
    locale, eyebrow: article ? translator(locale)("Blog") : "vhouse.org",
    title: clamp(article?.title ?? section![0], 95),
    subtitle: clamp(article ? article.summary ?? "" : section![1], 155),
    footer: article ? "vhouse.org/blog" : "vhouse.org" + route,
  });
  response.headers.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
  return response;
}
