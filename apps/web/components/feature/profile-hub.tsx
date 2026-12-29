"use client";
import { clearLocalNoticeVisuals } from "../../lib/device-notifications";
import { clearProjectDraft } from "./project-draft";

import { useTranslator } from "../ui/locale-provider";
import { ArrowUpRight, Bookmark, ChevronRight, CircleHelp, LayoutDashboard, MessageSquare, Pencil, Plus, Rocket, UserRound } from "lucide-react";
import Link from "../ui/locale-link";
import { useRouter } from "../../lib/locale-navigation";
import { useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { Dashboard } from "./dashboard";
import { LoadError, MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./profile-hub.module.css";

export function ProfileHub({ writing }: { writing: boolean }) {
  const t = useTranslator();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const { data: maker, error } = useResource<Maker | null>("/auth/me", attempt);

  async function logout() {
    setSigningOut(true);
    setLogoutFailed(false);
    try {
      await api("/auth/logout", { method: "POST" });
      void clearLocalNoticeVisuals();
      void clearProjectDraft();
      window.dispatchEvent(new CustomEvent("vhouse:session"));
      router.replace("/");
    } catch {
      setLogoutFailed(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Page wide title={t("Profile")}>
      <div className={styles.hub} data-signed-in={Boolean(maker) || undefined}>
        {error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load your account.")}</LoadError> :
          maker === undefined ? <Status>{t("Checking your account…")}</Status> :
          maker ? (
            <section className={styles.accountCard} aria-labelledby="account-name">
              <div className={styles.identity}>
                <MakerAvatar maker={maker} className={styles.avatar} />
                <div><h2 id="account-name" dir="auto">{maker.name}</h2><bdi dir="ltr">@{maker.handle}</bdi></div>
              </div>
              {maker.bio && <p className={styles.bio} dir="auto">{maker.bio}</p>}
              <div className={styles.accountActions}>
                <Link href="/submit" className="button primary"><Plus aria-hidden size={18} />{t("List a product")}</Link>
                <Link className="button" href="/profile/edit"><Pencil aria-hidden size={16} />{t("Edit profile")}</Link>
                <Link className={styles.publicLink} href={`/builders/${encodeURIComponent(maker.handle)}`}>{t("View public profile")}<ArrowUpRight aria-hidden size={16} /></Link>
              </div>
            </section>
          ) : (
            <div className={styles.guest}>
              <UserRound aria-hidden size={26} />
              <p>{t("Sign in to manage your profile and publish products.")}</p>
              <div className={styles.guestActions}>
                <Link href="/login?next=%2Fprofile" className="button primary">{t("Sign in")}</Link>
              </div>
            </div>
          )}
        <div className={styles.shortcuts}>
          {maker && <nav className={styles.group} aria-label={t("Builder account")}>
            <ProfileLink href="#weekly-recap" icon={LayoutDashboard}>{t("Weekly recap")}</ProfileLink>
            <ProfileLink href="/following#project-watchlist" icon={Bookmark}>{t("Project watchlist")}</ProfileLink>
            <ProfileLink href="#dashboard" icon={LayoutDashboard}>{t("Builder dashboard")}</ProfileLink>
            {writing && <ProfileLink href="/dashboard/blogs" icon={Bookmark}>{t("My blogs")}</ProfileLink>}
            {writing && <ProfileLink href="/dashboard/blogs/new" icon={Pencil}>{t("Write a blog")}</ProfileLink>}
            <ProfileLink href="/deployments" icon={Rocket}>{t("Deployments")}</ProfileLink>
            <ProfileLink href="/messages" icon={MessageSquare}>{t("Messages")}</ProfileLink>
            <ProfileLink href="/saved" icon={Bookmark}>{t("Saved posts")}</ProfileLink>
          </nav>}
          <nav className={styles.group} aria-label={t("More sections")}>
            {maker && <ProfileLink href="/community#compose" icon={MessageSquare}>{t("Start a discussion")}</ProfileLink>}
            <ProfileLink href="/community?tab=help" icon={CircleHelp}>{t("Help requests")}</ProfileLink>
          </nav>
          {maker && <div className={styles.accountSession}>
            <button className="button" type="button" disabled={signingOut} onClick={logout}>{t("Sign out")}</button>
            {logoutFailed && <Status error>{t("Could not sign out. Try again.")}</Status>}
          </div>}
        </div>
      </div>
      {maker && <Dashboard />}
    </Page>
  );
}

function ProfileLink({ href, icon: Icon, children }: { href: string; icon: typeof Pencil; children: string }) {
  return (
    <Link href={href}>
      <Icon aria-hidden size={19} />
      <span>{children}</span>
      <ChevronRight aria-hidden size={17} />
    </Link>
  );
}
