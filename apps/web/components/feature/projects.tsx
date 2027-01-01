"use client";

import { TelegramInvite } from "./telegram-invite";
import { track } from "../../lib/product-events";

import { ProjectTesting } from "./project-testing";
import { ProjectWatchButton } from "./project-retention";
import { ProjectActions } from "./project-actions";
import { ProjectLinkButton } from "./project-links";
import { suggestDeployment } from "../../lib/deployment-suggestion";
import { useFormats, useTranslator, useLocale } from "../ui/locale-provider";
import { languageName, searchableText } from "../../lib/project-languages";
import { LoadingIndicator } from "../ui/loading-indicator";
import Link from "../ui/locale-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Code2, Languages, Sparkles } from "lucide-react";
import { ArrowFatUpIcon, ArrowUpRightIcon, CalendarDotsIcon, ChatsCircleIcon, ClockCounterClockwiseIcon, GithubLogoIcon, PencilSimpleIcon, PlusIcon, SquaresFourIcon, TrophyIcon, UsersThreeIcon, WalletIcon } from "@phosphor-icons/react";
import { api } from "../../lib/api";
import { compareProjectRank, getProjectLevel, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { textDirection } from "../../lib/text-direction";
import { categoryLabels, projectOwners, stageLabels, type Maker, type Post, type Project } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { LevelCrest } from "../ranking/level-crest";
import { LevelProgress, ProjectRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import { ProjectDemo } from "./project-demo";
import { hasProjectEstimates, ProjectEstimates } from "./project-estimates";
import { ProjectGallery } from "./project-gallery";
import { ProjectIcon } from "./project-icon";
import { ProjectGrid } from "./project-grid";
import { PostEditor } from "./forms";
import { ProjectSetup } from "./ai-stack";
import { openLinkedPost, PostCard } from "./post-card";
import { LoadError, Back, isApiStatus, MakerAvatar, normalizeSearch, OpenSourceBadge, Page, ProjectCard, StageChip, Status, Tags, useResource, Vote } from "./shared";
import styles from "./feature.module.css";

export function Projects({ initialQuery, initialStage, initialCategory = "", initialSort = "votes" }: { initialQuery: string; initialStage: string; initialCategory?: string; initialSort?: string }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const projects = useResource<Project[]>(`/projects?locale=${useLocale()}`, attempt);
  const [query, setQuery] = useState(initialQuery);
  const [stage, setStage] = useState(initialStage);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState(initialSort);
  const [votes, setVotes] = useState<Record<string, { votes: number; voted: boolean }>>({});

  const rankedProjects = useMemo(() => (projects.data ?? []).map((project) => ({
    ...project, ...votes[project.slug],
  })), [projects.data, votes]);
  const ranks = useMemo(() => rankProjects(rankedProjects), [rankedProjects]);
  const hotSlugs = useMemo(() => new Set(hotProjects(rankedProjects).map(({ slug }) => slug)), [rankedProjects]);
  const winner = monthlyLeader(rankedProjects);
  const filtered = useMemo(() => {
    const search = normalizeSearch(query);
    return rankedProjects.filter((project) => {
      const ownerNames = projectOwners(project).flatMap(({ name, handle }) => [name, `@${handle}`]);
      const text = normalizeSearch([searchableText(project), ...ownerNames].join(" "));
      return (!category || project.category === category) && (!stage || project.stage === stage) && text.includes(search);
    }).sort(sort === "votes" ? compareProjectRank : sort === "updated"
      ? (a, b) => Date.parse(b.updatedAt ?? b.createdAt) - Date.parse(a.updatedAt ?? a.createdAt)
      : (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [rankedProjects, query, sort, stage, category]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value, fallback] of [["category", category, ""], ["q", query.trim(), ""], ["stage", stage, ""], ["sort", sort, "votes"]] as const) {
      if (value && value !== fallback) params.set(key, value);
      else params.delete(key);
    }
    const search = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
  }, [query, stage, sort, category]);

  return (
    <Page wide compact artwork="/sections/projects-v2.webp" title={t("Products")} description={t("Discover projects by Iranian builders and share your feedback.")} action={<Link href="/submit" className="button primary">{t("List a product")}</Link>}>
      <div className={styles.toolbar}>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search projects, makers or tags")} aria-label={t("Search products")} />
        <FilterSelect label={t("Development stage")} value={stage} onChange={setStage}
          options={[["", t("All stages")], ...Object.entries(stageLabels).map(([key, text]) => [key, t(text)] as const)]} />
        <FilterSelect label={t("Category")} value={category} onChange={setCategory}
          options={[["", t("All categories")], ...Object.entries(categoryLabels).map(([key, text]) => [key, t(text)] as const)]} />
        <FilterSelect label={t("Sort projects")} value={sort} onChange={setSort}
          options={[["recent", t("Newest")], ["votes", t("Most votes")], ["updated",t("Recently updated")]]} />
      </div>
      {projects.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load projects.")}</LoadError> : !projects.data ? <LoadingIndicator label={t("Loading projects…")} /> : filtered.length ? (
        <>
          <p className={styles.resultCount} aria-live="polite">{formatNumber(filtered.length)} {t(filtered.length === 1 ? "product" : "products")}</p>
          <ProjectGrid catalog key={JSON.stringify([query, stage, sort, category])} projects={filtered} renderCard={(project) => (
            <ProjectCard project={project} rank={ranks.get(project.slug)} hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug}
              onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
          )} />
        </>
      ) : !rankedProjects.length ? <div className={styles.recovery}><Status>{t("No products yet. Share your idea or be the first to launch.")}</Status><Link className="button primary" href="/submit">{t("List a product")}</Link></div> : <div className={styles.recovery}><Status>{t("No projects match these filters.")}</Status><button type="button" className="button" onClick={() => { setQuery(""); setCategory(""); setStage(""); setSort("votes"); }}>{t("Clear filters")}</button></div>}
    </Page>
  );
}

export function ProjectDetail({ slug, initialProject, badgeOrigin, cup }: { cup?: boolean; slug: string; initialProject?: Project | null; badgeOrigin?: string }) {
  const { formatDate, formatNumber } = useFormats();
  const t = useTranslator();
  const segment = encodeURIComponent(slug);
  const cupLink = <Link className="button" href={"/vibe?pick="+segment}>{t("Back to cup")}</Link>;
  const session = useResource<Maker | null>("/auth/me");
  const [attempt, setAttempt] = useState(0);
  const locale = useLocale();
  const state = useResource<Project>(initialProject ? null : `/projects/${segment}?locale=${locale}`, attempt);
  const project = state.data ?? initialProject;
  const [showOriginal, setShowOriginal] = useState(false);
  const [expired, setExpired] = useState("");
  const deadline = project?.preview?.expiresAt;
  useEffect(() => {
    if (!deadline) return;
    const timer = setTimeout(() => setExpired(deadline), Math.max(0, Date.parse(deadline) - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline]);
  const [vote, setVote] = useState<{ slug: string; votes: number; voted: boolean }>();
  const visible = Boolean(project);
  const trackedView = useRef<{ segment: string; sent: Promise<unknown> } | null>(null);

  useEffect(() => {
    if (!visible || trackedView.current?.segment === segment) return;
    track("project_view", { project_id: slug });
    if (new URLSearchParams(location.search).get("utm_source") === "vhouse_badge") {
      track("project_badge_arrival", { project_id: slug });
    }
    const sent = api(`/projects/${segment}/event`, {
      method: "POST", body: JSON.stringify({ kind: "view" }),
    }).catch(() => {});
    trackedView.current = { segment, sent };
  }, [segment, visible, slug]);

  if (!project) {
    return (
      <Page wide title={t("Project")} beforeHeading={cup ? cupLink : <Back href="/projects">{t("All projects")}</Back>}>
        {isApiStatus(state.error, 404) ? <Status error>{t("Project not found.")}</Status> :
          state.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load this project.")}</LoadError>
            : <LoadingIndicator label={t("Loading project…")} />}
      </Page>
    );
  }

  const owned = projectOwners(project).some(({ handle }) => handle === session.data?.handle);
  const currentProject = vote?.slug === project.slug ? { ...project, ...vote } : project;
  const { level } = getProjectLevel(currentProject.votes);

  const trackClick = () => {
    void (trackedView.current?.sent ?? Promise.resolve()).then(() =>
      api(`/projects/${segment}/event`, { method: "POST", body: JSON.stringify({ kind: "click" }), keepalive: true }),
    ).catch(() => {});
  };
  const preview = project.preview && deadline !== expired ? project.preview : null;
  const previewLink = preview && <a className="button primary" href={preview.url} target="_blank" rel="noopener noreferrer" onClick={trackClick}>
    {t("Open preview")} <ArrowUpRightIcon aria-hidden size={17} />
  </a>;
  const visit = project.website
    ? <a className="button primary" href={project.website} target="_blank" rel="noopener noreferrer" onClick={() => { track("project_website_click", { project_id: slug, surface: "detail" }); trackClick(); }}>
      {t("Visit product")} <ArrowUpRightIcon aria-hidden size={17} weight="bold" className={styles.flipRtl} />
    </a>
    : previewLink || <a className="button primary" href="#comments">{t("Leave a comment")}</a>;
  const original = project.original;
  const shown = showOriginal && original ? { ...project, ...original } : project;
  const onVote = (result: { votes: number; voted: boolean }) => setVote({ slug, ...result });

  return (
    <Page wide title={shown.name} description={<span dir="auto" lang={shown.language}>{shown.tagline}</span>}
      beforeHeading={cup ? cupLink : <Back href="/projects">{t("All projects")}</Back>}
      icon={<ProjectIcon project={project} size="lg" />}
      label={<><StageChip stage={project.stage} />{project.stage === "open-source" && <OpenSourceBadge />}</>}
      action={<div className={styles.productActions}>
        {visit}
        {project.website && preview?.url !== project.website && previewLink}
        {owned && !preview && suggestDeployment(project) && <Link className="button primary" href={`/deployments?project=${segment}`}>{t("Deploy this project")}</Link>}
        {cup ? <a href="#comments" className="button">{t("Comments")}</a> : <Vote key={slug} project={currentProject} variant="wide" onVote={onVote} />}
        <ProjectActions project={currentProject} surface="detail" />
        <ProjectWatchButton key={`watch-${slug}`} slug={slug} />
        {project.githubUrl && <a className="button" href={project.githubUrl} target="_blank" rel="noopener noreferrer">
          <GithubLogoIcon size={17} weight="bold" aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
        {shown.links?.map((link) => <ProjectLinkButton key={link.url} link={link} />)}
        {owned && <Link className="button" href={`/submit?edit=${segment}`}><PencilSimpleIcon size={17} weight="bold" aria-hidden />{t("Edit product")}</Link>}
      </div>}>
      {preview && <p className={styles.previewNote}>{t("Temporary preview until {time} Tehran time", { time: new Date(preview.expiresAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran", hour12: false }) })}</p>}
      {owned && <TelegramInvite projectName={shown.name} />}
      <ProjectTesting key={`testing-${slug}`} project={project} owned={owned} badgeOrigin={badgeOrigin} />
      <dl className={styles.statusStrip} aria-label={t("Launch details")}>
        <div><dt>{t("Votes")}</dt><dd><ArrowFatUpIcon size={18} weight="fill" aria-hidden /><bdi>{formatNumber(currentProject.votes)}</bdi></dd></div>
        <div data-level={level}><dt>{t("Project level")}</dt><dd><TrophyIcon size={18} weight="fill" aria-hidden />{t(getProjectLevel(currentProject.votes).name)}</dd></div>
        <div><dt>{t("Launch date")}</dt><dd><CalendarDotsIcon size={18} weight="bold" aria-hidden /><time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time></dd></div>
        <div><dt>{t("Business model")}</dt><dd><WalletIcon size={18} weight="bold" aria-hidden />{t(project.businessModel ?? "free")}</dd></div>
        <div><dt>{t("Category")}</dt><dd><SquaresFourIcon size={18} weight="bold" aria-hidden />{t(categoryLabels[project.category])}</dd></div>
      </dl>
      <nav className={styles.productNav} aria-label={t("Project sections")}>
        <a href="#overview"><SquaresFourIcon size={18} weight="bold" aria-hidden />{t("Overview")}</a>
        <a href="#comments"><ChatsCircleIcon size={18} weight="bold" aria-hidden />{t("Comments")}</a>
        <a href="#build-log"><ClockCounterClockwiseIcon size={18} weight="bold" aria-hidden />{t("Build updates")}</a>
      </nav>
      <div className={styles.detail} id="overview" tabIndex={-1}>
        <article className={styles.productOverview}>
          <ProjectGallery key={project.slug} project={project} />
          <div className={styles.productNarrative}>
            <section className={styles.productDescription}>
              <h2>{t("About the project")}</h2>
              {original && <p className={styles.translationNote}>
                <Languages size={15} aria-hidden />
                <span>{showOriginal ? t("Original text in {language}", { language: languageName(original.language, locale) })
                  : project.translatedBy === "auto" ? t("Translated automatically from {language}", { language: languageName(original.language, locale) })
                    : t("Translated from {language}", { language: languageName(original.language, locale) })}</span>
                <button type="button" onClick={() => setShowOriginal((shown) => !shown)}>{showOriginal ? t("Show translation") : t("Show original")}</button>
              </p>}
              <p className={styles.longText} lang={shown.language} dir={textDirection(shown.description)}>{shown.description}</p>
            </section>
            <ProjectEstimates project={project} />
            {shown.tags.length > 0 && <section className={styles.projectStack} aria-label={t("Technology stack")}>
              <h2><Code2 size={18} aria-hidden />{t("Technology stack")}</h2>
              <Tags tags={shown.tags} />
            </section>}
            {!!shown.aiStack?.length && <section className={styles.projectStack} aria-label={t("AI setup")}>
              <h2><Sparkles size={18} aria-hidden />{t("AI setup")}</h2>
              <ProjectSetup value={shown.aiStack} />
            </section>}
          </div>
          {!hasProjectEstimates(project) && <ProjectDemo project={project} />}
        </article>
        <aside className={styles.projectSidebar} aria-label={t("Project owners")}>
          <div className={`${styles.panel} ${styles.launchPanel}`}>
            <section>
              <h2 className={styles.projectSideTitle}><UsersThreeIcon size={18} weight="bold" aria-hidden />{t("Project owners")}</h2>
              <ProjectCreators project={project} />
            </section>
          </div>
          <section className={rankStyles.detailLevel} data-level={level} aria-label={t("Project level")}>
            <div className={rankStyles.levelSummary}>
              <h2>{t("Project level")}</h2>
              <ProjectRank votes={currentProject.votes} />
            </div>
            <LevelCrest key={`${project.slug}:${level}`} category={project.category} level={level} compact />
            <LevelProgress votes={currentProject.votes} />
          </section>
          <Link className={styles.sideCta} href="/submit">
            <PlusIcon size={16} weight="bold" aria-hidden />
            <span><strong>{t("Building something?")}</strong><small>{t("List your project on vhouse")}</small></span>
          </Link>
        </aside>
      </div>
      <ProjectConversation makerHandle={project.maker.handle} cup={cup} key={slug} slug={slug} session={session.data} owned={owned} />
      <RelatedProjects project={project} />
      <div className={styles.mobileActions}>
        {cup ? cupLink : <Vote project={currentProject} variant="wide" onVote={onVote} />}
        {visit}
      </div>
    </Page>
  );
}

function RelatedProjects({ project }: { project: Project }) {
  const t = useTranslator();
  const { data } = useResource<Project[]>(`/projects?locale=${useLocale()}`);
  // Makers' own tags, because one tag can be translated in two ways.
  const ownTags = (item: Project) => (item.original ?? item).tags.map(normalizeSearch);
  const tags = new Set(ownTags(project));
  const similar = (data ?? [])
    .filter((item) => item.slug !== project.slug && Date.parse(item.createdAt) <= Date.now())
    .map((item) => ({
      item,
      score: (item.category === project.category ? 3 : 0)
        + ownTags(item).filter((tag) => tags.has(tag)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || compareProjectRank(a.item, b.item))
    .slice(0, 3)
    .map(({ item }) => item);
  if (!similar.length) return null;
  return (
    <section className={styles.projectHistory} aria-labelledby="similar-title">
      <h2 id="similar-title">{t("Similar projects")}</h2>
      <ProjectGrid projects={similar} renderCard={(item) => <ProjectCard project={item} headingLevel={3} />} />
    </section>
  );
}

function ProjectCreators({ project }: { project: Project }) {
  const owners = projectOwners(project);
  return (
    <ul className={styles.ownerGrid} role="list">
      {owners.map((maker) => (
        <li key={maker.handle}>
          <Link href={`/builders/${maker.handle}`}>
            <MakerAvatar maker={maker} className={styles.avatar} />
            <strong dir="auto">{maker.name}</strong>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ProjectConversation({ slug, session, owned, cup, makerHandle }: { makerHandle: string; cup?: boolean; slug: string; session?: Maker | null; owned: boolean }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const segment = encodeURIComponent(slug);
  const returnTo = `/projects/${segment}` + (cup ? "?cup=vibe" : "");
  const posts = useResource<Post[]>(`/posts?projectSlug=${segment}&locale=${useLocale()}`);
  const [published, setPublished] = useState<Post[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const feed = [...published, ...(posts.data ?? []).filter((post) => !published.some((item) => item.id === post.id))]
    .filter((post) => !deleted.includes(post.id));
  const requests = feed.filter((post) => post.kind === "help" || post.topic === "help");
  const history = feed.filter((post) => post.kind === "update");
  const comments = feed.filter((post) => post.kind === "discussion" && post.topic !== "help");

  const prompt = cup && !owned && comments.find(post => post.topic === "feedback" && post.maker.handle === makerHandle);

  function addPost(post: Post) {
    if (cup && post.kind === "discussion") track("vibe_comment_posted", { project_id: slug, method: owned ? "owner" : "tester" });
    setPublished((current) => [post, ...current]);
  }

  useEffect(() => {
    if (posts.data) openLinkedPost();
  }, [posts.data]);

  function cards(items: Post[]) {
    return <div className={styles.stack}>{items.map((post) => (
      <PostCard key={post.id} post={post} session={session} returnTo={returnTo} projectPage
        onCommentDeleted={(id) => setDeleted((current) => [...current, id])} />
    ))}</div>;
  }

  const loginHref = `/login?next=${encodeURIComponent(`${returnTo}#comments`)}`;
  const review = Boolean(cup) && !owned;
  const commentForm = session || (review && session === null) ? <details className={styles.replyDetails} open={review || undefined}>
          <summary>{t("Leave a comment")}</summary>
          <div className={styles.feedbackEditor}>
            <PostEditor kind="discussion" projectSlug={slug} cupReview={review} guestLogin={session ? undefined : loginHref} fixedProject onPublish={addPost} />
          </div>
        </details> : session === null && <Link className="button" href={loginHref}>{t("Sign in to comment")}</Link>;

  return (
    <>
      <section className={`${styles.projectHistory} ${styles.projectComments}`} aria-labelledby="comments-title" id="comments" tabIndex={-1}>
        <span id="feedback" className={styles.commentsAnchor} aria-hidden="true" />
        <header className={styles.commentsHeading}>
          <h2 id="comments-title"><ChatsCircleIcon size={20} weight="bold" aria-hidden />{t("Comments")}</h2>
          {comments.length > 0 && <small>{formatNumber(comments.length)}</small>}
        </header>
        {prompt && <blockquote dir="auto"><bdi>@{makerHandle}</bdi> · {Array.from(prompt.body).slice(0, 180).join("")}</blockquote>}
        {cup && <p>{t(owned ? "Ask testers to try one specific task." : "Try a task and describe the result in a new public comment of at least 40 characters.")}{" "}
          <Link className="button" href={"/vibe?pick="+segment}>{t("Back to cup")}</Link></p>}
        {owned && <details className={styles.replyDetails}>
          <summary>{t("Request feedback")}</summary>
          <PostEditor kind="discussion" projectSlug={slug} feedbackRequest onPublish={addPost} />
        </details>}
        {cup && commentForm}
        {comments.length > 0 && cards(comments)}
        {posts.error ? <Status error>{t("Could not load comments.")}</Status> : !posts.data ? <Status>{t("Loading comments…")}</Status> :
          !comments.length && <Status>{t("No comments yet.")}</Status>}
        {!cup && commentForm}
      </section>
      {(owned || requests.length > 0) && <section className={styles.projectHistory} aria-labelledby="project-help-title">
        <h2 className={styles.subheading} id="project-help-title">{t("Collaboration requests")} <small className={styles.sectionCount}>{formatNumber(requests.length)}</small></h2>
        {requests.length > 0 && cards(requests)}
        {owned && <details className={styles.replyDetails}>
          <summary>{t("Add a help request")}</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="help" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>}
      <section className={styles.projectHistory} aria-labelledby="build-log-title" id="build-log" tabIndex={-1}>
        <h2 className={styles.subheading} id="build-log-title">{t("Build log")} {posts.data && <small className={styles.sectionCount}>{formatNumber(history.length)}</small>}</h2>
        {posts.error ? <Status error>{t("Could not load updates.")}</Status> : !posts.data ? <Status>{t("Loading updates…")}</Status> :
          history.length ? cards(history) : <Status>{t("No updates for this project yet.")}</Status>}
        {owned && <details className={styles.replyDetails}>
          <summary>{t("Add a build update")}</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="update" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>
    </>
  );
}
