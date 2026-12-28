import { telegramGroupUrl } from "../../lib/community-links";
import { ArrowUpRight } from "lucide-react";
import { SiDiscord, SiGithub, SiTelegram, SiX } from "react-icons/si";
import styles from "./social-links.module.css";

const telegram = { name: "Telegram", handle: "@vhousegroup", href: telegramGroupUrl, Icon: SiTelegram } as const;
const channels = [
  { name: "Discord", handle: "discord.gg/Cts3C2aYX", href: "https://discord.gg/Cts3C2aYX", Icon: SiDiscord },
  { name: "X", handle: "@vhousecommunity", href: "https://x.com/vhousecommunity", Icon: SiX },
  telegram,
  { name: "GitHub", handle: "vhouse-community", href: "https://github.com/vhouse-community", Icon: SiGithub },
] as const;

export function SocialLinks({ variant = "cards", label = "Social links", telegramAction }: {
  variant?: "cards" | "compact" | "hero";
  label?: string;
  telegramAction?: string;
}) {
  const links = variant === "hero" ? [telegram, ...channels.filter((channel) => channel !== telegram)] : channels;

  return (
    <nav className={styles.links} data-variant={variant} aria-label={label}>
      {links.map(({ name, handle, href, Icon }) => {
        const title = variant === "hero" && name === telegram.name ? telegramAction ?? name : name;

        return (
          <a
            className={styles.link}
            data-platform={name.toLowerCase()}
            href={href}
            key={name}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${title}: ${handle}`}
          >
            <span className={styles.icon}><Icon size={19} aria-hidden="true" /></span>
            <span className={styles.copy}>
              <strong>{title}</strong>
              <small>{handle}</small>
            </span>
            <ArrowUpRight className={styles.arrow} size={15} aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );
}
