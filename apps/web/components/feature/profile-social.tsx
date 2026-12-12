"use client";

import { ArrowUpRight, MessageSquare, UserPlus } from "lucide-react";
import { FaGithub, FaLinkedin, FaTelegram, FaXTwitter } from "react-icons/fa6";
import Link from "next/link";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { isApiStatus, LoadError, MakerAvatar, Status, useResource } from "./shared";
import styles from "./makers.module.css";
import links from "./profile-links.module.css";

export const platforms = [
  { key: "github", name: "GitHub", example: "https://github.com/username", Icon: FaGithub },
  { key: "linkedin", name: "LinkedIn", example: "https://www.linkedin.com/in/username", Icon: FaLinkedin },
  { key: "x", name: "X", example: "https://x.com/username", Icon: FaXTwitter },
  { key: "telegram", name: "Telegram", example: "https://t.me/username", Icon: FaTelegram },
] as const;

type Network = { followers: Maker[]; following: Maker[]; followed: boolean; self: boolean };

export function ProfileSocial({ handle, viewer, contactUrl, socialLinks, ownActions }: {
  handle: string;
  viewer?: Maker | null;
  contactUrl?: string;
  socialLinks?: Maker["socialLinks"];
  ownActions?: ReactNode;
}) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [updated, setUpdated] = useState<boolean>();
  const [failure, setFailure] = useState("");
  const segment = encodeURIComponent(handle);
  const endpoint = `/hub/makers/${segment}`;
  const { data, error } = useResource<Network>(`${endpoint}/social`, attempt);
  const ownProfile = viewer?.handle === handle || data?.self;
  const followed = updated ?? data?.followed ?? false;
  const profileLogin = `/login?next=${encodeURIComponent(`/builders/${segment}`)}`;
  const message = `/messages?to=${segment}`;

  async function toggleFollow() {
    setPending(true);
    setFailure("");
    try {
      const result = await api<{ followed: boolean }>(`${endpoint}/follow`, {
        method: "PUT", body: JSON.stringify({ active: !followed }),
      });
      setUpdated(result.followed);
    } catch (error) {
      setFailure(isApiStatus(error, 401) ? t("Sign in to continue") : t("Could not update your follow status."));
    } finally {
      setPending(false);
    }
  }

  let followers = data?.followers ?? [];
  if (viewer && updated !== undefined) {
    followers = followers.filter((maker) => maker.handle !== viewer.handle);
    if (updated) followers = [viewer, ...followers];
  }

  return (
    <div className={styles.profileSocial}>
      {socialLinks && platforms.some(({ key }) => socialLinks[key]) && (
        <nav className={links.row} aria-label={t("Public social links")}>
          {platforms.map(({ key, name, Icon }) => socialLinks[key] && (
            <a key={key} href={socialLinks[key]} target="_blank" rel="noopener noreferrer" dir="ltr">
              <Icon size={17} aria-hidden />{name}
            </a>
          ))}
        </nav>
      )}
      {data && <div className={styles.networkStats}>
        <NetworkList label={t("Followers")} makers={followers} />
        <NetworkList label={t("Following")} makers={data.following} />
      </div>}
      <div className={styles.profileActions}>
        {ownProfile ? ownActions : viewer !== undefined && <>
          {viewer ? <button className={followed ? "button" : "button primary"} type="button"
            onClick={toggleFollow} disabled={!data || pending}><UserPlus size={16} aria-hidden />{t(followed ? "Unfollow" : "Follow builder")}</button>
            : <Link className="button primary" href={profileLogin}><UserPlus size={16} aria-hidden />{t("Follow builder")}</Link>}
          <Link className="button" href={viewer ? message : `/login?next=${encodeURIComponent(message)}`}><MessageSquare size={16} aria-hidden />{t("Message")}</Link>
        </>}
        {contactUrl && <a className="button" href={contactUrl} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={16} aria-hidden />{t("Contact")}</a>}
      </div>
      {error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load connections.")}</LoadError> : null}
      {failure && <Status error>{failure}</Status>}
    </div>
  );
}

function NetworkList({ label, makers }: { label: string; makers: Maker[] }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.networkCount}><bdi>{formatNumber(makers.length)}</bdi> {label}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={styles.networkPopover} align="start" sideOffset={6} collisionPadding={12} aria-label={label}>
          <strong>{label}</strong>
          {makers.length ? <ul role="list">{makers.map((maker) => <li key={maker.handle}>
            <Link href={`/builders/${encodeURIComponent(maker.handle)}`}>
              <MakerAvatar maker={maker} className={styles.networkAvatar} />
              <span><bdi>{maker.name}</bdi><small dir="ltr">@{maker.handle}</small></span>
            </Link>
          </li>)}</ul> : <p>{t("No accounts yet.")}</p>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
