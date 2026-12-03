import type { Metadata } from "next";
import { ProfileEditor } from "../../../components/feature/profile-editor";

export const metadata: Metadata = { title: "Edit profile" };

export default function ProfilePage() {
  return <ProfileEditor />;
}
