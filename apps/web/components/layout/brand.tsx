"use client";

import { useTranslator } from "../ui/locale-provider";
import Link from "next/link";

export function Brand() {
  const t = useTranslator();
  return (
    <Link href="/" className="brand" aria-label={t("vhouse home")} dir="ltr">
      <svg viewBox="0 0 29 29" width="27" height="27" fill="none" aria-hidden="true">
        <path d="M14.5 2v25M2 14.5h25M5.7 5.7l17.6 17.6m0-17.6L5.7 23.3" stroke="currentColor" strokeWidth="1.7"/>
        <circle cx="14.5" cy="14.5" r="6.3" fill="var(--canvas)" stroke="currentColor" strokeWidth="1.7"/>
        <circle cx="14.5" cy="14.5" r="2.3" fill="currentColor"/>
      </svg>
      <span>vhouse<span>.</span></span>
    </Link>
  );
}
