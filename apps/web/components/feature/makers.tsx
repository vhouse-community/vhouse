"use client";

import Link from "next/link";
import { useState } from "react";
import { postTopicLabels, type Maker, type MakerPageData, type PostKind } from "../../lib/types";
import { Back, formatDate, isApiStatus, normalizeSearch, MakerAvatar, Page, ProjectCard, Status, useResource } from "./shared";
import styles from "./feature.module.css";

function MakerName({ maker }: { maker: Maker }) {
  return (
    <div className={styles.makerName}>
      <MakerAvatar maker={maker} className={styles.avatar} />
      <div>
        <h2 dir="auto">{maker.name}</h2>
        <span className={styles.handle}>@{maker.handle}</span>
      </div>
    </div>
  );
}

export function Makers() {
  const { data, error } = useResource<Maker[]>("/makers");
  const [query, setQuery] = useState("");
  const search = normalizeSearch(query);
  const makers = data?.filter((maker) => normalizeSearch(`${maker.name} ${maker.handle}`).includes(search));

  return (
    <Page title="Meet the makers" description="Meet the people behind the projects and follow their work.">
      <div className={styles.toolbar}>
        <input type="search" placeholder="Maker name or username" aria-label="Search makers" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {error ? <Status error>Could not load makers. Refresh the page.</Status> : !makers ? <Status>Loading makers…</Status> : makers.length ? (
        <div className={styles.cards}>{makers.map((maker) => (
          <article key={maker.handle} className={styles.row}>
            <Link href={`/makers/${maker.handle}`}><MakerName maker={maker} /></Link>
            {maker.bio && <p dir="auto">{maker.bio}</p>}
          </article>
        ))}</div>
      ) : <Status>No makers match that search.</Status>}
    </Page>
  );
}

const postLabels: Record<PostKind, string> = {
  discussion: "Discussions and feedback",
  help: "Help requests",
  update: "Build updates",
};

export function MakerDetail({ handle, initialMaker }: { handle: string; initialMaker?: MakerPageData | null }) {
  const { data, error } = useResource<MakerPageData>(initialMaker ? null : `/makers/${encodeURIComponent(handle)}`);
  const maker = data ?? initialMaker;
  const session = useResource<Maker | null>("/auth/me");
  const ownProfile = session.data?.handle === handle;
  const posts = maker?.posts ?? [];
  return (
    <Page title={maker?.name ?? "Maker"} description={maker && <span className={styles.makerName}><MakerAvatar maker={maker} className={styles.avatar} /><span className={styles.handle}>@{maker.handle}</span></span>}>
      <Back href="/makers">All makers</Back>
      {error ? <Status error>{isApiStatus(error, 404) ? "Maker not found." : "Could not load this maker."}</Status> : !maker ? <Status>Loading profile…</Status> : (
        <>
          {maker.bio && <p className={styles.longText} dir="auto">{maker.bio}</p>}
          {ownProfile && <div className={styles.actions}>
            <Link className="button primary" href="/submit">List a product</Link>
            <Link className="button" href="/community#compose">Start a discussion</Link>
            <Link className="button" href="/dashboard/profile">Edit profile</Link>
          </div>}
          <h2 className={styles.subheading}>Projects</h2>
          {maker.projects.length ? <div className={styles.cards}>{maker.projects.map((project) => <ProjectCard key={project.slug} project={project} />)}</div> : <Status>This maker hasn't published any projects yet.</Status>}
          <section className={styles.projectHistory} aria-labelledby="maker-content-title">
            <h2 id="maker-content-title" className={styles.subheading}>Posts</h2>
            {posts.length ? <div className={styles.stack}>{posts.map((post) => (
                <article key={post.id} className={styles.row}>
                  <div className={styles.meta}>{post.topic ? postTopicLabels[post.topic] : postLabels[post.kind]} · <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time></div>
                  <h3><Link className={styles.textLink} href={`/community/posts/${encodeURIComponent(post.id)}`} dir="auto">{post.title}</Link></h3>
                  {post.project && <p dir="auto">{post.project.name}</p>}
                  <p className={styles.postExcerpt} dir="auto">{post.body}</p>
                </article>
            ))}</div> : <Status>This maker hasn't published any posts yet.</Status>}
          </section>
        </>
      )}
    </Page>
  );
}
