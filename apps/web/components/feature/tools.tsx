"use client";

import { FilterSelect } from "../ui/select";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import {
  ArrowUpRight, Bookmark, BookmarkCheck, Bot, Building2, Check, ChevronLeft, ChevronRight, Code, Eye,
  CircleOff, GitPullRequest, GraduationCap, Heart, Image as ImageIcon, Music, PenLine, Puzzle, Scale, Search, SlidersHorizontal,
  Sparkles, Star, Terminal, Trophy, Video, Wrench, X, type LucideIcon,
} from "lucide-react";
import Link from "../ui/locale-link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../../lib/api";
import { track } from "../../lib/product-events";
import { IranReviewDetails } from "./iran-directory";
import { textDirection } from "../../lib/text-direction";
import {
  iranAccessLabels, iranAnswers, iranFields, toolCategories, toolFlags, toolPricing, toolSorts, toolTags, toolsPath,
  type IranAccessStatus, type IranAnswer, type Tool, type ToolCategory, type ToolCompareItem,
  type ToolCompareResult, type ToolDeal, type ToolFacet, type ToolFeatureRef, type ToolFlag,
  type ToolPricing, type ToolSaveResult, type ToolSort, type ToolSummary, type ToolTag,
  type ToolVoteResult, type ToolsMeta, type ToolsPage, type ToolViewer,
} from "../../lib/tools";
import { type Maker } from "../../lib/types";
import { Back, isApiStatus, LoadError, Status, useResource } from "./shared";
import { Logo } from "../ai-directory/logo";
import { DirectoryNav } from "../ai-directory/nav";
import { otherToolGroup, toolGroupId, toolGroups } from "../../lib/tool-groups";
import type { DirectoryOverview } from "../../lib/ai-directory";
import feature from "./feature.module.css";
import styles from "./tools.module.css";

type IranField = (typeof iranFields)[number][0];

const categoryIcons: Record<ToolCategory, LucideIcon> = {
  ide: Code,
  ide_plugin: Puzzle,
  cli: Terminal,
  app_builder: Sparkles,
  agent: Bot,
  code_review: GitPullRequest,
  other: Wrench,
};
const categoryKeys = Object.keys(toolCategories) as ToolCategory[];
const tagKeys = Object.keys(toolTags) as ToolTag[];
const pricingKeys = Object.keys(toolPricing) as ToolPricing[];
const sortKeys = Object.keys(toolSorts) as ToolSort[];
const flagKeys = Object.keys(toolFlags) as ToolFlag[];
const iranKeys = Object.keys(iranAnswers) as IranAnswer[];
const compareLimit = 4;

const toolHref = (slug: string) => `/tools/${encodeURIComponent(slug)}`;
const featureHref = (slug: string) => `/tools?feature=${encodeURIComponent(slug)}`;
const categoryHref = (slug: string) => `/tools?category=${encodeURIComponent(slug)}`;

function categoryIcon(category: string): LucideIcon {
  const known = categoryIcons[category as ToolCategory];
  if (known) return known;
  if (/image|photo|svg|art|design|background|inpaint|outpaint|denoise|upscal|styl|thumbnail|visual/.test(category)) return ImageIcon;
  if (/video|clip|lip|avatar|dubb|realism/.test(category)) return Video;
  if (/music|audio|voice|sound|song|tts|stt|speech|transcri|podcast/.test(category)) return Music;
  if (/writ|copy|rewrite|doc|email|translate|content|slides|pdf|newsletter|story|citation/.test(category)) return PenLine;
  if (/teach|education|course|fitness|medical|legal/.test(category)) return GraduationCap;
  if (/agent|assistant|chat|bot|companion|research|search|memory/.test(category)) return Bot;
  if (/code|ide|cli|sql|api|mcp|automat|qa|cyber|dev|integration/.test(category)) return Code;
  if (/business|market|sales|finance|account|ads|social|seo|e-commerce|hr|support|recruit/.test(category)) return Building2;
  return Wrench;
}

function ToolMark({ tool, large = false }: {
  tool: Pick<ToolSummary, "name" | "slug" | "companySlug" | "company">;
  large?: boolean;
}) {
  return <Logo company={tool.companySlug ?? tool.company} slug={tool.slug} name={tool.name} size={large ? "large" : "medium"} />;
}

function CategoryLabel({ tool, linked = false }: {
  tool: Pick<ToolSummary, "category" | "categoryLabel">;
  linked?: boolean;
}) {
  const t = useTranslator();
  const Icon = categoryIcon(tool.category);
  const label = tool.categoryLabel || toolCategories[tool.category as ToolCategory] || tool.category;
  const content = <><Icon size={15} aria-hidden />{t(label)}</>;
  return linked
    ? <Link className={styles.category} href={categoryHref(tool.category)} data-category={tool.category}>{content}</Link>
    : <span className={styles.category} data-category={tool.category}>{content}</span>;
}

function pricingKey(pricing: string) {
  return (toolPricing as Record<string, string>)[pricing] ?? pricing;
}

function PricingBadge({ pricing }: { pricing: string }) {
  const t = useTranslator();
  return <span className={styles.pricing} data-pricing={pricing}>{t(pricingKey(pricing))}</span>;
}

function FeatureChips({ features, max = 4, linked = true }: {
  features: ToolFeatureRef[];
  max?: number;
  linked?: boolean;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  if (!features.length) return null;
  const visible = features.slice(0, max);
  const rest = features.length - visible.length;
  return (
    <ul className={styles.features} aria-label={t("Tasks")}>
      {visible.map((item) => (
        <li key={item.slug}>
          {linked
            ? <Link href={featureHref(item.slug)}>{t(item.name)}</Link>
            : <span>{t(item.name)}</span>}
        </li>
      ))}
      {rest > 0 && <li className={styles.moreFeatures}>{t("+{count} more", { count: formatNumber(rest) })}</li>}
    </ul>
  );
}

function FlagBadges({ tool }: { tool: ToolSummary }) {
  const t = useTranslator();
  const flags = flagKeys.filter((flag) => tool[flag]);
  if (!flags.length) return null;
  return (
    <ul className={styles.badges} aria-label={t("Capabilities")}>
      {flags.map((flag) => <li key={flag} className={styles.flagBadge}>{t(toolFlags[flag])}</li>)}
    </ul>
  );
}

// Website access uses editorial evidence. Payment and language keep their existing fields.
function IranBadges({ tool }: { tool: ToolSummary }) {
  const t = useTranslator();
  const confirmed = iranFields.filter(([field]) => field !== "worksFromIran" && tool[field] === "yes");
  return (
    <ul className={styles.iranBadges} aria-label={t("Access from Iran")}>
      <li>{t(iranAccessLabels[tool.iranAccess?.status ?? "unknown"])}</li>
      {confirmed.map(([field, label]) => <li key={field}><Check size={13} aria-hidden />{t(label)}</li>)}
    </ul>
  );
}

function Rating({ rating, count }: { rating: number | null; count: number }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  if (rating === null || rating === undefined) return null;
  const label = count > 0
    ? t("Rated {rating} from {count} ratings", { rating: formatNumber(rating), count: formatNumber(count) })
    : t("Rated {rating}", { rating: formatNumber(rating) });
  return (
    <span className={styles.stat} aria-label={label} title={label}>
      <Star size={14} aria-hidden className={styles.star} />
      <strong>{formatNumber(rating)}</strong>
      {count > 0 && <span className={styles.statMuted}>({formatNumber(count)})</span>}
    </span>
  );
}

function ViewCount({ count }: { count: number }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const label = t("{count} views", { count: formatNumber(count) });
  return <span className={styles.stat} aria-label={label} title={label}><Eye size={14} aria-hidden />{formatNumber(count)}</span>;
}

function UsedBy({ count }: { count: number }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  if (count === 0) return <span className={styles.usedBy}>{t("Not used by any project yet")}</span>;
  return (
    <span className={styles.usedBy}>
      {count === 1 ? t("Used by 1 project") : t("Used by {count} projects", { count: formatNumber(count) })}
    </span>
  );
}

function ToolVote({ tool, session, onVote, showLabel = false }: {
  tool: Pick<ToolSummary, "slug" | "name" | "votes" | "voted">;
  session: Maker | null | undefined;
  onVote: (result: ToolVoteResult) => void;
  showLabel?: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const login = `/login?next=${encodeURIComponent(toolHref(tool.slug))}`;
  const contents = <>
    <Heart size={18} aria-hidden />
    <span>{showLabel ? t("Vote") : null}{(showLabel || tool.votes > 0) && <bdi aria-hidden>{formatNumber(tool.votes)}</bdi>}</span>
  </>;
  const count = `${formatNumber(tool.votes)} ${t(tool.votes === 1 ? "vote" : "votes")}`;

  async function vote() {
    setPending(true);
    setError("");
    try {
      onVote(await api<ToolVoteResult>(`${toolHref(tool.slug)}/vote`, {
        method: "PUT",
        body: JSON.stringify({ voted: !tool.voted }),
      }));
    } catch (error) {
      if (isApiStatus(error, 401)) setExpired(true);
      else setError(t("Could not save your vote. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.voteBox}>
      {session === null || expired ? (
        <Link className={styles.heart} href={login} aria-label={t("Sign in to vote for {name}. {count}", { name: tool.name, count })}>{contents}</Link>
      ) : (
        <button className={styles.heart} type="button" onClick={vote} disabled={pending || !session}
          aria-pressed={tool.voted} aria-label={t("Vote for {name}. {count}", { name: tool.name, count })}>{contents}</button>
      )}
      {error && <span className={styles.voteError} role="alert">{error}</span>}
    </div>
  );
}

function ToolSave({ tool, session, onSave, showLabel = true }: {
  tool: Pick<ToolSummary, "slug" | "name" | "saved" | "saveCount">;
  session: Maker | null | undefined;
  onSave: (result: ToolSaveResult) => void;
  showLabel?: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const login = `/login?next=${encodeURIComponent(toolHref(tool.slug))}`;
  const label = tool.saved ? t("Saved") : t("Save");
  const count = t("{count} saves", { count: formatNumber(tool.saveCount) });
  const aria = expired || session === null
    ? t("Sign in to save {name}. {count}", { name: tool.name, count })
    : tool.saved
      ? t("Remove {name} from saved tools. {count}", { name: tool.name, count })
      : t("Save {name}. {count}", { name: tool.name, count });
  const contents = <>
    {tool.saved ? <BookmarkCheck size={18} aria-hidden /> : <Bookmark size={18} aria-hidden />}
    <span>{showLabel ? label : null}{(showLabel || tool.saveCount > 0) && <bdi aria-hidden>{formatNumber(tool.saveCount)}</bdi>}</span>
  </>;

  async function toggle() {
    setPending(true);
    setError("");
    try {
      onSave(await api<ToolSaveResult>(`${toolHref(tool.slug)}/save`, {
        method: "PUT",
        body: JSON.stringify({ saved: !tool.saved }),
      }));
    } catch (error) {
      if (isApiStatus(error, 401)) setExpired(true);
      else setError(t("Could not save this tool. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.saveBox}>
      {session === null || expired ? (
        <Link className={styles.saveButton} href={login} aria-label={aria}>{contents}</Link>
      ) : (
        <button className={styles.saveButton} type="button" onClick={toggle} disabled={pending || !session}
          aria-pressed={tool.saved} aria-label={aria}>{contents}</button>
      )}
      {error && <span className={styles.voteError} role="alert">{error}</span>}
    </div>
  );
}

function CompareToggle({ tool, selected, disabled, onToggle }: {
  tool: ToolSummary;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const t = useTranslator();
  return (
    <button type="button" className={styles.compareToggle} aria-pressed={selected} disabled={disabled} onClick={onToggle}
      aria-label={selected
        ? t("Remove {name} from comparison", { name: tool.name })
        : t("Add {name} to comparison", { name: tool.name })}>
      <Scale size={15} aria-hidden />
      <span>{selected ? t("Comparing") : t("Compare")}</span>
    </button>
  );
}

interface ToolBoardInitial {
  q?: string;
  category?: string;
  feature?: string;
  pricing?: string;
  flag?: string;
  iran?: string;
  sort?: ToolSort;
  page?: number;
}

const emptyFilters = { q: "", category: "", feature: "", pricing: "", flag: "", iran: "" };
type Filters = typeof emptyFilters;

function directoryHref(filters: Filters, sort: ToolSort, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (sort !== "popular") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/tools?${params}` : "/tools";
}

function RankChip({ tool }: { tool: ToolSummary }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  if (tool.source !== "bestofai" || !tool.sourceRank) return null;
  return <li className={styles.rankTag}><Trophy size={12} aria-hidden />{t("Ranked {rank}", { rank: formatNumber(tool.sourceRank) })}</li>;
}

function ToolCard({ tool, session, selected, compareFull, onToggleCompare, onSave, onVote }: {
  tool: ToolSummary;
  session: Maker | null | undefined;
  selected: boolean;
  compareFull: boolean;
  onToggleCompare: () => void;
  onSave: (result: ToolSaveResult) => void;
  onVote: (result: ToolVoteResult) => void;
}) {
  const t = useTranslator();
  return (
    <article>
      <div className={styles.cardHeader}>
        <ToolMark tool={tool} />
        <div className={styles.cardTitle}>
          <h2 dir="auto"><Link href={toolHref(tool.slug)}>{tool.name}</Link></h2>
          <CategoryLabel tool={tool} linked />
        </div>
      </div>
      <p className={styles.tagline} dir="auto">{tool.tagline}</p>
      <ul className={styles.tags} aria-label={t("Pricing and tags")}>
        <li><PricingBadge pricing={tool.pricing} /></li>
        <RankChip tool={tool} />
        {tool.availability === "discontinued" && <li className={styles.offTag}><CircleOff size={12} aria-hidden />{t("Discontinued")}</li>}
        {tool.featured && <li className={styles.featuredTag}>{t("Featured")}</li>}
        {tool.openSource && tool.pricing !== "open_source" && <li>{t("Open source")}</li>}
        {tool.usedBy > 0 && <li><UsedBy count={tool.usedBy} /></li>}
      </ul>
      <IranBadges tool={tool} />
      <div className={styles.cardFooter}>
        <CompareToggle tool={tool} selected={selected} disabled={!selected && compareFull} onToggle={onToggleCompare} />
        <div className={styles.cardActions}>
          <Rating rating={tool.rating} count={tool.ratingCount} />
          <ToolSave tool={tool} session={session} onSave={onSave} showLabel={false} />
          <ToolVote tool={tool} session={session} onVote={onVote} />
        </div>
      </div>
    </article>
  );
}

function CategoryTree({ categories, total, value, onChange }: {
  categories: ToolFacet[];
  total: number;
  value: string;
  onChange: (category: string) => void;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const groups = [...toolGroups, otherToolGroup].flatMap((group) => {
    const items = categories.filter((item) => toolGroupId(item.value) === group.id);
    return items.length ? [{ id: group.id, label: group.label, items, count: items.reduce((sum, item) => sum + item.count, 0) }] : [];
  });
  return (
    <div className={styles.tree} role="group" aria-label={t("Category")}>
      <button type="button" aria-pressed={value === ""} onClick={() => onChange("")}>{t("All categories")}<small>{formatNumber(total)}</small></button>
      {groups.map((group) => (
        // The key reopens a group when a category inside it is chosen from a card or a link.
        <details key={`${group.id}:${toolGroupId(value) === group.id && value !== ""}`} open={value !== "" && toolGroupId(value) === group.id}>
          <summary>{t(group.label)}<small>{formatNumber(group.count)}</small></summary>
          {group.items.map((item) => (
            <button key={item.value} type="button" aria-pressed={value === item.value} onClick={() => onChange(value === item.value ? "" : item.value)}>
              {t(item.label ?? item.value)}<small>{formatNumber(item.count)}</small>
            </button>
          ))}
        </details>
      ))}
    </div>
  );
}

export function ToolsBoard({ initial = {}, initialData, counts, highlights }: {
  initial?: ToolBoardInitial;
  initialData?: ToolsPage;
  counts?: DirectoryOverview["counts"];
  highlights?: ReactNode;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const session = useResource<ToolViewer>("/auth/me");
  const meta = useResource<ToolsMeta>("/tools/meta");
  const start: Filters = {
    q: initial.q ?? "", category: initial.category ?? "", feature: initial.feature ?? "", pricing: initial.pricing ?? "", flag: initial.flag ?? "", iran: initial.iran ?? "",
  };
  const [draft, setDraft] = useState(start.q);
  const [filters, setFilters] = useState<Filters>(start);
  const [sort, setSort] = useState<ToolSort>(initial.sort ?? "popular");
  const [page, setPage] = useState(initial.page ?? 1);
  const [compare, setCompare] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [votes, setVotes] = useState<Record<string, ToolVoteResult>>({});
  const [saves, setSaves] = useState<Record<string, ToolSaveResult>>({});
  const searchField = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLElement>(null);

  const resource = useResource<ToolsPage>(toolsPath(filters, sort, page), attempt, initialData);
  // Earlier results stay on screen, dimmed, while the next ones load.
  const [shown, setShown] = useState<ToolsPage | undefined>(initialData);
  if (resource.data && resource.data !== shown) setShown(resource.data);
  const loading = !resource.data && !resource.error;
  const hasFilters = Object.values(filters).some(Boolean);
  const activeCount = [filters.category, filters.feature, filters.pricing, filters.flag, filters.iran].filter(Boolean).length;

  function change(patch: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  useEffect(() => {
    const query = draft.trim();
    if (query === filters.q) return;
    const timer = setTimeout(() => {
      setFilters((current) => ({ ...current, q: query }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, filters.q]);

  useEffect(() => {
    const next = window.location.pathname + directoryHref(filters, sort, page).slice("/tools".length);
    if (`${window.location.pathname}${window.location.search}` !== next) window.history.replaceState(null, "", next);
  }, [filters, sort, page]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || target?.closest("input, textarea, select, [contenteditable], dialog")) return;
      event.preventDefault();
      searchField.current?.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const facets = shown?.facets;
  const categories: ToolFacet[] = [...(facets?.categories ?? meta.data?.categories ?? [])];
  if (filters.category && !categories.some((item) => item.value === filters.category)) {
    const known = meta.data?.categories.find((item) => item.value === filters.category);
    categories.push({ value: filters.category, label: known?.label ?? filters.category, count: 0 });
  }
  const features = (facets?.features ?? []).filter((item) => item.count > 0 || item.value === filters.feature);
  const pricingCounts = new Map((facets?.pricing ?? []).map((item) => [item.value, item.count]));
  const flagCounts = new Map((facets?.flags ?? []).map((item) => [item.value, item.count]));
  const visibleFlags = flagKeys.filter((key) => (flagCounts.get(key) ?? 0) > 0 || filters.flag === key);
  const visiblePricing = pricingKeys.filter((key) => (pricingCounts.get(key) ?? 0) > 0 || filters.pricing === key);
  const featureOptions: readonly (readonly [string, string])[] = [
    ["", t("All tasks")],
    ...features.map((item) => [item.value, `${t(item.label ?? item.value)} · ${formatNumber(item.count)}`] as const),
  ];
  const sortOptions: readonly (readonly [string, string])[] = sortKeys
    // Ratings only exist for tools whose source publishes them.
    .filter((key) => key !== "rating" || sort === "rating" || (shown?.items.some((tool) => tool.rating !== null) ?? false))
    .map((key) => [key, t(toolSorts[key])] as const);
  const categoryName = categories.find((item) => item.value === filters.category)?.label ?? filters.category;

  const items = (shown?.items ?? []).map((tool) => ({
    ...tool,
    ...votes[tool.slug],
    ...(saves[tool.slug] ? { saved: saves[tool.slug].saved, saveCount: saves[tool.slug].saves } : {}),
  }));
  // Keep "most votes" in order after a vote changes a count; the other sorts come from the API.
  if (sort === "top" && !filters.q) items.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt));

  function clearFilters() {
    setDraft("");
    setFilters(emptyFilters);
    setPage(1);
  }

  function goTo(next: number) {
    setPage(next);
    results.current?.scrollIntoView({ block: "start" });
  }

  function toggleCompare(slug: string) {
    setCompare((current) => current.includes(slug)
      ? current.filter((item) => item !== slug)
      : current.length >= compareLimit ? current : [...current, slug]);
  }

  return (
    <div className={`shell ${styles.shell} ${styles.wide}`}>
      <DirectoryNav active="tools" counts={counts} />
      <header className={styles.hero}>
        <h1>{t("Find the right AI tool")}</h1>
        <p>{t("Search by what you want to get done, compare the options, then open the one that fits.")}</p>
        <form className={styles.heroSearch} role="search" onSubmit={(event) => { event.preventDefault(); change({ q: draft.trim() }); results.current?.scrollIntoView({ block: "start" }); }}>
          <Search size={20} aria-hidden />
          <input ref={searchField} type="search" name="q" value={draft} maxLength={80} dir="auto" autoComplete="off"
            aria-label={t("Search tools")} placeholder={t("Name, task or description")} onChange={(event) => setDraft(event.target.value)} />
          {draft ? <button type="button" className={styles.clearSearch} aria-label={t("Clear search")} onClick={() => { setDraft(""); change({ q: "" }); searchField.current?.focus(); }}><X size={18} aria-hidden /></button>
            : <kbd aria-hidden>/</kbd>}
        </form>
        <div className={styles.heroLinks}>
          <Link href="/tools/advisor" onClick={filters.iran ? () => track("iran_directory_action", { method: "advisor", surface: "tools_filter" }) : undefined}><Sparkles size={15} aria-hidden />{t("Not sure? Ask the tool advisor")}</Link>
          <Link href="/tools/new">{t("Submit a tool")}<ArrowUpRight size={14} aria-hidden /></Link>
        </div>
      </header>

      {!hasFilters && page === 1 && sort === "popular" && highlights}

      <div className={styles.explorer}>
        <button type="button" className={`button ${styles.panelToggle}`} aria-expanded={panelOpen} aria-controls="tool-filters" onClick={() => setPanelOpen((open) => !open)}>
          <SlidersHorizontal size={16} aria-hidden />{activeCount ? t("Filters ({count})", { count: formatNumber(activeCount) }) : t("Filters")}
        </button>
        <aside id="tool-filters" className={styles.panel} data-open={panelOpen || undefined} aria-label={t("Filters")}>
          <FilterSelect label={t("Access from Iran")} value={filters.iran}
            onChange={(iran) => change({ iran })}
            options={[["", "Any access status"], ...Object.entries(iranAccessLabels)]} />
          {visiblePricing.length > 0 && (
            <fieldset className={styles.choices}>
              <legend>{t("Pricing")}</legend>
              {visiblePricing.map((key) => (
                <button key={key} type="button" aria-pressed={filters.pricing === key} onClick={() => change({ pricing: filters.pricing === key ? "" : key })}>
                  {t(toolPricing[key])}<small>{formatNumber(pricingCounts.get(key) ?? 0)}</small>
                </button>
              ))}
            </fieldset>
          )}
          {visibleFlags.length > 0 && (
            <fieldset className={styles.choices}>
              <legend>{t("Capability")}</legend>
              {visibleFlags.map((key) => (
                <button key={key} type="button" aria-pressed={filters.flag === key} onClick={() => change({ flag: filters.flag === key ? "" : key })}>
                  {t(toolFlags[key])}<small>{formatNumber(flagCounts.get(key) ?? 0)}</small>
                </button>
              ))}
            </fieldset>
          )}
          {features.length > 0 && <FilterSelect label={t("Task")} value={filters.feature} onChange={(next) => change({ feature: next })} options={featureOptions} />}
          <div>
            <h2 className={styles.panelHeading}>{t("Category")}</h2>
            <CategoryTree categories={categories} total={categories.reduce((sum, item) => sum + item.count, 0)} value={filters.category}
              onChange={(category) => { change({ category }); setPanelOpen(false); }} />
          </div>
        </aside>

        <section ref={results} className={styles.results} aria-label={t("Tools")} aria-busy={loading}>
          <div className={styles.resultBar}>
            <p className={styles.resultCount} role="status">
              {shown && !resource.error && (shown.meta.total === 1 ? t("1 tool") : t("{count} tools", { count: formatNumber(shown.meta.total) }))}
              {filters.category && <button type="button" onClick={() => change({ category: "" })} aria-label={t("Remove filter: {name}", { name: t(categoryName) })}>{t(categoryName)}<X size={13} aria-hidden /></button>}
              {filters.pricing && <button type="button" onClick={() => change({ pricing: "" })} aria-label={t("Remove filter: {name}", { name: t(pricingKey(filters.pricing)) })}>{t(pricingKey(filters.pricing))}<X size={13} aria-hidden /></button>}
              {filters.iran && <button type="button" onClick={() => change({ iran: "" })}>
                {t(iranAccessLabels[filters.iran as IranAccessStatus])}<X size={13} aria-hidden />
              </button>}
              {hasFilters && <button type="button" className={styles.clearAll} onClick={clearFilters}>{t("Clear filters")}</button>}
            </p>
            <FilterSelect label={t("Sort by")} value={sort} onChange={(next) => { setSort(next as ToolSort); setPage(1); }} options={sortOptions} />
          </div>
          {session.error ? <Status error>{t("Could not load your account. Refresh to vote.")}</Status> : null}
          {resource.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load tools.")}</LoadError>
            : !shown ? <LoadingIndicator label={t("Loading tools…")} />
              : !items.length ? (
                <div className={styles.empty}>
                  <Wrench size={26} aria-hidden />
                  <h2>{hasFilters ? t("No tools match these filters.") : t("No tools listed yet.")}</h2>
                  <p>{hasFilters ? t("Try another search, or clear the filters to see every approved tool.") : t("Know a tool builders should try? Submit it. Editors review new tools before they appear here.")}</p>
                  {hasFilters
                    ? <button className="button" type="button" onClick={clearFilters}>{t("Clear filters")}</button>
                    : <Link className="button primary" href="/tools/new">{t("Submit the first tool")} <ArrowUpRight size={16} aria-hidden /></Link>}
                </div>
              ) : (
                <>
                  <ul className={styles.feed} aria-label={t("Approved tools")} data-loading={loading || undefined}>
                    {items.map((tool) => (
                      <li key={tool.slug} className={styles.card}>
                        <ToolCard tool={tool} session={session.data} selected={compare.includes(tool.slug)} compareFull={compare.length >= compareLimit}
                          onToggleCompare={() => toggleCompare(tool.slug)}
                          onSave={(result) => setSaves((current) => ({ ...current, [tool.slug]: result }))}
                          onVote={(result) => setVotes((current) => ({ ...current, [tool.slug]: result }))} />
                      </li>
                    ))}
                  </ul>
                  {shown.meta.pages > 1 && (
                    <nav className={styles.pagination} aria-label={t("Tool pagination")}>
                      {page <= 1 || loading ? (
                        <button className="button" type="button" disabled><ChevronLeft size={16} aria-hidden className={styles.rtlFlip} />{t("Previous page")}</button>
                      ) : (
                        <Link className="button" prefetch={false} href={directoryHref(filters, sort, page - 1)}
                          onNavigate={(event) => { event.preventDefault(); goTo(page - 1); }}>
                          <ChevronLeft size={16} aria-hidden className={styles.rtlFlip} />{t("Previous page")}
                        </Link>
                      )}
                      <span className={styles.pageStatus}>
                        {t("Page {page} of {pages}", { page: formatNumber(shown.meta.page), pages: formatNumber(shown.meta.pages) })}
                      </span>
                      {!shown.meta.hasMore || loading ? (
                        <button className="button" type="button" disabled>{t("Next page")}<ChevronRight size={16} aria-hidden className={styles.rtlFlip} /></button>
                      ) : (
                        <Link className="button" prefetch={false} href={directoryHref(filters, sort, page + 1)}
                          onNavigate={(event) => { event.preventDefault(); goTo(page + 1); }}>
                          {t("Next page")}<ChevronRight size={16} aria-hidden className={styles.rtlFlip} />
                        </Link>
                      )}
                    </nav>
                  )}
                </>
              )}
        </section>
      </div>

      {compare.length > 0 && (
        <div className={styles.compareTray} role="region" aria-label={t("Compare selected tools")}>
          <span>{t("{count} tools selected to compare", { count: formatNumber(compare.length) })}</span>
          <div className={styles.compareActions}>
            <Link className="button primary" href={`/tools/compare?slugs=${compare.map(encodeURIComponent).join(",")}`}>{t("Compare tools")}</Link>
            <button className="button" type="button" onClick={() => setCompare([])}>{t("Clear")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function validDate(value: string | null | undefined): value is string {
  return Boolean(value) && !Number.isNaN(Date.parse(value as string));
}

function sourceName(source: string, translatedCommunity: string) {
  if (source === "bestofai") return "Best of AI";
  return source === "taaft" ? "There's An AI For That" : translatedCommunity;
}

function dealDetails(deal: ToolDeal | null | undefined) {
  if (!deal || deal.has_deal === false) return [];
  const details: Array<{ key: string; label: string; values?: Record<string, string | number> }> = [];
  if (deal.is_lifetime_plan) details.push({ key: "lifetime", label: "Lifetime deal" });
  if (typeof deal.discount_percent === "number") details.push({ key: "percent", label: "{percent}% off", values: { percent: deal.discount_percent } });
  if (typeof deal.discount_amount === "number") details.push({ key: "amount", label: "${amount} off", values: { amount: deal.discount_amount } });
  if (typeof deal.free_trial_days === "number") details.push({ key: "trial", label: "{count}-day free trial", values: { count: deal.free_trial_days } });
  if (typeof deal.credits_amount === "number") details.push({ key: "credits", label: "{count} credits", values: { count: deal.credits_amount } });
  if (deal.code) details.push({ key: "code", label: "Code: {code}", values: { code: deal.code } });
  return details;
}

export function ToolDetail({ slug, initialTool }: { slug: string; initialTool: Tool | null }) {
  const t = useTranslator();
  const { formatNumber, formatDate } = useFormats();
  const session = useResource<ToolViewer>("/auth/me");
  const resource = useResource<Tool>(initialTool ? null : toolHref(slug));
  const base = resource.data ?? initialTool;
  const [vote, setVote] = useState<ToolVoteResult>();
  const [save, setSave] = useState<ToolSaveResult>();
  const entry = base ? {
    ...base,
    ...vote,
    ...(save ? { saved: save.saved, saveCount: save.saves } : {}),
  } : null;

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/tools">{t("All tools")}</Back>
      {resource.error ? <Status error>{isApiStatus(resource.error, 404) ? t("Tool not found.") : t("Could not load this tool.")}</Status> :
        !entry ? <LoadingIndicator label={t("Loading tool…")} /> : (
          <>
            <header className={styles.entryHeader}>
              <div className={styles.entryTop}>
                <div className={styles.cardHeader}>
                  <ToolMark tool={entry} large />
                  <div className={styles.entryIdentity}>
                    <h1 dir="auto">{entry.name}</h1>
                    <p dir="auto">{entry.tagline}</p>
                    <div className={styles.cardTopline}>
                      <CategoryLabel tool={entry} linked />
                      <PricingBadge pricing={entry.pricing} />
                      {entry.source === "bestofai" && entry.sourceRank ? (
                        <Link className={styles.rankLink} href="/tools/leaderboard"><Trophy size={13} aria-hidden />{t("Ranked {rank} this month", { rank: formatNumber(entry.sourceRank) })}</Link>
                      ) : null}
                      {entry.task && <span className={styles.task}>{t(entry.task)}</span>}
                    </div>
                  </div>
                </div>
              </div>
              {entry.status !== "approved" && (
                <Status>{entry.status === "pending"
                  ? t("Waiting for review. Only you and editors can see this tool until it is approved.")
                  : t("This tool was not approved. Only you and editors can see this.")}</Status>
              )}
              {entry.discontinued && (
                <div className={styles.discontinued} role="note">
                  <CircleOff size={18} aria-hidden />
                  <div>
                    <strong>{t("This tool is no longer available.")}</strong>
                    {entry.discontinued.reason && <p dir="auto" lang="en">{entry.discontinued.reason}</p>}
                    <p>{t("See the alternatives below.")}</p>
                  </div>
                </div>
              )}
              <div className={styles.entryStats}>
                <Rating rating={entry.rating} count={entry.ratingCount} />
                <ViewCount count={entry.viewCount} />
                <span className={styles.stat}><Bookmark size={14} aria-hidden />{t("{count} saves", { count: formatNumber(entry.saveCount) })}</span>
                <UsedBy count={entry.usedBy} />
              </div>
              <div className={styles.entryActions}>
                <a className="button primary" href={entry.website} target="_blank" rel="noopener noreferrer">
                  {t("Visit website")} <ArrowUpRight size={16} aria-hidden />
                </a>
                <ToolSave tool={entry} session={session.data}
                  onSave={(result) => setSave(result)} />
                <ToolVote tool={{ ...entry, ...vote }} session={session.data} onVote={setVote} showLabel />
              </div>
              {session.error ? <Status error>{t("Could not load your account. Refresh to vote.")}</Status> : null}
              <div className={styles.entryBadges}>
                <FlagBadges tool={entry} />
                <IranBadges tool={entry} />
              </div>
            </header>

            <section className={styles.entrySection} aria-labelledby="tool-about">
              <h2 id="tool-about">{t("About")}</h2>
              {entry.summary && entry.summary !== entry.description && (
                <p className={styles.leadText} dir={textDirection(entry.summary)}>{entry.summary}</p>
              )}
              {entry.description.split(/\n{2,}/).map((part, index) => <p key={index} dir={textDirection(part)}>{part}</p>)}
            </section>

            <section className={styles.entrySection} aria-labelledby="tool-details">
              <h2 id="tool-details">{t("Tool details")}</h2>
              <dl className={styles.facts}>
                <div>
                  <dt>{t("Category")}</dt>
                  <dd><CategoryLabel tool={entry} /></dd>
                </div>
                {entry.task && (
                  <div>
                    <dt>{t("Task")}</dt>
                    <dd dir="auto">{t(entry.task)}</dd>
                  </div>
                )}
                <div>
                  <dt>{t("Pricing")}</dt>
                  <dd><PricingBadge pricing={entry.pricing} /></dd>
                </div>
                {entry.company && (
                  <div>
                    <dt>{t("Company")}</dt>
                    <dd dir="auto">{entry.source === "bestofai" && entry.companySlug
                      ? <Link href={`/tools/companies/${encodeURIComponent(entry.companySlug)}`}>{entry.company}</Link>
                      : entry.company}{entry.companyCountry ? ` · ${entry.companyCountry}` : ""}</dd>
                  </div>
                )}
                {validDate(entry.launchDate) && (
                  <div>
                    <dt>{t("Launched")}</dt>
                    <dd>{formatDate(entry.launchDate)}</dd>
                  </div>
                )}
                {entry.releaseVersion && (
                  <div>
                    <dt>{t("Version")}</dt>
                    <dd dir="ltr">{entry.releaseVersion}</dd>
                  </div>
                )}
                {entry.domain && (
                  <div>
                    <dt>{t("Website domain")}</dt>
                    <dd dir="ltr">{entry.domain}</dd>
                  </div>
                )}
                {entry.sourceUrl && (
                  <div>
                    <dt>{t("Source")}</dt>
                    <dd>
                      <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">
                        {sourceName(entry.source, t("Community submission"))} <ArrowUpRight size={13} aria-hidden />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
              {entry.platforms && Object.keys(entry.platforms).length > 0 && (
                <div className={styles.platformBlock}>
                  <h3>{t("Platforms")}</h3>
                  <ul className={styles.platformList}>
                    {Object.entries(entry.platforms).map(([platform, url]) => (
                      <li key={platform}><a href={url} target="_blank" rel="noopener noreferrer" dir="ltr">{t(platform)} <ArrowUpRight size={12} aria-hidden /></a></li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {(entry.pricingPriceStr || entry.pricingStartingPrice !== null || (entry.deal && entry.deal.has_deal !== false)) && (
              <section className={styles.entrySection} aria-labelledby="tool-pricing">
                <h2 id="tool-pricing">{t("Pricing")}</h2>
                {entry.pricingPriceStr && <p dir="auto">{entry.pricingPriceStr}</p>}
                {!entry.pricingPriceStr && entry.pricingStartingPrice !== null && (
                  <p>{t("Starting at {price}", { price: `$${formatNumber(entry.pricingStartingPrice)}` })}</p>
                )}
                {entry.pricingBillingFrequency && (
                  <p className={styles.mutedLine}>{t(entry.pricingBillingFrequency)}</p>
                )}
                {dealDetails(entry.deal).length > 0 && (
                  <div className={styles.dealBox}>
                    <strong>{t("Deal")}</strong>
                    <ul>
                      {dealDetails(entry.deal).map((detail) => (
                        <li key={detail.key}>{t(detail.label, detail.values)}</li>
                      ))}
                    </ul>
                    {validDate(entry.deal?.expires_at) && (
                      <small>{t("Expires {date}", { date: formatDate(entry.deal?.expires_at) })}</small>
                    )}
                  </div>
                )}
              </section>
            )}

            {(entry.features.length > 0 || entry.tags.length > 0 || entry.sourceTags.length > 0) && (
              <section className={styles.entrySection} aria-labelledby="tool-tasks">
                <h2 id="tool-tasks">{t("Tasks and tags")}</h2>
                {entry.features.length > 0 && (
                  <div className={styles.detailChipGroup}>
                    <h3>{t("Tasks")}</h3>
                    <FeatureChips features={entry.features} max={30} />
                  </div>
                )}
                {(entry.tags.length > 0 || entry.sourceTags.length > 0) && (
                  <div className={styles.detailChipGroup}>
                    <h3>{t("Tags")}</h3>
                    <ul className={styles.tags}>
                      {[...new Set([...entry.tags, ...entry.sourceTags])].map((tag) => (
                        <li key={tag}>{t((toolTags as Record<string, string>)[tag] ?? tag)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            <section className={styles.entrySection} aria-labelledby="tool-iran">
              <h2 id="tool-iran">{t("Access from Iran")}</h2>
              <IranReviewDetails review={entry.iranAccess} />
              <div className={styles.heroLinks}>
                <Link href="/tools/iran">{t("Works in Iran")}</Link>
                <Link href="/tools/advisor" onClick={() => track("iran_directory_action", { method: "advisor", surface: "tool_detail" })}>{t("Ask the tool advisor")}</Link>
              </div>
              <dl className={styles.facts}>
                {iranFields.filter(([field]) => field !== "worksFromIran").map(([field, label]) => (
                  <div key={field}>
                    <dt>{t(label)}</dt>
                    <dd data-answer={entry[field]}>{t(iranAnswers[entry[field]])}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className={styles.entrySection} aria-labelledby="tool-alternatives">
              <div className={styles.sectionHead}>
                <h2 id="tool-alternatives">{t("Alternatives")}</h2>
                {entry.alternatives.length > 0 && (
                  <Link className="button" href={`/tools/compare?slugs=${[entry.slug, ...entry.alternatives.slice(0, 3).map((item) => item.slug)].map(encodeURIComponent).join(",")}`}>
                    {t("Compare alternatives")}
                  </Link>
                )}
              </div>
              {entry.alternatives.length > 0 ? (
                <ul className={styles.alternativeGrid}>
                  {entry.alternatives.map((alternative) => (
                    <li key={alternative.slug} className={styles.alternativeCard}>
                      <div className={styles.alternativeHead}>
                        <ToolMark tool={alternative} />
                        <div>
                          <h3 dir="auto"><Link href={toolHref(alternative.slug)}>{alternative.name}</Link></h3>
                          <p dir="auto">{alternative.tagline}</p>
                        </div>
                      </div>
                      <div className={styles.alternativeMeta}>
                        <CategoryLabel tool={alternative} />
                        <Rating rating={alternative.rating} count={alternative.ratingCount} />
                        <PricingBadge pricing={alternative.pricing} />
                      </div>
                      {alternative.sharedFeatures.length > 0 && (
                        <p className={styles.sharedFeatures}>
                          {t("Shared tasks: {tasks}", {
                            tasks: alternative.sharedFeatures.map((featureSlug) => {
                              const name = alternative.features.find((item) => item.slug === featureSlug)?.name ?? featureSlug;
                              return t(name);
                            }).join("، "),
                          })}
                        </p>
                      )}
                      <div className={styles.alternativeFooter}>
                        {alternative.usedBy > 0 ? <UsedBy count={alternative.usedBy} /> : <span />}
                        <Link href={toolHref(alternative.slug)}>{t("View tool")} <ChevronRight size={14} aria-hidden className={styles.rtlFlip} /></Link>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.credit}>{t("No alternatives listed yet.")}</p>}
            </section>

            <section className={styles.entrySection} aria-labelledby="tool-projects">
              <h2 id="tool-projects">{t("Projects built with this tool")}</h2>
              {(entry.projects ?? []).length ? (
                <ul className={styles.projectGrid}>
                  {(entry.projects ?? []).map((project) => (
                    <li key={project.slug}>
                      <Link href={`/projects/${encodeURIComponent(project.slug)}`} onClick={() => track("iran_directory_action", { method: "project", surface: "tool_detail", project_id: project.slug })}>
                        <strong dir="auto">{project.name}</strong>
                        <span dir="auto">{project.tagline}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.credit}>{t("No projects list this tool yet.")}</p>}
              {entry.usedBy > (entry.projects ?? []).length && (
                <p className={styles.credit}>
                  {t("Showing {shown} of {count} projects", { shown: formatNumber((entry.projects ?? []).length), count: formatNumber(entry.usedBy) })}
                </p>
              )}
            </section>
          </>
        )}
    </div>
  );
}

function compareCell(tool: ToolCompareItem, key: string): string {
  const value = tool[key as keyof ToolCompareItem];
  return typeof value === "string" && value ? value : "—";
}

export function ToolCompare({ slugs }: { slugs: string[] }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const [attempt, setAttempt] = useState(0);
  const clean = [...new Set(slugs.map((slug) => slug.trim()).filter((slug) => /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)))].slice(0, compareLimit);
  const resource = useResource<ToolCompareResult>(clean.length ? `/tools/compare?slugs=${clean.map(encodeURIComponent).join(",")}` : null, attempt);

  return (
    <div className={`shell ${styles.shell}`}>
      <Back href="/tools">{t("All tools")}</Back>
      <header className={styles.compareHeader}>
        <h1>{t("Compare tools")}</h1>
        <p>{t("Compare pricing, ratings, tasks, capabilities and access from Iran side by side.")}</p>
      </header>
      {!clean.length ? (
        <div className={styles.empty}>
          <Scale size={26} aria-hidden />
          <h2>{t("No tools selected to compare.")}</h2>
          <p>{t("Pick up to four tools from the directory to compare them side by side.")}</p>
          <Link className="button primary" href="/tools">{t("Browse tools")}</Link>
        </div>
      ) : resource.error ? (
        <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not compare these tools. Try again.")}</LoadError>
      ) : !resource.data ? (
        <LoadingIndicator label={t("Loading comparison…")} />
      ) : !resource.data.items.length ? (
        <div className={styles.empty}>
          <Scale size={26} aria-hidden />
          <h2>{t("No tools match these filters.")}</h2>
          <p>{t("The selected tools are no longer available in the directory.")}</p>
          <Link className="button primary" href="/tools">{t("Browse tools")}</Link>
        </div>
      ) : (
        <>
          {resource.data.missing.length > 0 && (
            <Status>{t("Some tools could not be found: {slugs}", { slugs: resource.data.missing.join(", ") })}</Status>
          )}
          <div className={styles.compareWrap}>
            <table className={styles.compareTable}>
              <thead>
                <tr>
                  <th scope="col">{t("Tool")}</th>
                  {resource.data.items.map((tool) => (
                    <th key={tool.slug} scope="col">
                      <div className={styles.compareTool}>
                        <ToolMark tool={tool} />
                        <div>
                          <Link href={toolHref(tool.slug)} dir="auto">{tool.name}</Link>
                          <p dir="auto">{tool.tagline}</p>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t("Category")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><CategoryLabel tool={tool} /></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Task")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug} dir="auto">{tool.task ? t(tool.task) : "—"}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Pricing")}</th>
                  {resource.data.items.map((tool) => (
                    <td key={tool.slug}>
                      <PricingBadge pricing={tool.pricing} />
                      {(tool.pricingPriceStr || tool.pricingStartingPrice !== null) && (
                        <div className={styles.compareSub}>
                          {tool.pricingPriceStr ?? t("Starting at {price}", { price: `$${formatNumber(tool.pricingStartingPrice as number)}` })}
                        </div>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">{t("Rating")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}>{tool.rating === null ? "—" : <Rating rating={tool.rating} count={tool.ratingCount} />}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Votes")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><bdi>{formatNumber(tool.votes)}</bdi></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Saves")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><bdi>{formatNumber(tool.saveCount)}</bdi></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Views")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><bdi>{formatNumber(tool.viewCount)}</bdi></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Used by projects")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><bdi>{formatNumber(tool.usedBy)}</bdi></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Tasks")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}><FeatureChips features={tool.features} max={6} linked={false} /></td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Capabilities")}</th>
                  {resource.data.items.map((tool) => {
                    const flags = flagKeys.filter((flag) => tool[flag]);
                    return <td key={tool.slug}>{flags.length ? flags.map((flag) => t(toolFlags[flag])).join("، ") : "—"}</td>;
                  })}
                </tr>
                <tr>
                  <th scope="row">{t("Access from Iran")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}>{t(iranAccessLabels[tool.iranAccess?.status ?? "unknown"])}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Accepts Iranian cards or crypto")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug} data-answer={tool.iranPayment}>{t(iranAnswers[tool.iranPayment])}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Persian support")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug} data-answer={tool.persianSupport}>{t(iranAnswers[tool.persianSupport])}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Company")}</th>
                  {resource.data.items.map((tool) => <td key={tool.slug}>{compareCell(tool, "company")}</td>)}
                </tr>
                <tr>
                  <th scope="row">{t("Website")}</th>
                  {resource.data.items.map((tool) => (
                    <td key={tool.slug}>
                      {tool.website
                        ? <a href={tool.website} target="_blank" rel="noopener noreferrer">{t("Visit website")} <ArrowUpRight size={13} aria-hidden /></a>
                        : "—"}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className={styles.sourceNote}>{t("Prices and access rules can change; check each tool's website before paying.")}</p>
        </>
      )}
    </div>
  );
}

export function ToolComposer() {
  const t = useTranslator();
  const session = useResource<ToolViewer>("/auth/me");
  const catalog = useResource<{ harnesses: { id: string; name: string }[] }>("/catalog/ai-tools");
  const [category, setCategory] = useState<ToolCategory | "">("");
  const [pricing, setPricing] = useState<ToolPricing | "">("");
  const [iran, setIran] = useState<Record<IranField, IranAnswer>>({
    worksFromIran: "unknown",
    iranPayment: "unknown",
    persianSupport: "unknown",
  });
  const [catalogId, setCatalogId] = useState("");
  const [tags, setTags] = useState<ToolTag[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; slug?: string } | null>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);

  const categoryOptions: readonly (readonly [string, string])[] = [
    ["", t("Select a category")],
    ...categoryKeys.map((key) => [key, t(toolCategories[key])] as const),
  ];
  const pricingOptions: readonly (readonly [string, string])[] = [
    ["", t("Select pricing")],
    ...pricingKeys.map((key) => [key, t(toolPricing[key])] as const),
  ];
  const iranOptions: readonly (readonly [string, string])[] = iranKeys.map((key) => [key, t(iranAnswers[key])] as const);
  const catalogOptions: readonly (readonly [string, string])[] = [
    ["", t("No catalog entry")],
    ...(catalog.data?.harnesses ?? []).map((item) => [item.id, item.name] as const),
  ];

  function toggleTag(tag: ToolTag, checked: boolean) {
    setTags((current) => checked ? [...current.filter((item) => item !== tag), tag] : current.filter((item) => item !== tag));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    setError(null);
    try {
      const { slug } = await api<{ slug: string; status: string }>("/tools", {
        method: "POST",
        body: JSON.stringify({ ...Object.fromEntries(form), tags }),
      });
      setSubmitted(slug);
    } catch (error) {
      if (isApiStatus(error, 401)) {
        setError({ message: t("Sign in again to submit a tool.") });
      } else if (error instanceof ApiError && error.status === 409) {
        const existing = (error.payload as { slug?: unknown } | null)?.slug;
        setError({
          message: t("This tool is already in the directory or waiting for review."),
          slug: typeof existing === "string" ? existing : undefined,
        });
      } else if (error instanceof ApiError && error.status === 400) {
        setError({ message: t("Check the required fields and make sure the website is a full web address.") });
      } else {
        setError({ message: t("Could not submit the tool. Try again.") });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/tools">{t("All tools")}</Back>
      <header className={styles.entryHeader}>
        <h1>{t("Submit a tool")}</h1>
        <p>{t("Share a tool the community should know. An editor checks it before it appears in the directory.")}</p>
      </header>
      {session.error ? <Status error>{t("Could not load your account. Refresh the page.")}</Status> :
        session.data === undefined ? <Status>{t("Checking your account…")}</Status> :
          session.data === null ? <Link className="button primary" href="/login?next=%2Ftools%2Fnew">{t("Sign in to submit")}</Link> :
            submitted ? (
              <div className={styles.submitted} role="status">
                <h2>{t("Submitted for review")}</h2>
                <p>{t("Thanks. Your tool is waiting for an editor. It appears in the directory once it is approved.")}</p>
                <div className={styles.bannerActions}>
                  <Link className="button" href={toolHref(submitted)}>{t("View your submission")}</Link>
                  <Link className="button" href="/tools">{t("Back to tools")}</Link>
                </div>
              </div>
            ) : (
              <form className={`${feature.form} ${styles.editor}`} method="post" onSubmit={submit}>
                <fieldset>
                  <legend>{t("About the tool")}</legend>
                  <label>{t("Name")}<input name="name" dir="auto" minLength={2} maxLength={60} required /></label>
                  <label>{t("Tagline")}
                    <input name="tagline" dir="auto" minLength={8} maxLength={140} required aria-describedby="tool-tagline-hint" />
                  </label>
                  <small id="tool-tagline-hint">{t("One line that says what the tool does.")}</small>
                  <label>{t("Description")}
                    <textarea name="description" dir="auto" rows={5} minLength={20} maxLength={2000} required />
                  </label>
                  <label>{t("Website")}
                    <input name="website" type="url" dir="ltr" maxLength={2048} placeholder="https://" required />
                  </label>
                </fieldset>
                <fieldset>
                  <legend>{t("Classification")}</legend>
                  <label>{t("Category")}
                    <FilterSelect variant="field" label={t("Category")} name="category" required value={category}
                      onChange={(next) => setCategory(next as ToolCategory | "")} options={categoryOptions} />
                  </label>
                  <label>{t("Pricing")}
                    <FilterSelect variant="field" label={t("Pricing")} name="pricing" required value={pricing}
                      onChange={(next) => setPricing(next as ToolPricing | "")} options={pricingOptions} />
                  </label>
                  <div className={styles.checks} role="group" aria-labelledby="tool-tags-label">
                    <span id="tool-tags-label">{t("Tags")} <small>{t("Optional")}</small></span>
                    {tagKeys.map((key) => (
                      <label key={key} className={styles.check}>
                        <input type="checkbox" checked={tags.includes(key)} onChange={(event) => toggleTag(key, event.target.checked)} />
                        {t(toolTags[key])}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>{t("Access from Iran")}</legend>
                  {iranFields.map(([field, label]) => (
                    <label key={field}>{t(label)}
                      <FilterSelect variant="field" label={t(label)} name={field} value={iran[field]}
                        onChange={(next) => setIran((current) => ({ ...current, [field]: next as IranAnswer }))} options={iranOptions} />
                    </label>
                  ))}
                  <label>{t("AI catalog entry")} <small>{t("Optional")}</small>
                    <FilterSelect variant="field" label={t("AI catalog entry")} name="catalogId" value={catalogId}
                      onChange={setCatalogId} options={catalogOptions} />
                  </label>
                  <small>{t("Link the tool to its AI catalog entry so projects that use it are counted.")}</small>
                </fieldset>
                {error && <Status error>{error.message}{error.slug && <> <Link href={toolHref(error.slug)}>{t("Open the existing entry")}</Link></>}</Status>}
                <button type="submit" className="button primary" disabled={sending}>{sending ? t("Submitting…") : t("Submit for review")}</button>
              </form>
            )}
    </div>
  );
}
