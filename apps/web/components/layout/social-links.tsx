import { ArrowUpRight } from "lucide-react";
import { SiDiscord, SiGithub, SiTelegram, SiX } from "react-icons/si";
import styles from "./social-links.module.css";

const channels = [
  { name: "Discord", handle: "discord.gg/Cts3C2aYX", href: "https://discord.gg/Cts3C2aYX", Icon: SiDiscord },
  { name: "X", handle: "@vhousecommunity", href: "https://x.com/vhousecommunity", Icon: SiX },
  { name: "Telegram", handle: "@vhousegroup", href: "https://t.me/vhousegroup", Icon: SiTelegram },
  { name: "GitHub", handle: "vhouse-community", href: "https://github.com/vhouse-community", Icon: SiGithub },
] as const;

export function SocialLinks({ variant = "cards", label = "Social links" }: {
  variant?: "cards" | "compact";
  label?: string;
}) {
  return (
    <nav className={styles.links} data-variant={variant} aria-label={label}>
      {channels.map(({ name, handle, href, Icon }) => (
        <a
          className={styles.link}
          data-platform={name.toLowerCase()}
          href={href}
          key={name}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name}: ${handle}`}
        >
          <span className={styles.icon}><Icon size={19} aria-hidden="true" /></span>
          <span className={styles.copy}>
            <strong>{name}</strong>
            <small>{handle}</small>
          </span>
          <ArrowUpRight className={styles.arrow} size={15} aria-hidden="true" />
        </a>
      ))}
    </nav>
  );
}
