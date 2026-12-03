"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Code2, Gamepad2, Globe, Smartphone } from "lucide-react";
import { demoAvatar } from "../../lib/demo-projects";
import { DemoCardStats } from "./project-demo";
import { PiArrowFatUp, PiArrowFatUpFill } from "react-icons/pi";
import { api } from "../../lib/api";
import { getProjectLevel, voteNumber } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, stageLabels, type Project } from "../../lib/types";
import { ProjectPreview } from "../home/project-preview";
import { TechIcon } from "./tech-icon";
import { ProjectRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import styles from "./feature.module.css";

export function Page({ title, description, action, label, beforeHeading, artwork, wide, children }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  label?: ReactNode;
  beforeHeading?: ReactNode;
  artwork?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`shell ${styles.page} ${wide ? styles.widePage : ""}`}>
      {beforeHeading}
      <header className={artwork ? `${styles.heading} ${styles.illustratedHeading}` : styles.heading}>
        <div>
          {label && <div className={styles.headingLabel}>{label}</div>}
          <h1 dir="auto">{title}</h1>
          {description && <p>{description}</p>}
          {artwork && action && <div className={styles.illustratedAction}>{action}</div>}
        </div>
        {artwork ? (
          <Image className={styles.headingArtwork} src={artwork} alt="" width={900} height={600} loading="eager" unoptimized />
        ) : action}
      </header>
      {children}
    </div>
  );
}

export function Status({ error, children }: { error?: boolean; children: ReactNode }) {
  return <p role={error ? "alert" : "status"} className={error ? styles.error : styles.empty}>{children}</p>;
}

export function LoadError({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return <div className={styles.recovery} role="alert">
    <p>{children}</p><button className="button" type="button" onClick={onRetry}>Try again</button>
  </div>;
}

export function Back({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className={styles.back}><ArrowLeft aria-hidden size={16} />{children}</Link>;
}

export function useResource<T>(path: string | null, attempt = 0): { data?: T; error?: unknown } {
  const [state, setState] = useState<{ path: string; attempt: number; data?: T; error?: unknown }>();
  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setState({ path, attempt, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ path, attempt, error });
      },
    );
    return () => controller.abort();
  }, [path, attempt]);
  return state?.path === path && state.attempt === attempt ? state : {};
}

export function isApiStatus(error: unknown, status: number) {
  return typeof error === "object" && error !== null && "status" in error && error.status === status;
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Tehran",
  }).format(new Date(value));
}

export function normalizeSearch(value: string) {
  return value.toLowerCase().replaceAll("ي", "ی").replaceAll("ك", "ک").replace(/[\u200c\s]+/g, " ").trim();
}

export function Tags({ tags }: { tags: string[] }) {
  return <div className={styles.tags} role="group" aria-label="Technologies used">{tags.map((tag, index) => <span key={`${tag}-${index}`}><TechIcon name={tag} /><bdi>{tag}</bdi></span>)}</div>;
}

export function MakerLink({ maker }: { maker: Project["maker"] }) {
  return <Link className={styles.byline} href={`/makers/${maker.handle}`}>{maker.name}</Link>;
}

export function MakerAvatar({ maker, className }: { maker: Project["maker"]; className: string }) {
  const portrait = demoAvatar(maker.handle);
  return (
    <span className={className} aria-hidden="true">
      {portrait ? <Image src={portrait} width={96} height={96} alt="" unoptimized /> : Array.from(maker.name.trim())[0]}
    </span>
  );
}

export function MakerProfile({ maker, showBio = false }: { maker: Project["maker"]; showBio?: boolean }) {
  return (
    <Link className={styles.projectMaker} href={`/makers/${maker.handle}`}>
      <MakerAvatar maker={maker} className={styles.makerInitial} />
      <span><strong dir="auto">{maker.name}</strong><small dir="ltr">@{maker.handle}</small>
        {showBio && maker.bio && <small dir="auto">{maker.bio}</small>}
      </span>
    </Link>
  );
}

export function OpenSourceBadge() {
  return <span className={styles.openSource}><Code2 size={14} aria-hidden />Open source</span>;
}

export function ProjectKindLabel({ project }: { project: Project }) {
  const Icon = project.kind === "game" ? Gamepad2 : project.kind === "mobile" ? Smartphone : Globe;
  return <span className={styles.projectKind} data-kind={project.kind ?? undefined}>
    <Icon size={14} aria-hidden="true" /> {project.kind ? projectKindLabels[project.kind] : categoryLabels[project.category]}
  </span>;
}

export function ProjectArt({ project, describe = false }: { project: Project; describe?: boolean }) {
  return <div className={styles.art}><ProjectPreview project={project} describe={describe} /></div>;
}

export function Vote({ project, className, onVote }: {
  project: Project;
  className?: string;
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const [savedVote, setResult] = useState<{ votes: number; voted: boolean }>();
  const result = savedVote ?? { votes: project.votes, voted: project.voted };
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    setPending(true);
    setFailed(false);
    try {
      const updated = await api<typeof result>(`/projects/${project.slug}/vote`, {
        method: "POST",
        body: JSON.stringify({ voted: !result.voted }),
      });
      setResult(updated);
      onVote?.(updated);
    } catch (error) {
      if (isApiStatus(error, 401)) {
        window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      } else {
        setFailed(true);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button className={`${styles.vote} ${className ?? ""}`} type="button" aria-label={`Vote for ${project.name}, ${voteNumber(result.votes)} votes`} aria-pressed={result.voted} disabled={pending} onClick={toggle}>
        {result.voted ? <PiArrowFatUpFill aria-hidden size={18} /> : <PiArrowFatUp aria-hidden size={18} />}
        <span><strong aria-live="polite">{voteNumber(result.votes)}</strong><small>votes</small></span>
      </button>
      {failed && <Status error>Could not record your vote. Try again.</Status>}
    </div>
  );
}

export function ProjectCard({ project, rank, hot, weekly, monthlyWinner, headingLevel, onVote }: {
  project: Project;
  rank?: number;
  hot?: boolean;
  weekly?: boolean;
  monthlyWinner?: boolean;
  headingLevel?: 2 | 3;
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const [localVote, setLocalVote] = useState<{ votes: number; voted: boolean }>();
  const current = localVote ? { ...project, ...localVote } : project;
  const href = `/projects/${project.slug}`;
  const Title = (headingLevel ?? (weekly ? 3 : 2)) === 3 ? "h3" : "h2";

  return (
    <article className={`${styles.card} ${rankStyles.rankedCard}`}
      data-level={getProjectLevel(current.votes).level} data-hot={hot || undefined} data-kind={project.kind ?? undefined}
      data-monthly-winner={monthlyWinner || undefined}>
      <div className={styles.cover}>
        <Link href={href} aria-label={weekly ? `View ${project.name}` : project.name}>
          <ProjectArt project={project} />
        </Link>
      </div>
      <div className={styles.cardContent}>
        <div className={styles.cardMetadata}>
          <ProjectKindLabel project={project} />
          {project.stage === "open-source" ? <OpenSourceBadge /> : <span className={styles.stage}>{stageLabels[project.stage]}</span>}
          {monthlyWinner && <span className={rankStyles.monthlyMark} title="Most votes among projects launched this month">
            <bdi dir="ltr">#1</bdi><small>Top this month</small>
          </span>}
        </div>
        <ProjectRank votes={current.votes} rank={rank} hot={hot} weekly={weekly} />
        <div className={styles.cardHeading}>
          <div>
            <Link href={href}><Title dir="auto">{project.name}</Title></Link>
            <p dir="auto">{project.tagline}</p>
          </div>
          <Vote project={current} onVote={onVote ?? setLocalVote} />
        </div>
        {project.tags.length > 0 && <Tags tags={project.tags} />}
        <DemoCardStats project={project} />
        <div className={styles.cardFooter}>
          <MakerProfile maker={project.maker} />
          {project.website ? <a href={project.website} target="_blank" rel="noopener noreferrer"
            aria-label={`Website ${project.name}`}>
            <Globe size={15} aria-hidden /> Website <ArrowUpRight size={13} aria-hidden />
          </a> : <Link href={`${href}#feedback`}>Give feedback <ArrowUpRight size={13} aria-hidden /></Link>}
        </div>
      </div>
    </article>
  );
}
