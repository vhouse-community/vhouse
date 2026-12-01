import type { Metadata } from "next";
import { Makers } from "../../components/feature/makers";

export const metadata: Metadata = { title: "سازنده‌ها" };

export default function MakersPage() {
  return <Makers />;
}
