import { blogWritingEnabled } from "../../lib/blog-writing";
import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { ProfileHub } from "../../components/feature/profile-hub";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Profile"), robots: { index: false } };
}

export default function ProfilePage() {
  return <ProfileHub writing={blogWritingEnabled()} />;
}
