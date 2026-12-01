import type { Metadata } from "next";
import { Community } from "../../components/feature/community";

export const metadata: Metadata = { title: "درخواست کمک" };

export default function HelpPage() {
  return <Community kind="help" />;
}
