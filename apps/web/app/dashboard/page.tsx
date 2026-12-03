import type { Metadata } from "next";
import { Dashboard } from "../../components/feature/dashboard";

export const metadata: Metadata = { title: "Maker dashboard" };

export default function DashboardPage() {
  return <Dashboard />;
}
