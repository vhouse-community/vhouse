"use client";

import { useEffect, useState } from "react";
import { localePath } from "../../lib/locale-path";
import { track } from "../../lib/product-events";
import { useLocale, useTranslator } from "../ui/locale-provider";
import styles from "./project-testing.module.css";

export function ProjectBadge({ slug, canonicalOrigin }: { slug: string; canonicalOrigin?: string }) {
  const t = useTranslator();
  const locale = useLocale();
  const [origin, setOrigin] = useState(canonicalOrigin ?? "");
  const [format, setFormat] = useState<"html" | "markdown">("html");
  const [copied, setCopied] = useState(false);
  const segment = encodeURIComponent(slug);
  const imagePath = `/api/projects/${segment}/badge.svg`;
  const pagePath = localePath(`/projects/${segment}`, locale);
  const label = "Launched on vhouse";
  useEffect(() => {
    setOrigin(canonicalOrigin ?? location.origin);
    if (location.hash === "#embed-badge") document.getElementById("embed-badge")?.scrollIntoView();
  }, [canonicalOrigin]);

  const target = `${origin}${pagePath}?utm_source=vhouse_badge&utm_medium=referral&utm_campaign=project_badge`;
  const image = origin + imagePath;
  const code = format === "markdown" ? `[![${label}](${image})](${target})`
    : `<a href="${target.replaceAll("&", "&amp;")}"><img src="${image}" alt="${label}" width="172" height="42"></a>`;

  return <section className={styles.panel} id="embed-badge" aria-labelledby="embed-badge-title">
    <h3 id="embed-badge-title">{t("Embeddable badge")}</h3>
    <a href={target}>
      {/* Public fixed-size artwork is embedded from the same endpoint on third-party sites. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imagePath} width={172} height={42} alt={t(label)} />
    </a>
    <div className={styles.form}>
      <label>{t("Embed format")}
        <select value={format} onChange={(event) => {
          setFormat(event.target.value === "markdown" ? "markdown" : "html");
          setCopied(false);
        }}>
          <option value="html">HTML</option><option value="markdown">Markdown</option>
        </select>
      </label>
      <label>{t("Embed code")}<textarea dir="ltr" rows={3} readOnly value={origin ? code : ""}
        onFocus={(event) => event.target.select()} /></label>
      <div className={styles.actions}>
        <button className="button" type="button" disabled={!origin} onClick={async (event) => {
          const field = event.currentTarget.closest(`.${styles.form}`)?.querySelector("textarea");
          try {
            await navigator.clipboard.writeText(code);
            track("project_badge_copy", { project_id: slug, method: format });
            setCopied(true);
          } catch { field?.focus(); field?.select(); }
        }}>{t("Copy embed code")}</button>
        <a className="button" href={imagePath} download="launched-on-vhouse.svg">{t("Download SVG")}</a>
      </div>
      {copied && <p role="status">{t("Embed code copied")}</p>}
    </div>
  </section>;
}
