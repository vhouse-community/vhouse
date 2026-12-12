"use client";

import { ProjectLinkButton } from "./project-links";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Code2, Sparkles } from "lucide-react";
import { ArrowFatUpIcon, ArrowUpRightIcon, CalendarDotsIcon, ChatsCircleIcon, ClockCounterClockwiseIcon, GithubLogoIcon, PencilSimpleIcon, PlusIcon, ShareNetworkIcon, SquaresFourIcon, TrophyIcon, UsersThreeIcon, WalletIcon } from "@phosphor-icons/react";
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
import { LoadError, Back, isApiStatus, MakerAvatar, ProjectOwners, normalizeSearch, OpenSourceBadge, Page, ProjectCard, StageChip, Status, Tags, useResource, Vote } from "./shared";
import styles from "./feature.module.css";

export function Projects({ initialQuery, initialStage }: { initialQuery: string; initialStage: string }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const projects = useResource<Project[]>("/projects", attempt);
  const [query, setQuery] = useState(initialQuery);
  const [stage, setStage] = useState(initialStage);
  const [sort, setSort] = useState("votes");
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
      const text = normalizeSearch([project.name, project.tagline, ...ownerNames, ...project.tags].join(" "));
      return (!stage || project.stage === stage) && text.includes(search);
    }).sort(sort === "votes" ? compareProjectRank : sort === "updated"
      ? (a, b) => Date.parse(b.updatedAt ?? b.createdAt) - Date.parse(a.updatedAt ?? a.createdAt)
      : (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [rankedProjects, query, sort, stage]);

  return (
    <Page wide compact artwork="/sections/projects-v2.webp" title={t("Products")} description={t("Discover projects by Iranian builders and share your feedback.")} action={<Link href="/submit" className="button primary">{t("List a product")}</Link>}>
      <div className={styles.toolbar}>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Product name, builder, or technology")} aria-label={t("Search products")} />
        <FilterSelect label={t("Development stage")} value={stage} onChange={setStage}
          options={[["", t("All stages")], ...Object.entries(stageLabels).map(([key, text]) => [key, t(text)] as const)]} />
        <FilterSelect label={t("Sort projects")} value={sort} onChange={setSort}
          options={[["recent", t("Newest")], ["votes", t("Most votes")], ["updated",t("Recently updated")]]} />
      </div>
      {projects.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load projects.")}</LoadError> : !projects.data ? <LoadingIndicator label={t("Loading projects…")} /> : filtered.length ? (
        <>
          <p className={styles.resultCount} aria-live="polite">{formatNumber(filtered.length)} {t(filtered.length === 1 ? "product" : "products")}</p>
          <ProjectGrid key={JSON.stringify([query, stage, sort])} projects={filtered} renderCard={(project) => (
            <ProjectCard project={project} rank={ranks.get(project.slug)} hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug}
              onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
          )} />
        </>
      ) : !rankedProjects.length ? <div className={styles.recovery}><Status>{t("No products yet. Share your idea or be the first to launch.")}</Status><Link className="button primary" href="/submit">{t("List a product")}</Link></div> : <div className={styles.recovery}><Status>{t("No projects match these filters.")}</Status><button type="button" className="button" onClick={() => { setQuery(""); setStage(""); setSort("votes"); }}>{t("Clear filters")}</button></div>}
    </Page>
  );
}

function ShareProject({ name }: { name: string }) {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href.split("#")[0];
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch { /* The person closed the share sheet. */ }
  }
  return <button type="button" className="button" onClick={share} aria-live="polite">
    <ShareNetworkIcon size={17} weight="bold" aria-hidden />{copied ? t("Link copied") : t("Share")}
  </button>;
}

export function ProjectDetail({ slug, initialProject }: { slug: string; initialProject?: Project | null }) {
  const { formatDate, formatNumber } = useFormats();
  const t = useTranslator();
  const segment = encodeURIComponent(slug);
  const session = useResource<Maker | null>("/auth/me");
  const [attempt, setAttempt] = useState(0);
  const state = useResource<Project>(initialProject ? null : `/projects/${segment}`, attempt);
  const project = state.data ?? initialProject;
  const [vote, setVote] = useState<{ slug: string; votes: number; voted: boolean }>();
  const visible = Boolean(project);
  const trackedView = useRef<{ segment: string; sent: Promise<unknown> } | null>(null);

  useEffect(() => {
    if (!visible || trackedView.current?.segment === segment) return;
    const sent = api(`/projects/${segment}/event`, {
      method: "POST", body: JSON.stringify({ kind: "view" }),
    }).catch(() => {});
    trackedView.current = { segment, sent };
  }, [segment, visible]);

  if (!project) {
    return (
      <Page wide title={t("Project")} beforeHeading={<Back href="/projects">{t("All projects")}</Back>}>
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
  const visit = project.website
    ? <a className="button primary" href={project.website} target="_blank" rel="noopener noreferrer" onClick={trackClick}>
      {t("Visit product")} <ArrowUpRightIcon aria-hidden size={17} weight="bold" className={styles.flipRtl} />
    </a>
    : <a className="button primary" href="#comments">{t("Leave a comment")}</a>;
  const onVote = (result: { votes: number; voted: boolean }) => setVote({ slug, ...result });

  return (
    <Page wide title={project.name} description={<span dir="auto">{project.tagline}</span>}
      beforeHeading={<Back href="/projects">{t("All projects")}</Back>}
      icon={<ProjectIcon project={project} size="lg" />}
      label={<><StageChip stage={project.stage} />{project.stage === "open-source" && <OpenSourceBadge />}</>}
      action={<div className={styles.productActions}>
        {visit}
        <Vote key={slug} project={currentProject} variant="wide" onVote={onVote} />
        <ShareProject name={project.name} />
        {project.githubUrl && <a className="button" href={project.githubUrl} target="_blank" rel="noopener noreferrer">
          <GithubLogoIcon size={17} weight="bold" aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
        {project.links?.map((link) => <ProjectLinkButton key={link.url} link={link} />)}
        {owned && <Link className="button" href={`/submit?edit=${segment}`}><PencilSimpleIcon size={17} weight="bold" aria-hidden />{t("Edit product")}</Link>}
      </div>}>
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
              <p className={styles.longText} dir={textDirection(project.description)}>{project.description}</p>
            </section>
            <ProjectEstimates project={project} />
            {project.tags.length > 0 && <section className={styles.projectStack} aria-label={t("Technology stack")}>
              <h2><Code2 size={18} aria-hidden />{t("Technology stack")}</h2>
              <Tags tags={project.tags} />
            </section>}
            {!!project.aiStack?.length && <section className={styles.projectStack} aria-label={t("AI setup")}>
              <h2><Sparkles size={18} aria-hidden />{t("AI setup")}</h2>
              <ProjectSetup value={project.aiStack} />
            </section>}
          </div>
          {!hasProjectEstimates(project) && <ProjectDemo project={project} />}
        </article>
        <aside className={styles.projectSidebar} aria-label={t("Project owners")}>
          <div className={`${styles.panel} ${styles.launchPanel}`}>
            <section>
              <h2 className={styles.projectSideTitle}><UsersThreeIcon size={18} weight="bold" aria-hidden />{t("Project owners")}</h2>
              <ProjectOwners project={project} showBio />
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
          <ProjectBuilders exclude={projectOwners(project).map(({ handle }) => handle)} />
          <Link className={styles.sideCta} href="/submit">
            <PlusIcon size={16} weight="bold" aria-hidden />
            <span><strong>{t("Building something?")}</strong><small>{t("List your project on vhouse")}</small></span>
          </Link>
        </aside>
      </div>
      <ProjectConversation key={slug} slug={slug} session={session.data} owned={owned} />
      <div className={styles.mobileActions}>
        <Vote project={currentProject} variant="wide" onVote={onVote} />
        {visit}
      </div>
    </Page>
  );
}

function ProjectBuilders({ exclude }: { exclude: string[] }) {
  const t = useTranslator();
  const makers = useResource<(Maker & { projectCount: number })[]>("/makers");
  const list = (makers.data ?? []).filter(({ handle, projectCount }) => projectCount > 0 && !exclude.includes(handle)).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className={`${styles.panel} ${styles.sideBuilders}`} aria-labelledby="side-builders-title">
      <h2 id="side-builders-title" className={styles.projectSideTitle}><UsersThreeIcon size={18} weight="bold" aria-hidden />{t("Builders")}</h2>
      <ul>
        {list.map((maker) => (
          <li key={maker.handle}>
            <Link href={`/builders/${maker.handle}`}>
              <MakerAvatar maker={maker} className={styles.avatar} />
              <span><bdi>{maker.name}</bdi><small dir="ltr">@{maker.handle}</small></span>
            </Link>
          </li>
        ))}
      </ul>
      <Link className={styles.sideMore} href="/builders">{t("All builders")}</Link>
    </section>
  );
}

function ProjectConversation({ slug, session, owned }: { slug: string; session?: Maker | null; owned: boolean }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const segment = encodeURIComponent(slug);
  const returnTo = `/projects/${segment}`;
  const posts = useResource<Post[]>(`/posts?projectSlug=${segment}`);
  const [published, setPublished] = useState<Post[]>([]);
  const feed = [...published, ...(posts.data ?? []).filter((post) => !published.some((item) => item.id === post.id))];
  const requests = feed.filter((post) => post.kind === "help" || post.topic === "help");
  const history = feed.filter((post) => post.kind === "update");
  const comments = feed.filter((post) => post.kind === "discussion" && post.topic !== "help");

  function addPost(post: Post) {
    setPublished((current) => [post, ...current]);
  }

  useEffect(() => {
    if (posts.data) openLinkedPost();
  }, [posts.data]);

  function cards(items: Post[]) {
    return <div className={styles.stack}>{items.map((post) => (
      <PostCard key={post.id} post={post} session={session} returnTo={returnTo} projectPage />
    ))}</div>;
  }

  return (
    <>
      <section className={`${styles.projectHistory} ${styles.projectComments}`} aria-labelledby="comments-title" id="comments" tabIndex={-1}>
        <span id="feedback" className={styles.commentsAnchor} aria-hidden="true" />
        <header className={styles.commentsHeading}>
          <h2 id="comments-title"><ChatsCircleIcon size={20} weight="bold" aria-hidden />{t("Comments")}</h2>
          {comments.length > 0 && <small>{formatNumber(comments.length)}</small>}
        </header>
        {comments.length > 0 && cards(comments)}
        {posts.error ? <Status error>{t("Could not load comments.")}</Status> : !posts.data ? <Status>{t("Loading comments…")}</Status> :
          !comments.length && <Status>{t("No comments yet.")}</Status>}
        {session ? <details className={styles.replyDetails}>
          <summary>{t("Leave a comment")}</summary>
          <div className={styles.feedbackEditor}>
            <PostEditor kind="discussion" projectSlug={slug} fixedProject onPublish={addPost} />
          </div>
        </details> : session === null && <Link className="button" href={`/login?next=${encodeURIComponent(`${returnTo}#comments`)}`}>{t("Sign in to comment")}</Link>}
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
