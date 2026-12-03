import type { Metadata } from "next";
import { ProfileHub } from "../../components/feature/profile-hub";

export const metadata: Metadata = { title: "پروفایل", robots: { index: false } };

export default function ProfilePage() {
  return <ProfileHub />;
}
