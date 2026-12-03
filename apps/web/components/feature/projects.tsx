"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Github } from "lucide-react";
import { api } from "../../lib/api";
import { compareProjectRank, getProjectLevel, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { categoryLabels, formatNumber, projectKindLabels, stageLabels, type Maker, type Post, type Project } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { LevelCrest } from "../ranking/level-crest";
import { LevelProgress, ProjectRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import { ProjectDemo, ProjectGallery } from "./project-demo";
import { PostEditor } from "./forms";
import { openLinkedPost, PostCard } from "./post-card";
import { LoadError, Back, formatDate, isApiStatus, MakerProfile, normalizeSearch, OpenSourceBadge, Page, ProjectCard, ProjectKindLabel, Status, Tags, useResource, Vote } from "./shared";
import styles from "./feature.module.css";

export function Projects({ initialQuery, initialStage, initialKind }: { initialQuery: string; initialStage: string; initialKind: string }) {
  const [attempt, setAttempt] = useState(0);
  const projects = useResource<Project[]>("/projects", attempt);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [stage, setStage] = useState(initialStage);
  const [kind, setKind] = useState(initialKind);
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
      const text = normalizeSearch([project.name, project.tagline, project.maker.name, ...project.tags].join(" "));
      return (!category || project.category === category) && (!stage || project.stage === stage)
        && (!kind || project.kind === kind) && text.includes(search);
    }).sort(sort === "votes" ? compareProjectRank : (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [rankedProjects, query, category, kind, sort, stage]);

  return (
    <Page wide artwork="/sections/projects.webp" title="Explore products" description="Discover projects by Iranian makers and share your feedback." action={<Link href="/submit" className="button primary">List a product</Link>}>
      <div className={styles.toolbar}>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Product name, maker, or technology" aria-label="Search products" />
        <FilterSelect label="Category" value={category} onChange={setCategory}
          options={[["", "All categories"], ...Object.entries(categoryLabels)]} />
        <FilterSelect label="Project type" value={kind} onChange={setKind}
          options={[["", "All types"], ...Object.entries(projectKindLabels)]} />
        <FilterSelect label="Development stage" value={stage} onChange={setStage}
          options={[["", "All stages"], ...Object.entries(stageLabels)]} />
        <FilterSelect label="Sort projects" value={sort} onChange={setSort}
          options={[["recent", "Newest"], ["votes", "Most votes"]]} />
      </div>
      {projects.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>Could not load projects.</LoadError> : !projects.data ? <Status>Loading projects…</Status> : filtered.length ? (
        <>
          <p className={styles.resultCount} aria-live="polite">{formatNumber(filtered.length)} {filtered.length === 1 ? "product" : "products"}</p>
          <div className={styles.cards}>{filtered.map((project) => (
            <ProjectCard key={project.slug} project={project} rank={ranks.get(project.slug)} hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug}
              onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
          ))}</div>
        </>
      ) : !rankedProjects.length ? <div className={styles.recovery}><Status>No products yet. Share your idea or be the first to launch.</Status><Link className="button primary" href="/submit">List a product</Link></div> : <div className={styles.recovery}><Status>No projects match these filters.</Status><button type="button" className="button" onClick={() => { setQuery(""); setCategory(""); setKind(""); setStage(""); }}>Clear filters</button></div>}
    </Page>
  );
}

export function ProjectDetail({ slug, initialProject }: { slug: string; initialProject?: Project | null }) {
  const segment = encodeURIComponent(slug);
  const session = useResource<Maker | null>("/auth/me");
  const state = useResource<Project>(initialProject ? null : `/projects/${segment}`);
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
      <Page wide title="Project" beforeHeading={<Back href="/projects">All projects</Back>}>
        {state.error ? <Status error>{isApiStatus(state.error, 404) ? "Project not found." : "Could not load this project. Refresh the page."}</Status> : <Status>Loading project…</Status>}
      </Page>
    );
  }

  const owned = session.data?.handle === project.maker.handle;
  const currentProject = vote?.slug === project.slug ? { ...project, ...vote } : project;
  const { level } = getProjectLevel(currentProject.votes);

  return (
    <Page wide title={project.name} description={<span dir="auto">{project.tagline}</span>}
      beforeHeading={<Back href="/projects">All projects</Back>}
      label={<><ProjectKindLabel project={project} />
        {project.stage === "open-source" && <OpenSourceBadge />}</>}
      action={<div className={styles.productActions}>
        <Vote key={slug} project={currentProject} onVote={(result) => setVote({ slug, ...result })} />
        {project.website ? <a className="button primary" href={project.website} target="_blank" rel="noopener noreferrer" onClick={() => {
          void (trackedView.current?.sent ?? Promise.resolve()).then(() =>
            api(`/projects/${segment}/event`, { method: "POST", body: JSON.stringify({ kind: "click" }), keepalive: true }),
          ).catch(() => {});
        }}>
          Visit product <ArrowUpRight aria-hidden size={17} />
        </a> : <a className="button primary" href="#feedback">Give feedback on this idea</a>}
        {owned && <Link className="button" href={`/submit?edit=${segment}`}>Edit product</Link>}
        {project.githubUrl && <a className="button" href={project.githubUrl} target="_blank" rel="noopener noreferrer">
          <Github size={15} aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
      </div>}>
      <nav className={styles.productNav} aria-label="Project sections">
        <a href="#overview">Overview</a>
        <a href="#feedback">Feedback</a>
        <a href="#build-log">Build updates</a>
      </nav>
      <div className={styles.detail} id="overview">
        <article className={styles.productOverview}>
          <ProjectGallery key={project.slug} project={project} />
          <div className={styles.productDescription}>
            <h2>{project.kind === "game" ? "About the game" : "About the product"}</h2>
            <p className={styles.longText} dir="auto">{project.description}</p>
            {project.tags.length > 0 && <Tags tags={project.tags} />}
          </div>
          <ProjectDemo project={project} />
        </article>
        <aside className={styles.panel}>
          <h2>Launch details</h2>
          <dl className={styles.launchFacts}>
            <div><dt>Category</dt><dd>{categoryLabels[project.category]}</dd></div>
            <div><dt>Stage</dt><dd>{stageLabels[project.stage]}</dd></div>
            <div><dt>Launch date</dt><dd><time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time></dd></div>
          </dl>
          <MakerProfile maker={project.maker} showBio />
          <div className={rankStyles.detailLevel} data-level={level}>
            <LevelCrest key={`${project.slug}:${level}`} category={project.category} level={level} compact />
            <ProjectRank votes={currentProject.votes} />
            <LevelProgress votes={currentProject.votes} />
          </div>
        </aside>
      </div>
      <ProjectConversation key={slug} slug={slug} session={session.data} owned={owned} />
    </Page>
  );
}

function ProjectConversation({ slug, session, owned }: { slug: string; session?: Maker | null; owned: boolean }) {
  const segment = encodeURIComponent(slug);
  const returnTo = `/projects/${segment}`;
  const posts = useResource<Post[]>(`/posts?projectSlug=${segment}`);
  const [published, setPublished] = useState<Post[]>([]);
  const feed = [...published, ...(posts.data ?? []).filter((post) => !published.some((item) => item.id === post.id))];
  const requests = feed.filter((post) => post.kind === "help" || post.topic === "help");
  const history = feed.filter((post) => post.kind === "update");
  const feedback = feed.filter((post) => post.kind === "discussion" && post.topic !== "help");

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
      <section className={styles.projectHistory} aria-labelledby="feedback-title" id="feedback">
        <h2 className={styles.subheading} id="feedback-title">Project feedback {posts.data && <small className={styles.sectionCount}>{formatNumber(feedback.length)}</small>}</h2>
        {feedback.length > 0 && cards(feedback)}
        {posts.error ? <Status error>Could not load feedback.</Status> : !posts.data ? <Status>Loading feedback…</Status> :
          !feedback.length && <Status>No feedback yet.</Status>}
        {session ? <details className={styles.replyDetails}>
          <summary>Leave feedback</summary>
          <div className={styles.feedbackEditor}>
            <PostEditor kind="discussion" projectSlug={slug} onPublish={addPost} />
          </div>
        </details> : session === null && <Link className="button" href={`/login?next=${encodeURIComponent(`${returnTo}#feedback`)}`}>Sign in to leave feedback</Link>}
      </section>
      {(owned || requests.length > 0) && <section className={styles.projectHistory} aria-labelledby="project-help-title">
        <h2 className={styles.subheading} id="project-help-title">Collaboration requests <small className={styles.sectionCount}>{formatNumber(requests.length)}</small></h2>
        {requests.length > 0 && cards(requests)}
        {owned && <details className={styles.replyDetails}>
          <summary>Add a help request</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="help" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>}
      <section className={styles.projectHistory} aria-labelledby="build-log-title" id="build-log">
        <h2 className={styles.subheading} id="build-log-title">Build log {posts.data && <small className={styles.sectionCount}>{formatNumber(history.length)}</small>}</h2>
        {posts.error ? <Status error>Could not load updates.</Status> : !posts.data ? <Status>Loading updates…</Status> :
          history.length ? cards(history) : <Status>No updates for this project yet.</Status>}
        {owned && <details className={styles.replyDetails}>
          <summary>Add a build update</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="update" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>
    </>
  );
}
