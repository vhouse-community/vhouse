import { getTranslator } from "../../../../lib/locale-server";
import type { Metadata } from "next";
import { Thread } from "../../../../components/feature/thread";
import { getPostPage } from "../../../../lib/public-pages";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const post = await getPostPage((await params).id);
  return post ? { title: post.title, description: post.body.slice(0, 160) } : { title: t("Post") };
}

export default async function ThreadPage({ params }: Props) {
  const { id } = await params;
  return <Thread key={id} id={id} initialPost={await getPostPage(id)} />;
}
