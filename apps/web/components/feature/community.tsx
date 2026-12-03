"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpLeft, ChartNoAxesCombined, HandHelping, MessagesSquare, PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import type { Maker, Post } from "../../lib/types";
import { PostEditor } from "./forms";
import { openLinkedPost, PostCard } from "./post-card";
import { MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./feature.module.css";
import forum from "./forum.module.css";

const boards = {
  discussion: { title: "بقیه چی می‌سازن؟", description: "از تجربه‌هات بگو، سؤال بپرس و درباره ساخت محصول حرف بزن.", empty: "هنوز گفتگویی شروع نشده." },
  update: { title: "از ایده تا انتشار", description: "تازه‌ترین تغییرها و تجربه‌های ساخت پروژه‌ها.", empty: "هنوز گزارشی منتشر نشده." },
  help: { title: "یه دست کمک", description: "برای پیدا کردن تستر، گرفتن بازخورد یا همکاری درخواست بذار.", empty: "فعلاً درخواستی اینجا نیست." },
} as const;

function JoinBanner({ signedIn, returnTo, artwork }: { signedIn: boolean; returnTo: string; artwork: string }) {
  return (
    <aside className={forum.joinBanner} aria-labelledby="board-invitation">
      <div>
        <h2 id="board-invitation">ایده‌ات رو با بقیه بساز</h2>
        <p>پروژه‌ات رو معرفی کن، بازخورد بگیر و هم‌تیمی پیدا کن.</p>
        <div className={forum.joinActions}>
          {!signedIn && <Link className={`button primary ${forum.joinButton}`} href={`/register?next=${encodeURIComponent(returnTo)}`}>عضو شو</Link>}
          <Link className={signedIn ? `button primary ${forum.joinButton}` : "button"} href="/submit">معرفی پروژه <ArrowUpLeft size={15} aria-hidden /></Link>
        </div>
      </div>
      <Image src={artwork} alt="" width={420} height={280} unoptimized />
    </aside>
  );
}

export function Community({ kind, projectSlug }: { kind: keyof typeof boards; projectSlug?: string }) {
  const board = boards[kind];
  const timeline = kind !== "help";
  const composeLabel = kind === "help" ? "ثبت درخواست" : kind === "update" ? "ثبت پیشرفت" : "شروع گفتگو";
  const posts = useResource<Post[]>(`/posts?kind=${kind}`);
  const session = useResource<Maker | null>("/auth/me");
  const [published, setPublished] = useState<Post[]>([]);
  const destination = kind === "help" ? "/help" : kind === "update"
    ? `/community?tab=updates${projectSlug ? `&project=${encodeURIComponent(projectSlug)}` : ""}`
    : "/community";

  useEffect(() => {
    if (posts.data) openLinkedPost();
  }, [posts.data]);

  const allPosts = [...published, ...(posts.data ?? []).filter((post) => !published.some((item) => item.id === post.id))];

  const composer = session.error ? <Status error>دریافت حساب ممکن نبود.</Status> :
    session.data === undefined ? <Status>در حال بررسی حساب…</Status> : session.data === null ? (
      <div className={timeline ? forum.signIn : styles.panel}>
        <div>
          <h2>{composeLabel}</h2>
          <p>برای انتشار نوشته وارد حساب شو.</p>
        </div>
        <Link href={`/login?next=${encodeURIComponent(`${destination}#compose`)}`} className="button primary">ورود</Link>
      </div>
    ) : <PostEditor kind={kind} projectSlug={projectSlug} showPrompts={kind === "discussion" && !projectSlug} onPublish={(post) => setPublished((previous) => [post, ...previous])} />;

  const createRow = <div className={forum.createRow}>
    <strong>{kind === "help" ? "درخواست‌ها" : kind === "update" ? "گزارش‌ها" : "گفتگوها"}</strong>
    <a className="button" href="#compose"><PenLine size={16} aria-hidden />{composeLabel}</a>
  </div>;

  const feed = (
    <>
      {allPosts.map((post) => <PostCard key={post.id} post={post} session={session.data} returnTo={destination} timeline={timeline} />)}
      {posts.error ? <Status error>دریافت نوشته‌ها ممکن نبود. صفحه رو تازه کن.</Status> : !posts.data ? <Status>در حال بارگیری نوشته‌ها…</Status> : !allPosts.length && <Status>{board.empty}</Status>}
    </>
  );

  if (timeline) {
    return (
      <div className={`shell ${forum.page}`}>
        <header className={forum.header}>
          <div>
            <h1>{board.title}</h1>
            <p>{board.description}</p>
          </div>

        </header>
        <JoinBanner signedIn={Boolean(session.data)} returnTo={destination} artwork="/sections/community.webp" />
        <nav className={forum.tabs} aria-label="بخش‌های جامعه">
          <Link href="/community" aria-current={kind === "discussion" ? "page" : undefined}>
            <MessagesSquare size={18} aria-hidden />گفتگوها
          </Link>
          <Link href="/community?tab=updates" aria-current={kind === "update" ? "page" : undefined}>
            <ChartNoAxesCombined size={18} aria-hidden />گزارش پیشرفت
          </Link>
          <Link href="/help"><HandHelping size={18} aria-hidden />درخواست کمک</Link>
        </nav>
        {createRow}
        <div id="compose" tabIndex={-1} className={forum.composer}>
          {session.data && <MakerAvatar maker={session.data} className={forum.avatar} />}
          <div className={forum.composeBody}>{composer}</div>
        </div>
        <section aria-label={kind === "update" ? "نوشته‌های پیشرفت" : "نوشته‌های گفتگو"} className={forum.feed}>
          {feed}
        </section>
      </div>
    );
  }

  return (
    <Page title={board.title} description={board.description}>
      <JoinBanner signedIn={Boolean(session.data)} returnTo={destination} artwork="/auth/community-studio.webp" />
      <div className={styles.columns}>
        <section className={styles.stack} aria-label="درخواست‌ها">{createRow}{feed}</section>
        <div id="compose" tabIndex={-1}>{composer}</div>
      </div>
    </Page>
  );
}
