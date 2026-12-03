"use client";

import { ArrowRight, BookOpen, CircleHelp, LayoutDashboard, Pencil, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Maker } from "../../lib/types";
import { LoadError, MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./profile-hub.module.css";

export function ProfileHub() {
  const [attempt, setAttempt] = useState(0);
  const { data: maker, error } = useResource<Maker | null>("/auth/me", attempt);

  return (
    <Page title="Profile">
      <div className={styles.hub}>
        {error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>Could not load your account.</LoadError> :
          maker === undefined ? <Status>Checking your account…</Status> :
          maker ? (
            <>
              <Link className={`${styles.identity} glass-surface`} href={`/makers/${encodeURIComponent(maker.handle)}`}>
                <MakerAvatar maker={maker} className={styles.avatar} />
                <span><strong dir="auto">{maker.name}</strong><bdi dir="ltr">@{maker.handle}</bdi></span>
                <ArrowRight aria-hidden size={20} />
              </Link>
              <Link href="/submit" className={`button primary ${styles.publish}`}><Plus aria-hidden size={20} />List a product</Link>
              <nav className={styles.group} aria-label="Maker account">
                <ProfileLink href="/dashboard/profile" icon={Pencil}>Edit profile</ProfileLink>
                <ProfileLink href="/dashboard" icon={LayoutDashboard}>Maker dashboard</ProfileLink>
              </nav>
            </>
          ) : (
            <div className={`${styles.guest} glass-surface`}>
              <UserRound aria-hidden size={26} />
              <p>Sign in to manage your profile and publish products.</p>
              <div className={styles.guestActions}>
                <Link href="/login?next=%2Fprofile" className="button primary">Sign in</Link>
                <Link href="/register?next=%2Fprofile" className="button">Sign up</Link>
              </div>
            </div>
          )}
        <nav className={styles.group} aria-label="More sections">
          <ProfileLink href="/help" icon={CircleHelp}>Help requests</ProfileLink>
          <ProfileLink href="/resources" icon={BookOpen}>Resources</ProfileLink>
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
