"use client";

import { useTranslator } from "../ui/locale-provider";
import { ArrowRight, BookOpen, CircleHelp, LayoutDashboard, Pencil, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Maker } from "../../lib/types";
import { LoadError, MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./profile-hub.module.css";

export function ProfileHub() {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const { data: maker, error } = useResource<Maker | null>("/auth/me", attempt);

  return (
    <Page title={t("Profile")}>
      <div className={styles.hub}>
        {error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load your account.")}</LoadError> :
          maker === undefined ? <Status>{t("Checking your account…")}</Status> :
          maker ? (
            <>
              <Link className={`${styles.identity} glass-surface`} href={`/makers/${encodeURIComponent(maker.handle)}`}>
                <MakerAvatar maker={maker} className={styles.avatar} />
                <span><strong dir="auto">{maker.name}</strong><bdi dir="ltr">@{maker.handle}</bdi></span>
                <ArrowRight aria-hidden size={20} />
              </Link>
              <Link href="/submit" className={`button primary ${styles.publish}`}><Plus aria-hidden size={20} />{t("List a product")}</Link>
              <nav className={styles.group} aria-label={t("Builder account")}>
                <ProfileLink href="/dashboard/profile" icon={Pencil}>{t("Edit profile")}</ProfileLink>
                <ProfileLink href="/dashboard" icon={LayoutDashboard}>{t("Builder dashboard")}</ProfileLink>
              </nav>
            </>
          ) : (
            <div className={`${styles.guest} glass-surface`}>
              <UserRound aria-hidden size={26} />
              <p>{t("Sign in to manage your profile and publish products.")}</p>
              <div className={styles.guestActions}>
                <Link href="/login?next=%2Fprofile" className="button primary">{t("Sign in")}</Link>
                <Link href="/register?next=%2Fprofile" className="button">{t("Sign up")}</Link>
              </div>
            </div>
          )}
        <nav className={styles.group} aria-label={t("More sections")}>
          <ProfileLink href="/community?tab=help" icon={CircleHelp}>{t("Help requests")}</ProfileLink>
          <ProfileLink href="/resources" icon={BookOpen}>{t("Resources")}</ProfileLink>
        </nav>
      </div>
    </Page>
  );
}

function ProfileLink({ href, icon: Icon, children }: { href: string; icon: typeof Pencil; children: string }) {
  return (
    <Link href={href}>
      <Icon aria-hidden size={19} />
      <span>{children}</span>
      <ArrowRight aria-hidden size={17} />
    </Link>
  );
}
