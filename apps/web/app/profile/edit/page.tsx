import type { Metadata } from "next";
import { ProfileEditor } from "../../../components/feature/profile-editor";
import { getTranslator } from "../../../lib/locale-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Edit profile"), robots: { index: false, follow: false } };
}

export default function EditProfilePage() {
  return <ProfileEditor />;
}
