import { getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { ProfileEditor } from "../../../components/feature/profile-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Edit profile") };
}

export default function ProfilePage() {
  return <ProfileEditor />;
}
