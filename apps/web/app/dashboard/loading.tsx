import { getTranslator } from "../../lib/locale-server";

export default async function Loading() {
  const t = await getTranslator();
  return (
    <div className="app-loading" role="status" aria-label={t("Loading…")}>
      <img className="app-loading-mark" src="/brand/vhouse-mark-transparent.png" width="112" height="112" alt="" aria-hidden="true" />
    </div>
  );
}
