"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "../ui/locale-link";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  CheckCircle2,
  HandHelping,
  LayoutList,
  Lightbulb,
  MessageCircle,
  MessagesSquare,
  PenLine,
  Search,
  X,
} from "lucide-react";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { FilterSelect } from "../ui/select";
import { PostActions } from "../hub/hub";
import { PostEditor } from "./forms";
import { LoadError, MakerAvatar, Status, normalizeSearch, useResource } from "./shared";
import type { Maker, Post } from "../../lib/types";
import forum from "./forum.module.css";

type Kind = "all" | "discussion" | "update" | "help";
type EditorKind = Exclude<Kind, "all">;
type FeedPost = Post & { votes: number; voted: boolean; saved: boolean; featured: boolean; group?: { name: string; slug: string } | null };
type FeedData = { items: FeedPost[]; date: string; closesAt: string | null; timezone: string };

const filters = [
  { id: "all", label: "All", icon: LayoutList },
  { id: "discussion", label: "Discussions", icon: MessagesSquare },
  { id: "update", label: "Build updates", icon: ChartNoAxesCombined },
  { id: "help", label: "Help requests", icon: HandHelping },
] as const;

const kindMeta = {
  discussion: { label: "Discussion", icon: MessagesSquare },
  update: { label: "Build update", icon: ChartNoAxesCombined },
  help: { label: "Help request", icon: HandHelping },
} as const;

function kindOf(post: FeedPost): EditorKind {
  if (post.kind === "help" || post.topic === "help") return "help";
  return post.kind === "update" ? "update" : "discussion";
}

function badgeFor(post: FeedPost) {
  const kind = kindOf(post);
  if (kind === "help") return { key: "help", ...kindMeta.help };
  if (kind === "update") return { key: "update", ...kindMeta.update };
  if (post.topic === "feedback") return { key: "feedback", label: "Feedback", icon: Lightbulb };
  if (post.topic === "idea") return { key: "idea", label: "Idea", icon: Lightbulb };
  return { key: "discussion", ...kindMeta.discussion };
}

function excerpt(body: string, max = 280) {
  return body.length > max ? `${body.slice(0, max).trimEnd()}…` : body;
}

function periodStart(period: string) {
  if (period === "today") {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    return new Date(`${day}T00:00:00+03:30`).getTime();
  }
  if (period === "week") return Date.now() - 7 * 86400000;
  if (period === "month") return Date.now() - 30 * 86400000;
  return undefined;
}

function PostItem({ post }: { post: FeedPost }) {
  const t = useTranslator();
  const formats = useFormats();
  const badge = badgeFor(post);
  const BadgeIcon = badge.icon;
  return (
    <article className={forum.card} data-kind={badge.key}>
      <header className={forum.cardHead}>
        <MakerAvatar maker={post.maker} className={forum.avatar} />
        <div className={forum.cardWho}>
          <Link className={forum.cardAuthor} href={`/builders/${encodeURIComponent(post.maker.handle)}`}>{post.maker.name}</Link>
          <div className={forum.cardMeta}>
            <time dateTime={post.createdAt}>{formats.formatDate(post.createdAt)}</time>
            {post.group && <><span aria-hidden>·</span><Link href={`/groups/${encodeURIComponent(post.group.slug)}`}>{post.group.name}</Link></>}
            {post.project && <><span aria-hidden>·</span><Link href={`/projects/${encodeURIComponent(post.project.slug)}`}>{post.project.name}</Link></>}
            {post.featured && <span className={forum.featured}>{t("Featured")}</span>}
          </div>
        </div>
        <span className={forum.badge} data-kind={badge.key}>
          <BadgeIcon size={13} aria-hidden />{t(badge.label)}
        </span>
      </header>
      <h2 className={forum.cardTitle}>
        <Link className={forum.cardLink} href={`/community/posts/${encodeURIComponent(post.id)}`}>{post.title}</Link>
      </h2>
      <p className={forum.cardBody} dir="auto">{excerpt(post.body)}</p>
      <footer className={forum.cardFoot}>
        <PostActions id={post.id} />
        <Link className={forum.replyLink} href={`/community/posts/${encodeURIComponent(post.id)}#replies`} aria-label={t("Replies to {name}", { name: post.title })}>
          <MessageCircle size={16} aria-hidden />
          {post.replyCount ? formats.formatNumber(post.replyCount) : t("Reply")}
        </Link>
      </footer>
    </article>
  );
}

function FeedSkeleton() {
  const t = useTranslator();
  return (
    <div aria-busy="true">
      <p className={forum.srOnly} role="status">{t("Loading…")}</p>
      {[0, 1, 2].map((index) => (
        <div key={index} className={forum.skeletonCard} aria-hidden="true">
          <div className={forum.skeletonHead}><span className={forum.skeletonAvatar} /><span className={forum.skeletonLine} data-w="short" /></div>
          <span className={forum.skeletonLine} data-w="long" />
          <span className={forum.skeletonLine} data-w="medium" />
        </div>
      ))}
    </div>
  );
}

export function Community({ kind: initialKind, projectSlug }: { kind: Kind; projectSlug?: string }) {
  const t = useTranslator();
  const formats = useFormats();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("new");
  const [period, setPeriod] = useState("all");
  const [attempt, setAttempt] = useState(0);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [composing, setComposing] = useState(false);
  const [composeKind, setComposeKind] = useState<EditorKind>(initialKind === "all" ? "discussion" : initialKind);
  const [published, setPublished] = useState(false);
  const session = useResource<Maker | null>("/auth/me", sessionAttempt);

  // Keep the active filter in the address bar so a refresh or shared link opens the same view.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (kind === "all") params.delete("tab");
    else params.set("tab", kind === "update" ? "updates" : kind);
    const search = params.toString();
    const query = search ? `?${search}` : "";
    // Rewriting an unchanged address would cancel a link the visitor has just followed.
    if (query !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${query}${window.location.hash}`);
  }, [kind]);

  const locale = useLocale();
  const feedPath = `/hub/feed?mode=all&period=all&sort=new&locale=${locale}${projectSlug ? `&project=${encodeURIComponent(projectSlug)}` : ""}`;
  const feedState = useResource<FeedData>(feedPath, attempt);
  // Keep the last successful feed on screen while a refresh runs after publishing.
  const lastFeed = useRef<FeedData | undefined>(undefined);
  if (feedState.data) lastFeed.current = feedState.data;
  const feed = feedState.data ?? lastFeed.current;

  const items = useMemo(() => feed?.items ?? [], [feed]);
  const counts = useMemo(() => {
    const total: Record<Kind, number> = { all: items.length, discussion: 0, update: 0, help: 0 };
    for (const post of items) total[kindOf(post)]++;
    return total;
  }, [items]);
  // Shared links can select a chip outside the mobile strip. Scroll only the strip.
  const activeChip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const chip = activeChip.current;
    const strip = chip?.parentElement;
    if (!chip || !strip || strip.scrollWidth <= strip.clientWidth) return;
    const bounds = strip.getBoundingClientRect();
    const item = chip.getBoundingClientRect();
    if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
    else if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right;
  }, [kind, counts]);

  const visible = useMemo(() => {
    const needle = normalizeSearch(query);
    const start = periodStart(period);
    const list = items.filter((post) => (kind === "all" || kindOf(post) === kind) && (!start || Date.parse(post.createdAt) >= start) && (!needle || normalizeSearch(`${post.title} ${post.body}`).includes(needle)));
    return sort === "top" ? list.sort((a, b) => b.votes - a.votes || Date.parse(b.createdAt) - Date.parse(a.createdAt)) : list;
  }, [items, kind, query, sort, period]);

  function openComposer() {
    setComposeKind(kind === "all" ? "discussion" : kind);
    setComposing(true);
    setPublished(false);
  }

  function clearFilters() {
    setKind("all");
    setQuery("");
    setPeriod("all");
  }

  function handlePublished() {
    setComposing(false);
    setPublished(true);
    setAttempt((value) => value + 1);
  }

  const loginHref = `/login?next=${encodeURIComponent("/community#compose")}`;

  return (
    <div className={`shell ${forum.page} ${forum.communityPage}`}>
      <header className={forum.header}>
        <div>
          <h1>{t("Community")}</h1>
          <p>{t("Share progress, learn from builders, and join the conversation.")}</p>
        </div>
        <Link className="button" href="/submit">{t("List a project")}<ArrowUpRight size={15} aria-hidden /></Link>
      </header>

      <div className={forum.toolbar}>
        <div className={forum.filters} role="group" aria-label={t("Filter posts")}>
          {filters.map(({ id, label, icon: Icon }) => (
            <button key={id} ref={kind === id ? activeChip : undefined} type="button" className={forum.chip} data-kind={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
              <Icon size={15} aria-hidden />
              <span>{t(label)}</span>
              {feed && <span className={forum.chipCount}>{formats.formatNumber(counts[id])}</span>}
            </button>
          ))}
        </div>
        <div className={forum.tools}>
          <label className={forum.search}>
            <Search size={15} aria-hidden />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search posts")} aria-label={t("Search posts")} />
            {query && <button type="button" onClick={() => setQuery("")} aria-label={t("Clear search")}><X size={14} aria-hidden /></button>}
          </label>
          <FilterSelect label={t("Sort posts")} value={sort} onChange={setSort} options={[["new", t("Newest")], ["top", t("Top posts")]]} />
          <FilterSelect label={t("Period")} value={period} onChange={setPeriod} options={[["all", t("All time")], ["today", t("Today")], ["week", t("This week")], ["month", t("This month")]]} />
        </div>
        {projectSlug && (
          <div className={forum.projectFilter}>
            <span>{t("Project")}: <bdi>{projectSlug}</bdi></span>
            <Link href="/community" aria-label={t("Clear filters")}><X size={14} aria-hidden /></Link>
          </div>
        )}
      </div>

      <section id="compose" tabIndex={-1} className={forum.compose} aria-label={t("New post")}>
        {session.error ? <LoadError onRetry={() => setSessionAttempt((value) => value + 1)}>{t("Could not load your account.")}</LoadError>
          : session.data === undefined ? <Status>{t("Checking your account…")}</Status>
          : session.data === null ? (
            <div className={forum.signIn}>
              <div>
                <h2>{t("Join the conversation")}</h2>
                <p>{t("Sign in to share your progress, ask for help, or start a discussion.")}</p>
              </div>
              <div className={forum.signInActions}>
                <Link className="button primary" href={loginHref}>{t("Sign in")}</Link>
              </div>
            </div>
          ) : !composing ? (
            <button type="button" className={forum.composePrompt} onClick={openComposer}>
              <MakerAvatar maker={session.data} className={forum.avatar} />
              <span className={forum.composePlaceholder}>{t("Share something with the community…")}</span>
              <span className={forum.composeCta}><PenLine size={15} aria-hidden />{t("New post")}</span>
            </button>
          ) : (
            <div className={forum.composePanel}>
              <div className={forum.composeHead}>
                <div className={forum.typeTabs} role="group" aria-label={t("Post type")}>
                  {(Object.keys(kindMeta) as EditorKind[]).map((id) => {
                    const { label, icon: Icon } = kindMeta[id];
                    return (
                      <button key={id} type="button" data-kind={id} aria-pressed={composeKind === id} onClick={() => setComposeKind(id)}>
                        <Icon size={14} aria-hidden />{t(label)}
                      </button>
                    );
                  })}
                </div>
                <button type="button" className={forum.closeButton} onClick={() => setComposing(false)} aria-label={t("Close")}><X size={16} aria-hidden /></button>
              </div>
              <PostEditor key={composeKind} kind={composeKind} projectSlug={projectSlug} fixedProject={composeKind === "help" && Boolean(projectSlug)}
                showPrompts={composeKind === "discussion" && !projectSlug} onPublish={handlePublished} />
            </div>
          )}
      </section>

      {published && (
        <div className={forum.notice} role="status">
          <span><CheckCircle2 size={15} aria-hidden />{t("Your post is live.")}</span>
          <button type="button" onClick={() => setPublished(false)} aria-label={t("Dismiss")}><X size={14} aria-hidden /></button>
        </div>
      )}

      <div className={forum.feedHead}>
        <span>{visible.length === 1 ? t("{count} post", { count: formats.formatNumber(visible.length) }) : t("{count} posts", { count: formats.formatNumber(visible.length) })}</span>
        {(kind !== "all" || query || period !== "all") && <button type="button" onClick={clearFilters}>{t("Clear filters")}</button>}
      </div>

      <section aria-label={t("Community feed")} className={forum.feed}>
        {feedState.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load the community.")}</LoadError>
          : !feed ? <FeedSkeleton />
          : !items.length ? (
            <div className={forum.empty}>
              <MessagesSquare size={30} aria-hidden />
              <h2>{t("No posts yet.")}</h2>
              <p>{t("Start the first discussion.")}</p>
              {session.data ? <button className="button primary" type="button" onClick={openComposer}>{t("New post")}</button>
                : <Link className="button primary" href={loginHref}>{t("Sign in")}</Link>}
            </div>
          ) : !visible.length ? (
            <div className={forum.empty}>
              <Search size={28} aria-hidden />
              <h2>{t("No posts match these filters.")}</h2>
              <button className="button" type="button" onClick={clearFilters}>{t("Clear filters")}</button>
            </div>
          ) : visible.map((post) => <PostItem key={post.id} post={post} />)}
      </section>
    </div>
  );
}
