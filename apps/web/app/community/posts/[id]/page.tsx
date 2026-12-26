import { getLocale, getTranslator } from "../../../../lib/locale-server";
import { openGraphLocale } from "../../../../lib/locale";
import { localePath } from "../../../../lib/locale-path";
import type { Metadata } from "next";
import { Thread } from "../../../../components/feature/thread";
import { getPostPage } from "../../../../lib/public-pages";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const locale = await getLocale();
  const post = await getPostPage((await params).id);
  if (!post) return { title: t("Post") };
  const description = post.body.slice(0, 160);
  return { title: post.title, description, openGraph: { title: post.title, description, type: "article", locale: openGraphLocale(locale), url: localePath(`/community/posts/${post.id}`, locale) }, twitter: { card: "summary_large_image", title: post.title, description } };
}

export default async function ThreadPage({ params }: Props) {
  const { id } = await params;
  return <Thread key={id} id={id} initialPost={await getPostPage(id)} />;
}
