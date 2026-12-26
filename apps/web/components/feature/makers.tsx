"use client";

import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import { ArrowUpRight, FolderOpen, Handshake, Layers, MessageSquare, Pencil, Search, Sparkles, UserRound } from "lucide-react";
import Link from "../ui/locale-link";
import { useState } from "react";
import { availabilityLabels, postTopicLabels, type Maker, type MakerPageData, type PostKind } from "../../lib/types";
import { compareProjectRank } from "../../lib/project-ranking";
import { textDirection } from "../../lib/text-direction";
import { LoadError, Back, isApiStatus, normalizeSearch, MakerAvatar, ProjectCard, Status, useResource } from "./shared";
import { ProjectGrid } from "./project-grid";
import { AiStackList } from "./ai-stack";
import { FilterSelect } from "../ui/select";
import featureStyles from "./feature.module.css";
import { ProfileSocial } from "./profile-social";
import styles from "./makers.module.css";

interface DirectoryMaker extends Maker {
  projectCount: number;
  postCount: number;
}

export function Makers() {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useResource<DirectoryMaker[]>("/makers", attempt);
  const [availability, setAvailability] = useState("");
  const [query, setQuery] = useState("");
  const search = normalizeSearch(query);
  const makers = data?.filter((maker) => maker.projectCount > 0 && normalizeSearch(`${maker.name} ${maker.handle} ${maker.bio} ${maker.skills ?? ""} ${maker.lookingFor ?? ""}`).includes(search) && (!availability || maker.availability === availability));

  return (
    <div className={`shell ${styles.page}`}>
      <header className={styles.directoryHeader}>
        <div>
          <h1 className={styles.title}>{t("Meet the builders")}</h1>
          <p>{t("Find the people behind the projects and see what they’re building.")}</p>
        </div>
        <div className={styles.search}>
          <Search size={18} aria-hidden />
          <input type="search" placeholder={t("Name, skill, or collaboration need")} aria-label={t("Search builders")} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </header>
      <div className={featureStyles.toolbar}>
        <FilterSelect label={t("Filter by collaboration status")} value={availability} onChange={setAvailability} options={[["", t("All collaboration statuses")], ...Object.entries(availabilityLabels).map(([key, text]) => [key, t(text)] as const)]} />
      </div>
      {makers && <p className={featureStyles.discoveryCount} role="status">{t(makers.length === 1 ? "{count} builder found" : "{count} builders found", { count: formatNumber(makers.length) })}</p>}
      {error ? <LoadError onRetry={() => setAttempt(value => value + 1)}>{t("Could not load builders.")}</LoadError> : !makers ? <LoadingIndicator label={t("Loading builders…")} /> : makers.length ? (
        <ul className={styles.directory}>
          {makers.map((maker) => (
            <li key={maker.handle}>
              <Link className={styles.makerCard} href={`/builders/${maker.handle}`} aria-labelledby={`maker-${maker.handle}`}>
                <div className={styles.cardIdentity}>
                  <MakerAvatar maker={maker} className={`${featureStyles.avatar} ${styles.cardAvatar}`} />
                  <div>
                    <h2 id={`maker-${maker.handle}`} dir="auto">{maker.name}</h2>
                    <span className={styles.handle} dir="ltr">@{maker.handle}</span>
                  </div>
                  <ArrowUpRight className={styles.cardArrow} size={18} aria-hidden />
                </div>
                {maker.bio && <p className={styles.cardBio} dir={textDirection(maker.bio)}>{maker.bio}</p>}
                <CollaborationDetails maker={maker} />
                <div className={styles.cardCounts}>
                  <span>{formatNumber(maker.projectCount)} {t(maker.projectCount === 1 ? "project" : "projects")}</span>
                  <span>{formatNumber(maker.postCount)} {t(maker.postCount === 1 ? "post" : "posts")}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className={featureStyles.recovery}><Status>{search || availability ? t("No builders match these filters.") : t("No builders with projects yet.")}</Status>{search || availability ? <button className="button" onClick={() => { setQuery(""); setAvailability(""); }}>{t("Clear filters")}</button> : <Link className="button primary" href="/login">{t("Join the community")}</Link>}</div>}
    </div>
  );
}

function CollaborationDetails({ maker }: { maker: Maker }) {
  const t = useTranslator();
  const available = maker.availability && maker.availability !== "not_looking";
  return <div className={featureStyles.collaborationDetails}>
    {available && <span className={featureStyles.availabilityBadge}>{t(availabilityLabels[maker.availability!])}</span>}
    {maker.skills && <p dir="auto"><strong>{t("Skills & interests:")} </strong>{maker.skills}</p>}
  </div>;
}

const postLabels: Record<PostKind, string> = {
  discussion: "Discussions and feedback",
  help: "Help requests",
  update: "Build updates",
};

export function MakerDetail({ handle, initialMaker }: { handle: string; initialMaker?: MakerPageData | null }) {
  const { formatDate, formatNumber } = useFormats();
  const t = useTranslator();
  const locale = useLocale();
  const [attempt, setAttempt] = useState(0);
  const [votes, setVotes] = useState<Record<string, { votes: number; voted: boolean }>>({});
  const { data, error } = useResource<MakerPageData>(initialMaker ? null : `/makers/${encodeURIComponent(handle)}?locale=${locale}`, attempt);
  const maker = data ?? initialMaker;
  const session = useResource<Maker | null>("/auth/me");
  const ownProfile = session.data?.handle === handle;

  if (!maker) {
    return (
      <div className={`shell ${styles.page}`}>
        <Back href="/builders">{t("All builders")}</Back>
        <h1 className={styles.title}>{t("Builder")}</h1>
        {isApiStatus(error, 404) ? <Status error>{t("Builder not found.")}</Status>
          : error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load this builder.")}</LoadError>
          : <LoadingIndicator label={t("Loading profile…")} />}
      </div>
    );
  }

  const { posts } = maker;
  const projects = maker.projects.map((project) => ({ ...project, ...votes[project.slug] })).sort(compareProjectRank);
  const skills = [...new Set(maker.skills?.split(/[,،\n]+/).map((skill) => skill.trim()).filter(Boolean))];
  const available = maker.availability && maker.availability !== "not_looking" ? maker.availability : null;
  const hasCollaboration = skills.length > 0 || Boolean(maker.lookingFor?.trim());
  const aiStack = maker.aiStack ?? [];
  const hasAbout = hasCollaboration || aiStack.length > 0;
  const hasContent = projects.length > 0 || posts.length > 0 || hasAbout;

  return (
    <div className={`shell ${styles.page}`}>
      <Back href="/builders">{t("All builders")}</Back>
      <header className={styles.profileHeader} data-collaboration={hasCollaboration || undefined}>
        <div className={styles.profileIntro}>
          <div className={styles.profileIdentity}>
            <MakerAvatar maker={maker} className={`${featureStyles.avatar} ${styles.profileAvatar}`} />
            <div>
              <h1 className={styles.title} dir="auto">{maker.name}</h1>
              <bdi className={styles.handle} dir="ltr">@{maker.handle}</bdi>
            </div>
          </div>
          {available && <span className={featureStyles.availabilityBadge}>{t(availabilityLabels[available])}</span>}
          {maker.bio && <p className={styles.profileBio} dir={textDirection(maker.bio)}>{maker.bio}</p>}
          <ProfileSocial handle={handle} viewer={session.data} contactUrl={maker.contactUrl} socialLinks={maker.socialLinks}
            ownActions={ownProfile && <>
              <Link className="button primary" href="/profile/edit"><Pencil size={16} aria-hidden />{t("Edit profile")}</Link>
              <Link className="button" href="/submit">{t("List a product")}</Link>
            </>} />
        </div>
      </header>
      {hasContent ? (
        <>
          <nav className={styles.profileSections} aria-label={t("Profile sections")}>
            {projects.length > 0 && <a href="#maker-projects"><FolderOpen size={17} aria-hidden />{t("Projects")} <bdi>{formatNumber(projects.length)}</bdi></a>}
            {posts.length > 0 && <a href="#maker-posts"><MessageSquare size={17} aria-hidden />{t("Posts")} <bdi>{formatNumber(posts.length)}</bdi></a>}
            {hasAbout && <a href="#maker-about"><UserRound size={17} aria-hidden />{t("About the builder")}</a>}
          </nav>
          <div className={styles.profileContent} data-two-sections={projects.length > 0 && (posts.length > 0 || hasAbout) || undefined}>
            {projects.length > 0 && <section id="maker-projects" aria-labelledby="maker-projects-title" tabIndex={-1}>
              <h2 id="maker-projects-title" className={styles.sectionTitle}>{t("Projects")}</h2>
              <ProjectGrid key={handle} projects={projects} renderCard={(project) => (
                <ProjectCard project={project} headingLevel={3}
                  onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
              )} />
            </section>}
            {(posts.length > 0 || hasAbout) && <div className={styles.profileAside}>
              {posts.length > 0 && <section id="maker-posts" aria-labelledby="maker-posts-title" tabIndex={-1}>
                <h2 id="maker-posts-title" className={styles.sectionTitle}>{t("Posts")}</h2>
                <div className={styles.posts}>{posts.map((post) => (
                  <article key={post.id} className={styles.post}>
                    <div className={styles.postMeta}>
                      <span>{t(post.topic ? postTopicLabels[post.topic] : postLabels[post.kind])}</span>
                      <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                    </div>
                    <h3 dir="auto"><Link href={`/community/posts/${encodeURIComponent(post.id)}`}>{post.title}</Link></h3>
                    {post.project && <p className={styles.postProject} dir="auto">{post.project.name}</p>}
                    <p className={featureStyles.postExcerpt} dir="auto">{post.body}</p>
                  </article>
                ))}</div>
              </section>}
              {hasAbout && <section id="maker-about" className={styles.profileAbout} aria-labelledby="maker-about-title" tabIndex={-1}>
                <h2 id="maker-about-title" className={styles.sectionTitle}><UserRound size={18} aria-hidden />{t("About the builder")}</h2>
                {skills.length > 0 && <div>
                  <h3><Layers size={15} aria-hidden />{t("Skills and interests")}</h3>
                  <ul className={styles.skills} role="list">
                    {skills.map((skill) => <li key={skill}><bdi>{skill}</bdi></li>)}
                  </ul>
                </div>}
                {maker.lookingFor?.trim() && <div>
                  <h3><Handshake size={15} aria-hidden />{t("Let's build together")}</h3>
                  <p dir={textDirection(maker.lookingFor)}>{maker.lookingFor}</p>
                </div>}
                {aiStack.length > 0 && <div>
                  <h3><Sparkles size={15} aria-hidden />{t("AI stack")}</h3>
                  <AiStackList items={aiStack} label={t("Models and agent harnesses")} />
                </div>}
              </section>}
            </div>}
          </div>
        </>
      ) : <div className={styles.profileEmpty}><Status>{t("No projects or posts yet.")}</Status></div>}
    </div>
  );
}
