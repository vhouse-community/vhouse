"use client";

import { ArrowUpRight, BookOpen, Heart, Layers3, PenTool, Search, Sparkles, Terminal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { setupCategories, type Setup, type SetupCategory, type SetupPage, type SetupSort, type SetupSummary, type SetupVoteResult } from "../../lib/setups";
import { formatNumber, type Maker } from "../../lib/types";
import { Back, formatDate, isApiStatus, MakerAvatar, MakerLink, Status, useResource } from "./shared";
import feature from "./feature.module.css";
import styles from "./setups.module.css";

const categories = Object.keys(setupCategories) as SetupCategory[];
const categoryIcons = { skills: Layers3, prompts: Terminal, research: Search, design: PenTool, recipes: BookOpen };
const workflowHints = {
  skills: "Which skills do you load first, and what does each one handle?",
  prompts: "How do you brief the model, check its output, and iterate?",
  research: "How do you find sources, compare evidence, and capture findings?",
  design: "How do you go from references and constraints to a design you can test?",
  recipes: "List the inputs, steps, and the result someone should expect.",
} satisfies Record<SetupCategory, string>;

function setupHref(id: string) {
  return `/setups/${encodeURIComponent(id)}`;
}

function CategoryLabel({ category }: { category: SetupCategory }) {
  const Icon = categoryIcons[category];
  return <span className={styles.category} data-category={category}><Icon size={15} aria-hidden />{setupCategories[category]}</span>;
}

function SetupByline({ setup }: { setup: SetupSummary }) {
  return (
    <div className={styles.byline}>
      <MakerAvatar maker={setup.maker} className={feature.commentAvatar} />
      <MakerLink maker={setup.maker} />
      <time dateTime={setup.createdAt}>{formatDate(setup.createdAt)}</time>
    </div>
  );
}

function HeartVote({ setup, session, onVote }: {
  setup: SetupSummary;
  session: Maker | null | undefined;
  onVote: (result: SetupVoteResult) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const login = `/login?next=${encodeURIComponent(setupHref(setup.id))}`;
  const contents = <><Heart size={18} aria-hidden /><span aria-hidden>{formatNumber(setup.votes)}</span></>;

  async function vote() {
    setPending(true);
    setError("");
    try {
      onVote(await api<SetupVoteResult>(`${setupHref(setup.id)}/vote`, {
        method: "PUT",
        body: JSON.stringify({ voted: !setup.voted }),
      }));
    } catch (error) {
      if (isApiStatus(error, 401)) setExpired(true);
      else setError("Could not save your vote. Try again.");
    } finally {
      setPending(false);
    }
  }

  const count = `${formatNumber(setup.votes)} ${setup.votes === 1 ? "vote" : "votes"}`;
  return (
    <div className={styles.voteBox}>
      {session === null || expired ? (
        <Link className={styles.heart} href={login} aria-label={`Sign in to vote for ${setup.title}. ${count}`}>{contents}</Link>
      ) : (
        <button className={styles.heart} type="button" onClick={vote} disabled={pending || !session}
          aria-pressed={setup.voted} aria-label={`Vote for ${setup.title}. ${count}`}>{contents}</button>
      )}
      {error && <span className={styles.voteError} role="alert">{error}</span>}
    </div>
  );
}

function SetupFeed({ category, sort, session }: {
  category: SetupCategory | "all";
  sort: SetupSort;
  session: Maker | null | undefined;
}) {
  const params = new URLSearchParams({ sort });
  if (category !== "all") params.set("category", category);
  const path = `/setups?${params}`;
  const [attempt, setAttempt] = useState(0);
  const first = useResource<SetupPage>(path, attempt);
  const [additional, setAdditional] = useState<SetupPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [votes, setVotes] = useState<Record<string, SetupVoteResult>>({});
  const cursor = (additional ?? first.data)?.nextCursor;
  const seen = new Set<string>();
  const entries = [...(first.data?.items ?? []), ...(additional?.items ?? [])].filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).map((setup) => ({ ...setup, ...votes[setup.id] }));

  if (sort === "top") entries.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

  async function loadMore(after: string) {
    setLoading(true);
    setError(false);
    try {
      const page = await api<SetupPage>(`${path}&after=${encodeURIComponent(after)}`);
      setAdditional((current) => ({ ...page, items: [...(current?.items ?? []), ...page.items] }));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  if (first.error) return <div className={styles.feedback}>
    <Status error>Could not load setups.</Status>
    <button className="button" type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
  </div>;
  if (!first.data) return <Status>Loading setups…</Status>;
  if (!entries.length) return (
    <div className={styles.empty}>
      <Layers3 size={26} aria-hidden />
      <h2>{category === "all" ? "Start the setup library" : `No setups in ${setupCategories[category]} yet`}</h2>
      <p>Share a workflow someone can try on their next project.</p>
    </div>
  );

  return (
    <>
      <ul className={styles.feed} aria-label="Published setups">
        {entries.map((setup, index) => {
          const rank = sort === "top" && setup.votes > 0 && index < 3 ? index + 1 : undefined;
          return (
            <li key={setup.id} className={styles.card} data-rank={rank}>
              <article>
                <div className={styles.cardHeader}>
                  <CategoryLabel category={setup.category} />
                  {rank && <span className={styles.rank}><Sparkles size={14} aria-hidden /> Top #{rank}</span>}
                </div>
                <h2 dir="auto"><Link href={setupHref(setup.id)}>{setup.title}</Link></h2>
                <p className={styles.summary} dir="auto">{setup.summary}</p>
                <div className={styles.cardFooter}>
                  <SetupByline setup={setup} />
                  <HeartVote setup={setup} session={session} onVote={(result) => setVotes((current) => ({ ...current, [setup.id]: result }))} />
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      {error && <Status error>Could not load more setups. Try again.</Status>}
      {cursor && <button className={`button ${styles.more}`} type="button" disabled={loading} onClick={() => void loadMore(cursor)}>
        {loading ? "Loading…" : "Load more setups"}
      </button>}
    </>
  );
}

export function SetupsBoard() {
  const session = useResource<Maker | null>("/auth/me");
  const [category, setCategory] = useState<SetupCategory | "all">("all");
  const [sort, setSort] = useState<SetupSort>("top");

  return (
    <div className={`shell ${styles.shell}`}>
      <Back href="/community">Community</Back>
      <header className={styles.banner}>
        <div>
          <h1>Setups</h1>
          <p>Share the skills, prompts, and recipes you reach for when a project is still an idea.</p>
        </div>
        <Link className="button primary" href="/setups/new">Share a setup <ArrowUpRight size={16} aria-hidden /></Link>
      </header>
      <div className={styles.controls}>
        <div className={styles.filters} role="group" aria-label="Filter setups by category">
          <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>All setups</button>
          {categories.map((key) => <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
            {setupCategories[key]}
          </button>)}
        </div>
        <label className={styles.sort}>
          <span>Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value === "latest" ? "latest" : "top")}>
            <option value="top">Top voted</option>
            <option value="latest">Newest</option>
          </select>
        </label>
      </div>
      {session.error ? <Status error>Could not load your account. Refresh to vote.</Status> : null}
      <SetupFeed key={`${category}:${sort}`} category={category} sort={sort} session={session.data} />
    </div>
  );
}

export function SetupComposer() {
  const router = useRouter();
  const session = useResource<Maker | null>("/auth/me");
  const [category, setCategory] = useState<SetupCategory>("skills");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/setups", { method: "POST", body: JSON.stringify(Object.fromEntries(form)) });
      router.push(setupHref(id));
    } catch (error) {
      setError(isApiStatus(error, 401) ? "Sign in again to share your setup." :
        error instanceof ApiError && error.status === 400 ? "Check the title, summary, and workflow lengths." :
          "Could not publish your setup. Try again.");
      setSending(false);
    }
  }

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/setups">All setups</Back>
      <header className={styles.entryHeader}>
        <h1>Share a setup</h1>
        <p>Give another maker enough detail to repeat your workflow.</p>
      </header>
      {session.error ? <Status error>Could not load your account. Refresh the page.</Status> :
        session.data === undefined ? <Status>Checking your account…</Status> :
          session.data === null ? <Link className="button primary" href="/login?next=%2Fsetups%2Fnew">Sign in to share</Link> : (
            <form className={`${feature.form} ${styles.editor}`} method="post" onSubmit={submit}>
              <label>Category
                <select name="category" value={category} onChange={(event) => setCategory(event.target.value as SetupCategory)}>
                  {categories.map((key) => <option key={key} value={key}>{setupCategories[key]}</option>)}
                </select>
              </label>
              <label>Title<input name="title" dir="auto" minLength={4} maxLength={100} required /></label>
              <label>Summary<input name="summary" dir="auto" minLength={12} maxLength={220} required /></label>
              <label>Workflow
                <small>{workflowHints[category]}</small>
                <textarea name="workflow" dir="auto" rows={6} minLength={20} maxLength={6000} required />
              </label>
              <label>Skills or tools <small>Optional</small>
                <textarea name="tools" dir="auto" className={styles.toolsInput} rows={2} maxLength={800} />
              </label>
              <label>Reusable prompt <small>Optional. Remove any keys or private information.</small>
                <textarea name="prompt" dir="auto" rows={4} maxLength={4000} />
              </label>
              {error && <Status error>{error}</Status>}
              <button type="submit" className="button primary" disabled={sending}>{sending ? "Publishing…" : "Publish setup"}</button>
            </form>
          )}
    </div>
  );
}

function PromptBlock({ prompt }: { prompt: string }) {
  const [notice, setNotice] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setNotice("Prompt copied.");
    } catch {
      setNotice("Select the prompt text to copy it.");
    }
  }

  return (
    <section className={styles.entrySection} aria-labelledby="setup-prompt">
      <div className={styles.promptHeader}>
        <h2 id="setup-prompt">Reusable prompt</h2>
        <button className="button" type="button" onClick={copy}>Copy prompt</button>
      </div>
      <pre dir="auto">{prompt}</pre>
      <span role="status" className={styles.copyNotice}>{notice}</span>
    </section>
  );
}

export function SetupDetail({ id, initialSetup }: { id: string; initialSetup: Setup | null }) {
  const session = useResource<Maker | null>("/auth/me");
  const resource = useResource<Setup>(initialSetup ? null : setupHref(id));
  const entry = resource.data ?? initialSetup;
  const [vote, setVote] = useState<SetupVoteResult>();

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/setups">All setups</Back>
      {resource.error ? <Status error>{isApiStatus(resource.error, 404) ? "Setup not found." : "Could not load this setup."}</Status> :
        !entry ? <Status>Loading setup…</Status> : (
          <>
            <header className={styles.entryHeader}>
              <CategoryLabel category={entry.category} />
              <h1 dir="auto">{entry.title}</h1>
              <p dir="auto">{entry.summary}</p>
              <div className={styles.cardFooter}>
                <SetupByline setup={entry} />
                <HeartVote setup={{ ...entry, ...vote }} session={session.data} onVote={setVote} />
              </div>
              {session.error ? <Status error>Could not load your account. Refresh to vote.</Status> : null}
            </header>
            {entry.tools && <section className={styles.entrySection} aria-labelledby="setup-tools">
              <h2 id="setup-tools">Skills and tools</h2>
              <p dir="auto">{entry.tools}</p>
            </section>}
            <section className={styles.entrySection} aria-labelledby="setup-workflow">
              <h2 id="setup-workflow">Workflow</h2>
              <p dir="auto">{entry.workflow}</p>
            </section>
            {entry.prompt && <PromptBlock prompt={entry.prompt} />}
          </>
        )}
    </div>
  );
}
