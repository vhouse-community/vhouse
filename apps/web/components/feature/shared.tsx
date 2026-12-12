"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AgentHint } from "./agent-hint";
import { agentTaskForPath, type AgentTask } from "../../lib/agent-tasks";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Check, ChevronUp, MessageCircle, Trophy, ChevronDown, FlaskConical, Hammer, Lightbulb, Radio, TrendingUp, Code2, Gamepad2, Globe, LoaderCircle, Smartphone } from "lucide-react";
import { Popover } from "radix-ui";
import { demoAvatar } from "../../lib/demo-projects";
import { DemoCardStats } from "./project-demo";
import { hasProjectEstimates, ProjectEstimates } from "./project-estimates";
import { api } from "../../lib/api";
import { getProjectLevel } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, projectOwners, stageLabels, type Project } from "../../lib/types";
import { ProjectGallery } from "./project-gallery";
import { TechIcon } from "./tech-icon";
import { CardRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import styles from "./feature.module.css";

export function Page({ title, description, action, label, beforeHeading, artwork, wide, narrow, agentTask: suggestedTask, children }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  label?: ReactNode;
  beforeHeading?: ReactNode;
  artwork?: string;
  wide?: boolean;
  narrow?: boolean;
  agentTask?: AgentTask;
  children: ReactNode;
}) {
  const path = usePathname();
  const agentTask = suggestedTask ?? agentTaskForPath(path);
  return (
    <div className={`shell ${styles.page} ${wide ? styles.widePage : ""} ${narrow ? styles.narrowPage : ""}`}>
      {agentTask && <AgentHint task={agentTask} />}
      {beforeHeading}
      <header className={artwork ? `${styles.heading} ${styles.illustratedHeading}` : styles.heading}>
        <div>
          {label && <div className={styles.headingLabel}>{label}</div>}
          <h1><bdi>{title}</bdi></h1>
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
  const t = useTranslator();
  return <div className={styles.recovery} role="alert">
    <p>{children}</p><button className="button" type="button" onClick={onRetry}>{t("Try again")}</button>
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

export function normalizeSearch(value: string) {
  return value.toLowerCase().replaceAll("ي", "ی").replaceAll("ك", "ک").replace(/[\u200c\s]+/g, " ").trim();
}

export function Tags({ tags, projectHref }: { tags: string[]; projectHref?: string }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const visible = projectHref && tags.length > 3 ? tags.slice(0, 2) : tags;
  return (
    <div id={projectHref ? undefined : "technologies"} className={styles.tags} role="group" aria-label={t("Technologies used")}>
      {visible.map((tag, index) => <span key={`${tag}-${index}`}><TechIcon name={tag} /><bdi>{tag}</bdi></span>)}
      {visible.length < tags.length && <Link href={`${projectHref}#technologies`}>
        <bdi dir="ltr">+{formatNumber(tags.length - visible.length)}</bdi>
        <span className={rankStyles.visuallyHidden}>{t("Technology stack")}</span>
      </Link>}
    </div>
  );
}

export function MakerLink({ maker }: { maker: Project["maker"] }) {
  return <Link className={styles.byline} href={`/builders/${maker.handle}`}><bdi>{maker.name}</bdi></Link>;
}

export function MakerAvatar({ maker, className }: { maker: Project["maker"]; className: string }) {
  const portrait = maker.avatarMimeType
    ? `/api/makers/${encodeURIComponent(maker.handle)}/avatar`
    : demoAvatar(maker.handle);
  const [failed, setFailed] = useState<string>();
  return (
    <span className={className} aria-hidden="true">
      {portrait && portrait !== failed
        ? <Image src={portrait} width={96} height={96} alt="" unoptimized onError={() => setFailed(portrait)} />
        : Array.from(maker.name.trim())[0]}
    </span>
  );
}

export function MakerProfile({ maker, showBio = false }: { maker: Project["maker"]; showBio?: boolean }) {
  return (
    <Link className={styles.projectMaker} href={`/builders/${maker.handle}`}>
      <MakerAvatar maker={maker} className={styles.makerInitial} />
      <span><strong dir="auto">{maker.name}</strong><small dir="ltr">@{maker.handle}</small>
        {showBio && maker.bio && <small dir="auto">{maker.bio}</small>}
      </span>
    </Link>
  );
}

export function ProjectOwners({ project, showBio = false }: { project: Project; showBio?: boolean }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const owners = projectOwners(project);
  if (owners.length === 1) return <MakerProfile maker={owners[0]} showBio={showBio} />;

  const visible = owners.slice(0, 2);
  const remaining = owners.length - visible.length;
  const label = t("Project owners");
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.ownerTrigger}
        aria-label={t("Project owners ({count})", { count: formatNumber(owners.length) })}>
        <span className={styles.ownerStack} aria-hidden="true">
          {visible.map((maker) => <MakerAvatar key={maker.handle} maker={maker} className={styles.makerInitial} />)}
          {remaining > 0 && <bdi dir="ltr" className={styles.ownerOverflow}>+{formatNumber(remaining)}</bdi>}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={styles.ownerPopover} align="start" sideOffset={6} collisionPadding={12} aria-label={label}>
          <strong className={styles.ownerPopoverTitle}>{label}</strong>
          <ul className={styles.projectOwners} role="list">
            {owners.map((maker) => <li key={maker.handle}><MakerProfile maker={maker} showBio={showBio} /></li>)}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function OpenSourceBadge() {
  const t = useTranslator();
  return <span className={styles.openSource}><Code2 size={14} aria-hidden />{t("Open source")}</span>;
}

export function ProjectKindLabel({ project: _project }: { project: Project }) {
  // Project categories and types are temporarily hidden from the interface.
  return null;
}

export function Vote({ project, className, onVote }: {
  project: Project;
  className?: string;
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [savedVote, setResult] = useState<{ votes: number; voted: boolean }>();
  const result = savedVote ?? { votes: project.votes, voted: project.voted };
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (pending) return;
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
    <div className={styles.voteControl}>
      <button
        className={`${styles.vote} ${className ?? ""}`}
        type="button"
        aria-label={t("Vote for {name}, {count} votes", { name: project.name, count: formatNumber(result.votes) })}
        aria-pressed={result.voted}
        aria-busy={pending}
        aria-disabled={pending}
        data-confirmed={savedVote && !pending && !failed || undefined}
        onClick={toggle}
      >
        {pending ? <LoaderCircle aria-hidden size={21} /> : result.voted
          ? <Check aria-hidden size={23} strokeWidth={3} />
          : <ChevronUp aria-hidden size={23} strokeWidth={3.5} />}
        <strong aria-live="polite">{formatNumber(result.votes)}</strong>
      </button>
      {failed && <Status error>{t("Could not record your vote. Try again.")}</Status>}
    </div>
  );
}

const stageIcons = {
  idea: Lightbulb,
  building: Hammer,
  beta: FlaskConical,
  live: Radio,
  growing: TrendingUp,
  "open-source": Code2,
};

export function ProjectCard({ project, rank, hot, weekly, monthlyWinner, headingLevel, onVote }: {
  project: Project;
  rank?: number;
  hot?: boolean;
  weekly?: boolean;
  monthlyWinner?: boolean;
  headingLevel?: 2 | 3;
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const t = useTranslator();
  const [localVote, setLocalVote] = useState<{ votes: number; voted: boolean }>();
  const current = localVote ? { ...project, ...localVote } : project;
  const href = `/projects/${project.slug}`;
  const StageIcon = stageIcons[project.stage];
  const Title = (headingLevel ?? (weekly ? 3 : 2)) === 3 ? "h3" : "h2";

  return (
    <article className={`${styles.card} ${rankStyles.rankedCard}`}
      data-level={getProjectLevel(current.votes).level} data-hot={hot || undefined} data-kind={project.kind ?? undefined}
      data-stage={project.stage} data-monthly-winner={monthlyWinner || undefined}>
      <ProjectGallery project={project} coverLabel={weekly ? t("View {name}", { name: project.name }) : project.name} />
      <div className={styles.cardContent}>
        <div className={styles.cardHeading}>
          <div>
            <Link href={href}><Title dir="auto">{project.name}</Title></Link>
            <p dir="auto">{project.tagline}</p>
          </div>
          <Vote project={current} onVote={onVote ?? setLocalVote} />
        </div>
        {hasProjectEstimates(project) ? <ProjectEstimates project={project} compact /> : <DemoCardStats project={project} />}
        <div className={styles.cardSignals}>
          <span className={styles.stage}><StageIcon size={14} aria-hidden />{t(stageLabels[project.stage])}</span>
          {monthlyWinner && <span className={rankStyles.monthlyMark} title={t("Most votes among projects launched this month")}>
            <Trophy size={14} aria-hidden /><bdi dir="ltr">#1</bdi><small>{t("Top this month")}</small>
          </span>}
          <CardRank votes={current.votes} rank={rank} hot={hot && !monthlyWinner} weekly={weekly} />
        </div>
        {project.tags.length > 0 && <Tags tags={project.tags} projectHref={href} />}
        <div className={styles.cardFooter}>
          <ProjectOwners project={project} />
          {project.website ? <a className={styles.cardAction} href={project.website} target="_blank" rel="noopener noreferrer"
            aria-label={t("Visit {name} website", { name: project.name })}>
            {t("Visit website")} <ArrowUpRight size={17} aria-hidden />
          </a> : <Link className={styles.cardAction} href={`${href}#comments`}>{t("Leave a comment")} <MessageCircle size={17} aria-hidden /></Link>}
        </div>
      </div>
    </article>
  );
}
