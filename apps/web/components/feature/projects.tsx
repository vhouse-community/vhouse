"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpLeft, Github } from "lucide-react";
import { api } from "../../lib/api";
import { compareProjectRank, getProjectLevel, hotProjects, monthlyLeader, rankProjects } from "../../lib/project-ranking";
import { categoryLabels, fa, projectKindLabels, stageLabels, type Maker, type Post, type Project } from "../../lib/types";
import { FilterSelect } from "../ui/select";
import { LevelCrest } from "../ranking/level-crest";
import { LevelProgress, ProjectRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import { ProjectDemo, ProjectGallery } from "./project-demo";
import { PostEditor } from "./forms";
import { openLinkedPost, PostCard } from "./post-card";
import { Back, formatDate, isApiStatus, MakerProfile, normalizeSearch, OpenSourceBadge, Page, ProjectCard, ProjectKindLabel, Status, Tags, useResource, Vote } from "./shared";
import styles from "./feature.module.css";

export function Projects({ initialQuery, initialStage, initialKind }: { initialQuery: string; initialStage: string; initialKind: string }) {
  const projects = useResource<Project[]>("/projects");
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
    <Page wide artwork="/sections/projects.webp" title="کشف محصولات" description="پروژه‌های سازنده‌های ایرانی رو پیدا کن و بهشون بازخورد بده." action={<Link href="/submit" className="button primary">معرفی محصول</Link>}>
      <div className={styles.toolbar}>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="نام محصول، سازنده یا فناوری" aria-label="جست‌وجوی محصولات" />
        <FilterSelect label="دسته‌بندی" value={category} onChange={setCategory}
          options={[["", "همه دسته‌ها"], ...Object.entries(categoryLabels)]} />
        <FilterSelect label="نوع پروژه" value={kind} onChange={setKind}
          options={[["", "همه نوع‌ها"], ...Object.entries(projectKindLabels)]} />
        <FilterSelect label="مرحله توسعه" value={stage} onChange={setStage}
          options={[["", "همه مراحل"], ...Object.entries(stageLabels)]} />
        <FilterSelect label="ترتیب پروژه‌ها" value={sort} onChange={setSort}
          options={[["recent", "تازه‌ترین‌ها"], ["votes", "بیشترین رأی"]]} />
      </div>
      {projects.error ? <Status error>دریافت پروژه‌ها ممکن نبود. صفحه رو تازه کن.</Status> : !projects.data ? <Status>در حال بارگیری پروژه‌ها…</Status> : filtered.length ? (
        <>
          <p className={styles.resultCount} aria-live="polite">{fa(filtered.length)} پروژه</p>
          <div className={styles.cards}>{filtered.map((project) => (
            <ProjectCard key={project.slug} project={project} rank={ranks.get(project.slug)} hot={hotSlugs.has(project.slug)} monthlyWinner={winner?.slug === project.slug}
              onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
          ))}</div>
        </>
      ) : <Status>پروژه‌ای با این گزینه‌ها پیدا نشد.</Status>}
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
      <Page wide title="پروژه" beforeHeading={<Back href="/projects">همه پروژه‌ها</Back>}>
        {state.error ? <Status error>{isApiStatus(state.error, 404) ? "این پروژه پیدا نشد." : "دریافت پروژه ممکن نبود. صفحه رو تازه کن."}</Status> : <Status>در حال بارگیری پروژه…</Status>}
      </Page>
    );
  }

  const owned = session.data?.handle === project.maker.handle;
  const currentProject = vote?.slug === project.slug ? { ...project, ...vote } : project;
  const { level } = getProjectLevel(currentProject.votes);

  return (
    <Page wide title={project.name} description={<span dir="auto">{project.tagline}</span>}
      beforeHeading={<Back href="/projects">همه پروژه‌ها</Back>}
      label={<><ProjectKindLabel project={project} />
        {project.stage === "open-source" && <OpenSourceBadge />}</>}
      action={<div className={styles.productActions}>
        <Vote key={slug} project={currentProject} onVote={(result) => setVote({ slug, ...result })} />
        <a className="button primary" href={project.website} target="_blank" rel="noopener noreferrer" onClick={() => {
          void (trackedView.current?.sent ?? Promise.resolve()).then(() =>
            api(`/projects/${segment}/event`, { method: "POST", body: JSON.stringify({ kind: "click" }), keepalive: true }),
          ).catch(() => {});
        }}>
          دیدن محصول <ArrowUpLeft aria-hidden size={17} />
        </a>
        {owned && <Link className="button" href={`/submit?edit=${segment}`}>ویرایش محصول</Link>}
        {project.githubUrl && <a className="button" href={project.githubUrl} target="_blank" rel="noopener noreferrer">
          <Github size={15} aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
      </div>}>
      <nav className={styles.productNav} aria-label="بخش‌های پروژه">
        <a href="#overview">معرفی</a>
        <a href="#feedback">بازخوردها</a>
        <a href="#build-log">گزارش پیشرفت</a>
      </nav>
      <div className={styles.detail} id="overview">
        <article className={styles.productOverview}>
          <ProjectGallery key={project.slug} project={project} />
          <div className={styles.productDescription}>
            <h2>{project.kind === "game" ? "درباره بازی" : "درباره محصول"}</h2>
            <p className={styles.longText} dir="auto">{project.description}</p>
            {project.tags.length > 0 && <Tags tags={project.tags} />}
          </div>
          <ProjectDemo project={project} />
        </article>
        <aside className={styles.panel}>
          <h2>اطلاعات انتشار</h2>
          <dl className={styles.launchFacts}>
            <div><dt>دسته‌بندی</dt><dd>{categoryLabels[project.category]}</dd></div>
            <div><dt>مرحله</dt><dd>{stageLabels[project.stage]}</dd></div>
            <div><dt>تاریخ انتشار</dt><dd><time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time></dd></div>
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
  const requests = feed.filter((post) => post.kind === "help");
  const history = feed.filter((post) => post.kind === "update");
  const feedback = feed.filter((post) => post.kind === "discussion");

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
        <h2 className={styles.subheading} id="feedback-title">بازخورد پروژه {posts.data && <small className={styles.sectionCount}>{fa(feedback.length)}</small>}</h2>
        {feedback.length > 0 && cards(feedback)}
        {posts.error ? <Status error>دریافت بازخوردها ممکن نبود.</Status> : !posts.data ? <Status>در حال بارگیری بازخوردها…</Status> :
          !feedback.length && <Status>هنوز بازخوردی ثبت نشده.</Status>}
        {session ? <details className={styles.replyDetails}>
          <summary>بازخورد بنویس</summary>
          <div className={styles.feedbackEditor}>
            <PostEditor kind="discussion" projectSlug={slug} onPublish={addPost} />
          </div>
        </details> : session === null && <Link className="button" href={`/login?next=${encodeURIComponent(`${returnTo}#feedback`)}`}>برای ثبت بازخورد وارد شو</Link>}
      </section>
      {(owned || requests.length > 0) && <section className={styles.projectHistory} aria-labelledby="project-help-title">
        <h2 className={styles.subheading} id="project-help-title">درخواست‌های همکاری <small className={styles.sectionCount}>{fa(requests.length)}</small></h2>
        {requests.length > 0 && cards(requests)}
        {owned && <details className={styles.replyDetails}>
          <summary>درخواست کمک اضافه کن</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="help" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>}
      <section className={styles.projectHistory} aria-labelledby="build-log-title" id="build-log">
        <h2 className={styles.subheading} id="build-log-title">از ایده تا انتشار {posts.data && <small className={styles.sectionCount}>{fa(history.length)}</small>}</h2>
        {posts.error ? <Status error>دریافت گزارش‌ها ممکن نبود.</Status> : !posts.data ? <Status>در حال بارگیری گزارش‌ها…</Status> :
          history.length ? cards(history) : <Status>هنوز گزارشی برای این پروژه منتشر نشده.</Status>}
        {owned && <details className={styles.replyDetails}>
          <summary>گزارش پیشرفت اضافه کن</summary>
          <div className={styles.feedbackEditor}><PostEditor kind="update" projectSlug={slug} fixedProject onPublish={addPost} /></div>
        </details>}
      </section>
    </>
  );
}
