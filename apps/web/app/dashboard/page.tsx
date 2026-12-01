import type { Metadata } from "next";
import { Dashboard } from "../../components/feature/dashboard";

export const metadata: Metadata = { title: "پنل سازنده" };

export default function DashboardPage() {
  return <Dashboard />;
}
