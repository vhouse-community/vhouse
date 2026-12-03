"use client";

import { ArrowLeft, BookOpen, CircleHelp, LayoutDashboard, Pencil, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import type { Maker } from "../../lib/types";
import { MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./profile-hub.module.css";

export function ProfileHub() {
  const { data: maker, error } = useResource<Maker | null>("/auth/me");

  return (
    <Page title="پروفایل">
      <div className={styles.hub}>
        {error ? <Status error>دریافت حساب ممکن نبود. صفحه رو تازه کن.</Status> :
          maker === undefined ? <Status>در حال بررسی حساب…</Status> :
          maker ? (
            <>
              <Link className={`${styles.identity} glass-surface`} href={`/makers/${encodeURIComponent(maker.handle)}`}>
                <MakerAvatar maker={maker} className={styles.avatar} />
                <span><strong dir="auto">{maker.name}</strong><bdi dir="ltr">@{maker.handle}</bdi></span>
                <ArrowLeft aria-hidden size={20} />
              </Link>
              <Link href="/submit" className={`button primary ${styles.publish}`}><Plus aria-hidden size={20} />معرفی محصول</Link>
              <nav className={styles.group} aria-label="حساب سازنده">
                <ProfileLink href="/dashboard/profile" icon={Pencil}>ویرایش پروفایل</ProfileLink>
                <ProfileLink href="/dashboard" icon={LayoutDashboard}>پنل سازنده</ProfileLink>
              </nav>
            </>
          ) : (
            <div className={`${styles.guest} glass-surface`}>
              <UserRound aria-hidden size={26} />
              <p>برای ساخت پروفایل و انتشار محصول وارد حساب شو.</p>
              <div className={styles.guestActions}>
                <Link href="/login?next=%2Fprofile" className="button primary">ورود</Link>
                <Link href="/register?next=%2Fprofile" className="button">ثبت‌نام</Link>
              </div>
            </div>
          )}
        <nav className={styles.group} aria-label="بخش‌های دیگر">
          <ProfileLink href="/help" icon={CircleHelp}>درخواست کمک</ProfileLink>
          <ProfileLink href="/resources" icon={BookOpen}>منابع</ProfileLink>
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
      <ArrowLeft aria-hidden size={17} />
    </Link>
  );
}
