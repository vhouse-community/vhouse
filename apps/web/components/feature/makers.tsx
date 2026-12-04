"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import { ArrowUpRight, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { availabilityLabels, postTopicLabels, type Maker, type MakerPageData, type PostKind } from "../../lib/types";
import { LoadError, Back, isApiStatus, normalizeSearch, MakerAvatar, ProjectCard, Status, useResource } from "./shared";
import { ProjectGrid } from "./project-grid";
import { FilterSelect } from "../ui/select";
import featureStyles from "./feature.module.css";
import { Social } from "../hub/hub";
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
  const makers = data?.filter((maker) => normalizeSearch(`${maker.name} ${maker.handle} ${maker.bio} ${maker.skills ?? ""} ${maker.lookingFor ?? ""}`).includes(search) && (!availability || maker.availability === availability));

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
              <Link className={styles.makerCard} href={`/makers/${maker.handle}`} aria-labelledby={`maker-${maker.handle}`}>
                <div className={styles.cardIdentity}>
                  <MakerAvatar maker={maker} className={`${featureStyles.avatar} ${styles.cardAvatar}`} />
                  <div>
                    <h2 id={`maker-${maker.handle}`} dir="auto">{maker.name}</h2>
                    <span className={styles.handle} dir="ltr">@{maker.handle}</span>
                  </div>
                  <ArrowUpRight className={styles.cardArrow} size={18} aria-hidden />
                </div>
                {maker.bio && <p className={styles.cardBio} dir="auto">{maker.bio}</p>}
                <CollaborationDetails maker={maker} />
                <div className={styles.cardCounts}>
                  <span>{formatNumber(maker.projectCount)} {t(maker.projectCount === 1 ? "project" : "projects")}</span>
                  <span>{formatNumber(maker.postCount)} {t(maker.postCount === 1 ? "post" : "posts")}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className={featureStyles.recovery}><Status>{search || availability ? t("No builders match these filters.") : t("No builder profiles yet.")}</Status>{search || availability ? <button className="button" onClick={() => { setQuery(""); setAvailability(""); }}>{t("Clear filters")}</button> : <Link className="button primary" href="/register">{t("Join the community")}</Link>}</div>}
    </div>
  );
}

function CollaborationDetails({ maker, showContact = false }: { maker: Maker; showContact?: boolean }) {
  const t = useTranslator();
  const available = maker.availability && maker.availability !== "not_looking";
  return <div className={featureStyles.collaborationDetails}>
    {available && <span className={featureStyles.availabilityBadge}>{t(availabilityLabels[maker.availability!])}</span>}
    {maker.skills && <p dir="auto"><strong>{t("Skills & interests:")} </strong>{maker.skills}</p>}
    {showContact && maker.contactUrl && <a className="button" href={maker.contactUrl} target="_blank" rel="noopener noreferrer">{t("Connect with")} {maker.name} ↗</a>}
  </div>;
}

const postLabels: Record<PostKind, string> = {
  discussion: "Discussions and feedback",
  help: "Help requests",
  update: "Build updates",
};

export function MakerDetail({ handle, initialMaker }: { handle: string; initialMaker?: MakerPageData | null }) {
  const { formatDate } = useFormats();
  const t = useTranslator();
  const [votes, setVotes] = useState<Record<string, { votes: number; voted: boolean }>>({});
  const { data, error } = useResource<MakerPageData>(initialMaker ? null : `/makers/${encodeURIComponent(handle)}`);
  const maker = data ?? initialMaker;
  const session = useResource<Maker | null>("/auth/me");
  const ownProfile = session.data?.handle === handle;
  const posts = maker?.posts ?? [];

  return (
    <div className={`shell ${styles.page}`}>
      <Back href="/makers">{t("All builders")}</Back>
      <header className={styles.profileHeader}>
        <div className={styles.profileIdentity}>
          {maker && <MakerAvatar maker={maker} className={`${featureStyles.avatar} ${styles.profileAvatar}`} />}
          <div>
            <h1 className={styles.title} dir="auto">{maker?.name ?? t("Builder")}</h1>
            {maker && <span className={styles.handle} dir="ltr">@{maker.handle}</span>}
          </div>
        </div>
        {maker?.bio && <p className={styles.profileBio} dir="auto">{maker.bio}</p>}
        {maker && <CollaborationDetails maker={maker} showContact />}
        {maker?.lookingFor && <section className={featureStyles.collaborationNeed} aria-label={t("Collaboration needs")}><h2>{t("Let's build together")}</h2><p dir="auto">{maker.lookingFor}</p></section>}
        {ownProfile && maker && (
          <div className={styles.profileActions}>
            <Link className="button" href="/dashboard/profile">{t("Edit profile")}</Link>
            <Link className="button" href="/community#compose">{t("Start a discussion")}</Link>
            <Link className="button primary" href="/submit">{t("List a product")}</Link>
          </div>
        )}
      </header>
      {maker && <Social handle={handle}/>}
      {error ? <Status error>{isApiStatus(error, 404) ? t("Builder not found.") : t("Could not load this builder.")}</Status> : !maker ? <LoadingIndicator label={t("Loading profile…")} /> : (
        <div className={styles.profileContent}>
          <section aria-labelledby="maker-projects-title">
            <h2 id="maker-projects-title" className={styles.sectionTitle}>{t("Projects")}</h2>
            {maker.projects.length ? (
              <ProjectGrid key={handle} projects={maker.projects} renderCard={(project) => (
                <ProjectCard project={{ ...project, ...votes[project.slug] }} headingLevel={3}
                  onVote={(result) => setVotes((last) => ({ ...last, [project.slug]: result }))} />
              )} />
            ) : <Status>{t("This builder hasn't published any projects yet.")}</Status>}
          </section>
          <section aria-labelledby="maker-posts-title">
            <h2 id="maker-posts-title" className={styles.sectionTitle}>{t("Posts")}</h2>
            {posts.length ? <div className={styles.posts}>{posts.map((post) => (
              <article key={post.id} className={styles.post}>
                <div className={styles.postMeta}>
                  <span>{t(post.topic ? postTopicLabels[post.topic] : postLabels[post.kind])}</span>
                  <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                </div>
                <h3 dir="auto"><Link href={`/community/posts/${encodeURIComponent(post.id)}`}>{post.title}</Link></h3>
                {post.project && <p className={styles.postProject} dir="auto">{post.project.name}</p>}
                <p className={featureStyles.postExcerpt} dir="auto">{post.body}</p>
              </article>
            ))}</div> : <Status>{t("This builder hasn't published any posts yet.")}</Status>}
          </section>
        </div>
      )}
    </div>
  );
}
