import type { Metadata } from "next";
import { Community } from "../../components/feature/community";

export const metadata: Metadata = { title: "Help requests" };

export default function HelpPage() {
  return <Community kind="help" />;
}
