import { ArrowUpRight } from "lucide-react";
import { SiTelegram } from "react-icons/si";
import { telegramGroupUrl } from "../../lib/community-links";
import { useTranslator } from "../ui/locale-provider";
import styles from "./telegram-invite.module.css";

export function TelegramInvite({ projectName }: { projectName?: string }) {
  const t = useTranslator();
  return (
    <aside className={styles.invite}>
      <SiTelegram size={36} className={styles.icon} aria-hidden />
      <div className={styles.copy}>
        <strong>{projectName
          ? t("Let’s talk about {name}", { name: `\u2068${projectName}\u2069` })
          : t("Meet other builders on Telegram")}</strong>
        <p>{t("Share what you’re building in the V-House group and ask for feedback.")}</p>
      </div>
      <a className={`button ${styles.join}`} href={telegramGroupUrl} target="_blank" rel="noopener noreferrer">
        {t("Join the Telegram group")} <ArrowUpRight size={17} aria-hidden />
      </a>
    </aside>
  );
}
