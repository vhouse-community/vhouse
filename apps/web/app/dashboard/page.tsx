import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Dashboard } from "../../components/feature/dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Builder dashboard") };
}

export default function DashboardPage() {
  return <Dashboard />;
}
