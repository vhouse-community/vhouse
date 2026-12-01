"use client";

import Link from "next/link";
import { useState } from "react";
import type { Maker, Project } from "../../lib/types";
import { Back, isApiStatus, normalizeSearch, MakerAvatar, Page, ProjectCard, Status, useResource } from "./shared";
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
    <Page title="آدم‌های پشت محصول" description="سازنده‌ها رو بشناس و پروژه‌هاشون رو دنبال کن.">
      <div className={styles.toolbar}>
        <input type="search" placeholder="نام سازنده یا نام کاربری" aria-label="جست‌وجوی سازنده‌ها" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {error ? <Status error>دریافت سازنده‌ها ممکن نبود. صفحه رو تازه کن.</Status> : !makers ? <Status>در حال بارگیری سازنده‌ها…</Status> : makers.length ? (
        <div className={styles.cards}>{makers.map((maker) => (
          <article key={maker.handle} className={styles.row}>
            <Link href={`/makers/${maker.handle}`}><MakerName maker={maker} /></Link>
            {maker.bio && <p dir="auto">{maker.bio}</p>}
          </article>
        ))}</div>
      ) : <Status>سازنده‌ای با این نام پیدا نشد.</Status>}
    </Page>
  );
}

type MakerProfile = Maker & { projects: Project[] };

export function MakerDetail({ handle, initialMaker }: { handle: string; initialMaker?: MakerProfile | null }) {
  const { data, error } = useResource<MakerProfile>(initialMaker ? null : `/makers/${encodeURIComponent(handle)}`);
  const maker = data ?? initialMaker;
  return (
    <Page title={maker?.name ?? "سازنده"} description={maker && <span className={styles.makerName}><MakerAvatar maker={maker} className={styles.avatar} /><span className={styles.handle}>@{maker.handle}</span></span>}>
      <Back href="/makers">همه سازنده‌ها</Back>
      {error ? <Status error>{isApiStatus(error, 404) ? "این سازنده پیدا نشد." : "دریافت اطلاعات سازنده ممکن نبود."}</Status> : !maker ? <Status>در حال بارگیری پروفایل…</Status> : (
        <>
          {maker.bio && <p className={styles.longText} dir="auto">{maker.bio}</p>}
          <h2 className={styles.subheading}>پروژه‌ها</h2>
          {maker.projects.length ? <div className={styles.cards}>{maker.projects.map((project) => <ProjectCard key={project.slug} project={project} />)}</div> : <Status>این سازنده هنوز پروژه‌ای منتشر نکرده.</Status>}
        </>
      )}
    </Page>
  );
}
