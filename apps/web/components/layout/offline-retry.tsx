"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useTranslator } from "../ui/locale-provider";

export function OfflineRetry() {
  const t = useTranslator();
  return (
    <button type="button" className="button primary" onClick={() => window.location.reload()}>
      <ArrowClockwiseIcon size={18} weight="bold" aria-hidden />{t("Try again")}
    </button>
  );
}
