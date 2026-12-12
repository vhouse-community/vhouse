"use client";

import { AppStoreLogoIcon, GithubLogoIcon, GlobeIcon, GooglePlayLogoIcon, InstagramLogoIcon, LinkedinLogoIcon, PlusIcon, StorefrontIcon, TelegramLogoIcon, TrashIcon, XLogoIcon, YoutubeLogoIcon, type Icon } from "@phosphor-icons/react";
import { useState } from "react";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { linkPlatform, type LinkPlatform, type ProjectLink } from "../../lib/project-links";
import styles from "./project-links.module.css";

const icons: Record<LinkPlatform, Icon> = {
  "google-play": GooglePlayLogoIcon, "app-store": AppStoreLogoIcon, bazaar: StorefrontIcon, myket: StorefrontIcon,
  github: GithubLogoIcon, telegram: TelegramLogoIcon, instagram: InstagramLogoIcon, youtube: YoutubeLogoIcon,
  linkedin: LinkedinLogoIcon, x: XLogoIcon, web: GlobeIcon,
};
export const maxProjectLinks = 8;

export function ProjectLinkButton({ link }: { link: ProjectLink }) {
  const t = useTranslator();
  const { platform, name } = linkPlatform(link.url);
  const LinkIcon = icons[platform];
  return (
    <a className="button" href={link.url} target="_blank" rel="noopener noreferrer">
      <LinkIcon size={17} weight="bold" aria-hidden /><bdi>{link.label || t(name)}</bdi>
    </a>
  );
}

type Draft = ProjectLink & { key: number };

export function ProjectLinksEditor({ initial, onChange, disabled }: { initial: ProjectLink[]; onChange: (links: ProjectLink[]) => void; disabled?: boolean }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const [drafts, setDrafts] = useState<Draft[]>(() => initial.map((link, key) => ({ ...link, key })));
  const [nextKey, setNextKey] = useState(initial.length);
  const update = (next: Draft[]) => {
    setDrafts(next);
    onChange(next.filter(({ url }) => url.trim()).map(({ url, label }) => ({ url: url.trim(), label: label.trim() })));
  };
  return (
    <div className={styles.editor} role="group" aria-label={t("More links")}>
      <span className={styles.title}>{t("More links")} <small>{t("Optional")}</small></span>
      <small className={styles.hint}>{t("Google Play, App Store, Bazaar, Myket, Telegram, docs or anything else people should find.")}</small>
      {drafts.map((draft, index) => {
        const { platform, name } = linkPlatform(draft.url);
        const LinkIcon = icons[platform];
        const set = (patch: Partial<ProjectLink>) => update(drafts.map((item) => item.key === draft.key ? { ...item, ...patch } : item));
        return (
          <div key={draft.key} className={styles.row}>
            <span className={styles.icon} title={draft.url ? t(name) : undefined}><LinkIcon size={18} weight="bold" aria-hidden /></span>
            <input type="url" dir="ltr" required placeholder="https://play.google.com/store/apps/details?id=…" value={draft.url} disabled={disabled}
              aria-label={t("Link {index}", { index: formatNumber(index + 1) })} onChange={(event) => set({ url: event.target.value })} />
            <input dir="auto" maxLength={60} placeholder={draft.url ? t(name) : t("Label (optional)")} value={draft.label} disabled={disabled}
              aria-label={t("Label for link {index}", { index: formatNumber(index + 1) })} onChange={(event) => set({ label: event.target.value })} />
            <button type="button" className={styles.remove} disabled={disabled} aria-label={t("Remove link {index}", { index: formatNumber(index + 1) })}
              onClick={() => update(drafts.filter(({ key }) => key !== draft.key))}><TrashIcon size={17} weight="bold" aria-hidden /></button>
          </div>
        );
      })}
      {drafts.length < maxProjectLinks && (
        <button type="button" className={`button ${styles.add}`} disabled={disabled}
          onClick={() => { setDrafts([...drafts, { url: "", label: "", key: nextKey }]); setNextKey(nextKey + 1); }}>
          <PlusIcon size={16} weight="bold" aria-hidden />{t("Add a link")}
        </button>
      )}
    </div>
  );
}
