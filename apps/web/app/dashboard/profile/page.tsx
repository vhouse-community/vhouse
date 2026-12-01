import type { Metadata } from "next";
import { ProfileEditor } from "../../../components/feature/profile-editor";

export const metadata: Metadata = { title: "ویرایش پروفایل" };

export default function ProfilePage() {
  return <ProfileEditor />;
}
