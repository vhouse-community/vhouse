import type { Metadata } from "next";
import { ProfileHub } from "../../components/feature/profile-hub";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };

export default function ProfilePage() {
  return <ProfileHub />;
}
