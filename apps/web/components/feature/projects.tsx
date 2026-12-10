"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, ClipboardList, Code2, Github, History, LayoutGrid, MessageSquare, Milestone, Sparkles, UsersRound, Wallet } from "lucide-react";
import { api } from "../../lib/api";
import { compareProjectRank, getProjectLevel, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { textDirection } from "../../lib/text-direction";
import { projectOwners, stageLabels, type Maker, type Post, type Project } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { LevelCrest } from "../ranking/level-crest";
import { LevelProgress, ProjectRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import { ProjectDemo } from "./project-demo";
import { hasProjectEstimates, ProjectEstimates } from "./project-estimates";
import { ProjectGallery } from "./project-gallery";
import { ProjectGrid } from "./project-grid";
import { PostEditor } from "./forms";
import { AiStackList } from "./ai-stack";
import { openLinkedPost, PostCard } from "./post-card";
import { LoadError, Back, isApiStatus, ProjectOwners, normalizeSearch, OpenSourceBadge, Page, ProjectCard, Status, Tags, useResource, Vote } from "./shared";
import styles from "./feature.module.css";

export function Projects({ initialQuery, initialStage }: { initialQuery: string; initialStage: string }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const projects = useResource<Project[]>("/projects", attempt);
  const [query, setQuery] = useState(initialQuery);
  const [stage, setStage] = useState(initialStage);
  const [sort, setSort] = useState("recent");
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
    <Page wide artwork="/sections/projects-v2.webp" title={t("Products")} description={t("Discover projects by Iranian builders and share your feedback.")} action={<Link href="/submit" className="button primary">{t("List a product")}</Link>}>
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
      ) : !rankedProjects.length ? <div className={styles.recovery}><Status>{t("No products yet. Share your idea or be the first to launch.")}</Status><Link className="button primary" href="/submit">{t("List a product")}</Link></div> : <div className={styles.recovery}><Status>{t("No projects match these filters.")}</Status><button type="button" className="button" onClick={() => { setQuery(""); setStage(""); setSort("recent"); }}>{t("Clear filters")}</button></div>}
    </Page>
  );
}

export function ProjectDetail({ slug, initialProject }: { slug: string; initialProject?: Project | null }) {
  const { formatDate } = useFormats();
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

  return (
    <Page wide title={project.name} description={<span dir="auto">{project.tagline}</span>}
      beforeHeading={<Back href="/projects">{t("All projects")}</Back>}
      label={project.stage === "open-source" ? <OpenSourceBadge /> : undefined}
      action={<div className={styles.productActions}>
        {project.website ? <a className="button primary" href={project.website} target="_blank" rel="noopener noreferrer" onClick={() => {
          void (trackedView.current?.sent ?? Promise.resolve()).then(() =>
            api(`/projects/${segment}/event`, { method: "POST", body: JSON.stringify({ kind: "click" }), keepalive: true }),
          ).catch(() => {});
        }}>
          {t("Visit product")} <ArrowUpRight aria-hidden size={17} />
        </a> : <a className="button primary" href="#comments">{t("Leave a comment")}</a>}
        <Vote key={slug} project={currentProject} onVote={(result) => setVote({ slug, ...result })} />
        {owned && <Link className="button" href={`/submit?edit=${segment}`}>{t("Edit product")}</Link>}
        {project.githubUrl && <a className="button" href={project.githubUrl} target="_blank" rel="noopener noreferrer">
          <Github size={15} aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
      </div>}>
      <nav className={styles.productNav} aria-label={t("Project sections")}>
        <a href="#overview"><LayoutGrid size={17} aria-hidden />{t("Overview")}</a>
        <a href="#comments"><MessageSquare size={17} aria-hidden />{t("Comments")}</a>
        <a href="#build-log"><History size={17} aria-hidden />{t("Build updates")}</a>
      </nav>
      <div className={styles.detail} id="overview" tabIndex={-1}>
        <article className={styles.productOverview}>
          <ProjectGallery key={project.slug} project={project} />
          <div className={styles.productNarrative}>
            <ProjectEstimates project={project} />
            <section className={styles.productDescription}>
              <h2>{t("About the project")}</h2>
              <p className={styles.longText} dir={textDirection(project.description)}>{project.description}</p>
            </section>
            {(project.tags.length > 0 || !!project.aiStack?.length) && <section className={styles.projectStack} aria-label={t("Technology stack")}>
              <h2><Code2 size={18} aria-hidden />{t("Technology stack")}</h2>
              {project.tags.length > 0 && <Tags tags={project.tags} />}
              {!!project.aiStack?.length && <div className={styles.projectAi}>
                <h3><Sparkles size={15} aria-hidden />{t("AI models and agent harnesses")}</h3>
                <AiStackList items={project.aiStack} label={t("Models and agent harnesses")} />
              </div>}
            </section>}
          </div>
          {!hasProjectEstimates(project) && <ProjectDemo project={project} />}
        </article>
        <aside className={styles.projectSidebar} aria-label={t("Launch details")}>
          <section className={rankStyles.detailLevel} data-level={level} aria-label={t("Project level")}>
            <div className={rankStyles.levelSummary}>
              <h2>{t("Project level")}</h2>
              <ProjectRank votes={currentProject.votes} />
            </div>
            <LevelCrest key={`${project.slug}:${level}`} category={project.category} level={level} compact />
            <LevelProgress votes={currentProject.votes} />
          </section>
          <div className={`${styles.panel} ${styles.launchPanel}`}>
            <section>
              <h2 className={styles.projectSideTitle}><UsersRound size={18} aria-hidden />{t("Project owners")}</h2>
              <ProjectOwners project={project} showBio />
            </section>
            <section>
              <h2 className={styles.projectSideTitle}><ClipboardList size={18} aria-hidden />{t("Launch details")}</h2>
              <dl className={styles.launchFacts}>
                <div><dt><Milestone size={15} aria-hidden />{t("Stage")}</dt><dd>{t(stageLabels[project.stage])}</dd></div>
                <div><dt><CalendarDays size={15} aria-hidden />{t("Launch date")}</dt><dd><time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time></dd></div>
                <div><dt><Wallet size={15} aria-hidden />{t("Business model")}</dt><dd>{t(project.businessModel ?? "free")}</dd></div>
              </dl>
            </section>
          </div>
        </aside>
      </div>
      <ProjectConversation key={slug} slug={slug} session={session.data} owned={owned} />
    </Page>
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
          <h2 id="comments-title"><MessageSquare size={20} aria-hidden />{t("Comments")}</h2>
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
