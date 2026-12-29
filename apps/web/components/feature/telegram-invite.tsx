import { ArrowUpRight } from "lucide-react";
import { SiTelegram } from "react-icons/si";
import { telegramGroupUrl } from "../../lib/community-links";
import { useTranslator } from "../ui/locale-provider";
import styles from "./telegram-invite.module.css";

export function TelegramInvite({ projectName, onDismiss, onJoin, onCopy, copied }: { onCopy?: () => void; copied?: boolean; projectName?: string; onDismiss?: () => void; onJoin?: () => void }) {
  const t = useTranslator();
  return (
    <aside className={styles.invite}>
      <SiTelegram size={36} className={styles.icon} aria-hidden />
      <div className={styles.copy}>
        <strong>{projectName
          ? t("Let’s talk about {name}", { name: `\u2068${projectName}\u2069` })
          : t("Meet other builders on Telegram")}</strong>
        <p>{onDismiss ? t("Copy your request and share it in the group. Telegram is optional and adds no votes.") : t("Share what you’re building in the V-House group and ask for feedback.")}</p>
      </div>
      {onCopy && <button className="button" type="button" onClick={onCopy}>{t(copied ? "Message copied" : "Copy test invitation")}</button>}
      <a className={`button ${styles.join}`} onClick={onJoin} href={telegramGroupUrl} target="_blank" rel="noopener noreferrer">
        {t("Join the Telegram group")} <ArrowUpRight size={17} aria-hidden />
      </a>
      {onDismiss && <button className="button" type="button" onClick={onDismiss}>{t("Not now")}</button>}
    </aside>
  );
}
