import type { Metadata } from "next";
import { getTranslator } from "../../lib/locale-server";
import { OfflineRetry } from "../../components/layout/offline-retry";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("You're offline"), robots: { index: false, follow: false } };
}

export default async function OfflinePage() {
  const t = await getTranslator();
  return (
    <section className="offline-page" aria-labelledby="offline-title">
      <h1 id="offline-title">{t("You're offline")}</h1>
      <p>{t("vhouse needs a connection to load projects and posts. Check your connection and try again.")}</p>
      <OfflineRetry />
    </section>
  );
}
