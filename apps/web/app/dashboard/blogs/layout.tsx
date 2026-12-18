import { notFound } from "next/navigation";
import { blogWritingEnabled } from "../../../lib/blog-writing";
import { getTranslator } from "../../../lib/locale-server";

export async function generateMetadata() {
  const t = await getTranslator();
  return { title: t("My blogs"), robots: { index: false, follow: false } };
}

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  if (!blogWritingEnabled()) notFound();
  return children;
}
