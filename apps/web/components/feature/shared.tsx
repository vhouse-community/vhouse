"use client";

import { track } from "../../lib/product-events";

import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import Image from "next/image";
import { usePathname } from "../../lib/locale-navigation";
import { AgentHint } from "./agent-hint";
import { localePath } from "../../lib/locale-path";
import { agentTaskForPath, type AgentTask } from "../../lib/agent-tasks";
import Link from "../ui/locale-link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, Code2 } from "lucide-react";
import { ArrowFatUpIcon, ArrowUpRightIcon, ChatCircleIcon, CircleNotchIcon, FlaskIcon, GitBranchIcon, HammerIcon, LightbulbIcon, RocketLaunchIcon, TrendUpIcon, TrophyIcon, type Icon } from "@phosphor-icons/react";
import { Popover } from "radix-ui";
import { demoAvatar } from "../../lib/demo-projects";
import { api } from "../../lib/api";
import { getProjectLevel } from "../../lib/project-ranking";
import { categoryLabels, projectKindLabels, projectOwners, stageLabels, type Project } from "../../lib/types";
import { ProjectActions } from "./project-actions";
import { ProjectGallery } from "./project-gallery";
import { ProjectIcon } from "./project-icon";
import { TechIcon } from "./tech-icon";
import { CardRank } from "../ranking/project-rank";
import rankStyles from "../ranking/ranking.module.css";
import styles from "./feature.module.css";

export function Page({ title, description, action, label, beforeHeading, icon, artwork, wide, narrow, compact, agentTask: suggestedTask, children }: {
  title: string;
  icon?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  label?: ReactNode;
  beforeHeading?: ReactNode;
  artwork?: string;
  wide?: boolean;
  narrow?: boolean;
  /** Null hides the agent hint. */
  agentTask?: AgentTask | null;
  /** A short title bar on top; the artwork, action and agent hint close the page after its content. */
  compact?: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const agentTask = suggestedTask === undefined ? agentTaskForPath(path) : suggestedTask;
  if (compact) return (
    <div className={`shell ${styles.page} ${styles.compactPage} ${wide ? styles.widePage : ""} ${narrow ? styles.narrowPage : ""}`}>
      {beforeHeading}
      <header className={styles.compactHeading}>
        {icon}
        <div>
          {label && <div className={styles.headingLabel}>{label}</div>}
          <h1><bdi>{title}</bdi></h1>
          {description && <p>{description}</p>}
        </div>
      </header>
      {children}
      {(artwork || action || agentTask) && (
        <footer className={styles.pageClosing}>
          {artwork && <Image className={styles.closingArtwork} src={artwork} alt="" width={900} height={600} loading="lazy" unoptimized />}
          {action && <div className={styles.closingAction}>{action}</div>}
          {agentTask && <AgentHint task={agentTask} />}
        </footer>
      )}
    </div>
  );
  return (
    <div className={`shell ${styles.page} ${wide ? styles.widePage : ""} ${narrow ? styles.narrowPage : ""}`}>
      {agentTask && <AgentHint task={agentTask} />}
      {beforeHeading}
      <header className={artwork ? `${styles.heading} ${styles.illustratedHeading}` : styles.heading}>
        <div className={icon ? styles.headingIdentity : undefined}>
          {icon}
          <div>
            {label && <div className={styles.headingLabel}>{label}</div>}
            <h1><bdi>{title}</bdi></h1>
            {description && <p>{description}</p>}
          </div>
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

export function useResource<T>(path: string | null, attempt = 0, initial?: T): { data?: T; error?: unknown } {
  const [state, setState] = useState<{ path: string; attempt: number; data?: T; error?: unknown } | undefined>(() => path && initial !== undefined ? { path, attempt, data: initial } : undefined);
  const seededPath = useRef(initial === undefined ? null : path);
  useEffect(() => {
    if (path === seededPath.current && attempt === 0) return;
    seededPath.current = null;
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

export function Vote({ project, className, variant, onVote, surface }: {
  project: Project;
  className?: string;
  variant?: "compact" | "wide";
  surface?: "explore" | "detail" | "card";
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const locale = useLocale();
  const base = `${project.votes}:${project.voted}`;
  const [saved, setSaved] = useState<{ votes: number; voted: boolean; base: string }>();
  // Props that changed after this vote (another vote control on the page) take over.
  const savedVote = saved && (saved.base === base || `${saved.votes}:${saved.voted}` === base) ? saved : undefined;
  const result = savedVote ?? { votes: project.votes, voted: project.voted };
  const setResult = (next: { votes: number; voted: boolean }) => setSaved({ ...next, base });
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
      if (updated.voted) track("project_vote", { project_id: project.slug, surface });
      setResult(updated);
      onVote?.(updated);
    } catch (error) {
      if (isApiStatus(error, 401)) {
        window.location.assign(`${localePath("/login", locale)}?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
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
        data-variant={variant}
        type="button"
        aria-label={t("Vote for {name}, {count} votes", { name: project.name, count: formatNumber(result.votes) })}
        aria-pressed={result.voted}
        aria-busy={pending}
        aria-disabled={pending}
        data-confirmed={savedVote && !pending && !failed || undefined}
        onClick={toggle}
      >
        {pending ? <CircleNotchIcon aria-hidden size={20} weight="bold" />
          : <ArrowFatUpIcon aria-hidden size={20} weight={result.voted ? "fill" : "bold"} />}
        <strong aria-live="polite">{formatNumber(result.votes)}</strong>
        {variant === "wide" && <span>{result.voted ? t("Upvoted") : t("Upvote")}</span>}
      </button>
      {failed && <Status error>{t("Could not record your vote. Try again.")}</Status>}
    </div>
  );
}

export const stageIcons: Record<Project["stage"], Icon> = {
  idea: LightbulbIcon,
  building: HammerIcon,
  beta: FlaskIcon,
  live: RocketLaunchIcon,
  growing: TrendUpIcon,
  "open-source": GitBranchIcon,
};

export function StageChip({ stage }: { stage: Project["stage"] }) {
  const t = useTranslator();
  const StageIcon = stageIcons[stage];
  return <span className={styles.stageChip} data-stage={stage}><StageIcon size={14} weight="bold" aria-hidden />{t(stageLabels[stage])}</span>;
}

export function ProjectCard({ project, rank, hot, weekly, monthlyWinner, headingLevel, onVote }: {
  project: Project;
  rank?: number;
  hot?: boolean;
  weekly?: boolean;
  monthlyWinner?: boolean;
  headingLevel?: 2 | 3 | 4;
  onVote?: (result: { votes: number; voted: boolean }) => void;
}) {
  const t = useTranslator();
  const [localVote, setLocalVote] = useState<{ votes: number; voted: boolean }>();
  const current = localVote ? { ...project, ...localVote } : project;
  const href = `/projects/${project.slug}`;
  const Title = `h${headingLevel ?? (weekly ? 3 : 2)}` as "h2" | "h3" | "h4";

  return (
    <article className={`${styles.card} ${rankStyles.rankedCard}`}
      data-level={getProjectLevel(current.votes).level} data-hot={hot || undefined} data-kind={project.kind ?? undefined}
      data-stage={project.stage} data-monthly-winner={monthlyWinner || undefined}>
      <ProjectGallery project={project} coverLabel={weekly ? t("View {name}", { name: project.name }) : project.name} />
      <div className={styles.cardContent}>
        <div className={styles.cardHeading}>
          <ProjectIcon project={project} />
          <div>
            <Link href={href} className={styles.cardLink}><Title dir="auto">{project.name}</Title></Link>
            <p dir="auto">{project.tagline}</p>
          </div>
          <Vote project={current} variant="compact" onVote={onVote ?? setLocalVote} />
        </div>
        <div className={styles.cardSignals}>
          <StageChip stage={project.stage} />
          {monthlyWinner && <span className={rankStyles.monthlyMark} title={t("Most votes among projects launched this month")}>
            <TrophyIcon size={14} weight="fill" aria-hidden /><bdi dir="ltr">#1</bdi><small>{t("Top this month")}</small>
          </span>}
          <span className={styles.cardLevel}><CardRank votes={current.votes} rank={rank} hot={hot && !monthlyWinner} weekly={weekly} /></span>
        </div>
        {project.tags.length > 0 && <Tags tags={project.tags} projectHref={href} />}
        <ProjectActions project={current} surface="card" />
        <div className={styles.cardFooter}>
          <ProjectOwners project={project} />
          <Link href={href} className={styles.cardDetails}>{t("View project")}</Link>
          {project.website ? <a className={styles.cardAction} href={project.website} onClick={() => track("project_website_click", { project_id: project.slug, surface: "card" })} target="_blank" rel="noopener noreferrer"
            aria-label={t("Visit {name} website", { name: project.name })} title={t("Visit website")}>
            <ArrowUpRightIcon size={18} weight="bold" aria-hidden />
          </a> : <Link className={styles.cardAction} href={`${href}#comments`} aria-label={t("Leave a comment")} title={t("Leave a comment")}>
            <ChatCircleIcon size={18} weight="bold" aria-hidden />
          </Link>}
        </div>
      </div>
    </article>
  );
}
