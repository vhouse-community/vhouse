"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp, ArrowUpRight, Check, Link2, Plus, Trophy, MessageSquare, ArrowDown, LogIn } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { localePath } from "../../lib/locale-path";
import { useRouter } from "../../lib/locale-navigation";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { track } from "../../lib/product-events";
import Link from "../ui/locale-link";
import { FilterSelect } from "../ui/select";
import { LoadError } from "./shared";
import { ProjectIcon } from "./project-icon";
import { TelegramInvite } from "./telegram-invite";
import { CupArt } from "./cup-art";
import { CupSpotlight, CupSteps } from "./cup-journey";
import { countdownParts } from "../../lib/cup-countdown";
import s from "./vibe-cup.module.css";

type Choice = { slug: string; name: string };
type Entry = Choice & {
  tagline: string; imageUrl: string | null; maker: { name: string; handle: string };
  testPrompt: string | null; testerCount: number;
  eligible: boolean; reviewed: boolean; feedbackCount: number;
  enteredAt: string; entryId?: string; votes: number; voted: boolean; checking: boolean; mine: boolean; canVote: boolean;
};
type Board = {
  startsAt: string; endsAt: string; now: string; signedIn: boolean;
  leaderSlug: string | null; entries: Entry[]; choices: Choice[];
  removed: { name: string; reason: string } | null;
  /** Set once an admin confirms the outcome. No name means nobody qualified. */
  result: { slug: string | null; name: string | null } | null;
};
const tehran = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran",
});
const enterPath = "/login?next=%2Fvibe%3Fenter%3D1";
// First place is always the project that would win now. The API already orders by votes, then entry time.
const qualifies = (entry: Entry) => entry.eligible && entry.votes > 0;
const byStanding = (a: Entry, b: Entry) => Number(!!qualifies(b)) - Number(!!qualifies(a));
/** A vote pressed before signing in is kept in this tab, never in a link, and cast on return. */
const heldVoteKey = "vhouse:cup-vote";
function holdVote(slug: string) {
  try { sessionStorage.setItem(heldVoteKey, JSON.stringify({ slug, at: Date.now() })); } catch { /* They can vote again. */ }
}
function takeHeldVote() {
  try {
    const held = JSON.parse(sessionStorage.getItem(heldVoteKey) ?? "null") as { slug: string; at: number } | null;
    sessionStorage.removeItem(heldVoteKey);
    return held && Date.now() - held.at < 30 * 60_000 ? held.slug : "";
  } catch { return ""; }
}
const pickPath = (slug: string) => "/vibe?pick=" + encodeURIComponent(slug);

function Clock({ target, now, label }: { target: number; now: number; label: string }) {
  const t = useTranslator();
  const fa = useLocale() === "fa";
  const { formatDateTime, formatNumber } = useFormats();
  const units = fa ? ["روز", "ساعت", "دقیقه", "ثانیه"] : ["d", "h", "m", "s"];
  const parts = countdownParts(target, now);
  const starting = label === "Starts";
  // For a midnight deadline, name the last open minute so nobody plans for the day after.
  const midnight = (target + 3.5 * 3_600_000) % 86_400_000 === 0;
  const shown = new Date(!starting && midnight ? target - 60_000 : target).toISOString();
  return <div className={s.clock} data-urgent={!starting && target > now && target - now < 86_400_000}>
    {label !== "Voting ended" && <div role="timer">{parts.map((n,i) => <span key={i}>
      <b key={n}>{formatNumber(n).padStart(2, fa ? "۰" : "0")}</b><small>{units[i]}</small>
    </span>)}</div>}
    <time dateTime={new Date(target).toISOString()} title={t("Tehran")}>{t(label)} {fa ? formatDateTime(shown) : tehran.format(new Date(shown))}</time>
  </div>;
}

function Share({ entry, full }: { entry?: Entry; full?: boolean }) {
  const t = useTranslator();
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(timeout);
  }, [copied]);
  const label = copied ? t("Link copied") : entry ? t("Copy cup link for {name}", { name: entry.name }) : t("Copy cup link");
  return <button aria-label={label} title={label} className={s.share} onClick={async () => {
    const url = location.origin + localePath(entry ? pickPath(entry.slug) : "/vibe", locale);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("vibe_share", { project_id: entry?.slug });
    } catch { window.prompt(t("Copy link"), url); }
  }}>{copied ? <Check size={18}/> : <Link2 size={18}/>}{full && (entry && !copied ? t("Copy project link") : label)}</button>;
}

function useScoreboard() {
  const t = useTranslator();
  const [board, setBoard] = useState<Board>();
  const [now, setNow] = useState(0);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [votedSlug, setVotedSlug] = useState("");
  const router = useRouter();
  const clockOffset = useRef(0);
  const loading = useRef(false);
  const writing = useRef(false);
  const revision = useRef(0);

  const accept = useCallback((data: Board) => {
    clockOffset.current = Date.parse(data.now) - Date.now();
    setNow(Date.parse(data.now));
    setBoard(data);
    setOffline(false);
  }, []);

  const refresh = useCallback(async () => {
    if (document.hidden || writing.current || loading.current) return;
    loading.current = true;
    const current = revision.current;
    try {
      const data = await api<Board>("/vibe", { signal: AbortSignal.timeout(12000) });
      if (current === revision.current) accept(data);
    } catch (error) {
      if (current !== revision.current) return;
      // Switched off while this tab was open: the server now answers with "not found".
      if (error instanceof ApiError && error.status === 404) router.refresh();
      else setOffline(true);
    } finally { loading.current = false; }
  }, [accept, router]);

  useEffect(() => {
    track("vibe_view");
    refresh();
    const tick = setInterval(() => setNow(Date.now() + clockOffset.current), 1000);
    const poll = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  async function submit(action: "entries" | "votes" | "replace" | "withdraw", slug: string, entryId?: string) {
    if (writing.current) return;
    const login = "/login?next=" + encodeURIComponent(action === "entries" ? "/vibe?enter=1" : pickPath(slug));
    if (!board?.signedIn) {
      if (action === "votes") holdVote(slug);
      return router.push(login);
    }
    writing.current = true;
    revision.current++;
    setPending(slug);
    setMessage("");
    setVotedSlug("");
    try {
      const changing = action === "replace" || action === "withdraw";
      const body = changing ? { action, entryId, slug: action === "replace" ? slug : undefined } : { slug };
      const data = await api<Board>(changing ? "/vibe/entries/change" : "/vibe/" + action, {
        method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      accept(data);
      const events = { entries: "vibe_entry", votes: "vibe_vote", replace: "vibe_replace", withdraw: "vibe_withdraw" } as const;
      track(events[action], { project_id: slug });
      const messages = {
        votes: "Your vote is in.",
        entries: "Your project is in the cup!",
        replace: "Project changed. Share your new cup link.",
        withdraw: "You left the cup. Your project is still published.",
      };
      if (action === "votes") setVotedSlug(slug);
      const checking = action === "votes" && data.entries.some(entry => entry.slug === slug && entry.checking);
      setMessage(t(checking ? "Your vote is saved. We check it before it counts." : messages[action]));
      if (changing) router.replace("/vibe", { scroll: false });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        if (action === "votes") holdVote(slug);
        router.push(login);
      }
      else setMessage(error instanceof ApiError ? error.message : t("Could not confirm. Check the standings and try again."));
    } finally {
      writing.current = false;
      setPending("");
    }
  }
  return { board, now, offline, refresh, submit, pending, message, setMessage, votedSlug };
}

function TestRequest({ entry, refresh }: { entry: Entry; refresh: () => Promise<void> }) {
  const t = useTranslator();
  const [submitted, setSubmitted] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const question = entry.testPrompt || submitted;
  useEffect(() => {
    if (entry.testPrompt) setSubmitted("");
  }, [entry.testPrompt]);
  if (question) return <div className={s.request}>
    <strong>{t("Your test request")}</strong>
    <p dir="auto">{question}</p>
    <Link href={"/projects/" + encodeURIComponent(entry.slug) + "?cup=vibe#comments"}>
      {t("View comments")} <ArrowUpRight size={16}/>
    </Link>
  </div>;
  return <form className={s.request} onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const body = String(new FormData(event.currentTarget).get("brief")).trim();
    if (body.length < 8) return setError(t("Use at least 8 characters."));
    setPending(true);
    setError("");
    try {
      await api("/posts", { method:"POST", body:JSON.stringify({
        projectSlug:entry.slug, kind:"discussion", topic:"feedback", title:t("Request feedback"), body,
      }) });
      setSubmitted(body);
      track("feedback_request", { project_id: entry.slug, surface:"vibe" });
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("Could not publish your post. Try again."));
    } finally { setPending(false); }
  }}>
    <label htmlFor="test-brief">{t("What should testers try?")}</label>
    <textarea id="test-brief" name="brief" dir="auto" required minLength={8} maxLength={180} rows={2}
      placeholder={t("Try exporting a PDF on mobile. Where did you get stuck?")}/>
    <small>{t("Testers see this on the cup page and in your comments.")}</small>
    {error && <span role="alert">{error}</span>}
    <button className="button" disabled={pending}>{t(pending ? "Publishing…" : "Post test request")}</button>
  </form>;
}

function CupInvite({ entry }: { entry: Entry }) {
  const t = useTranslator();
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copyInvite() {
    const link = location.origin + localePath(pickPath(entry.slug), locale);
    const message = [t("Can you test {name}?", { name: entry.name }), entry.testPrompt || entry.tagline, link].join("\n");
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      track("vibe_invite_copy", { project_id: entry.slug });
    } catch { window.prompt(t("Copy message"), message); }
  }
  const key = "vhouse:vibe:telegram:" + entry.entryId;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try { setVisible(!localStorage.getItem(key)); }
    catch { setVisible(true); }
  }, [key]);
  function dismiss() {
    setVisible(false);
    try { localStorage.setItem(key, "dismissed"); } catch { /* Storage is optional. */ }
    track("vibe_telegram_dismiss", { project_id: entry.slug });
  }
  if (!visible) return null;
  return <TelegramInvite projectName={entry.name} onCopy={copyInvite} copied={copied} onDismiss={dismiss}
    onJoin={() => track("vibe_telegram_click", { project_id: entry.slug })} />;
}

export function VibeCup({ project, enter, entered, pick }: { project: string; enter: boolean; entered: boolean; pick: string }) {
  const t = useTranslator();
  const { board, now, offline, refresh, submit, pending, message, setMessage, votedSlug } = useScoreboard();
  const { formatNumber } = useFormats();
  const fa = useLocale() === "fa";
  const [sort, setSort] = useState<"votes" | "newest" | "feedback">("votes");
  const [open, setOpen] = useState(enter || !!project);
  const [choice, setChoice] = useState(project);
  const [change, setChange] = useState<{ id: string; action: "replace" | "withdraw" }>();
  // The server cannot know this preference, so motion waits for the board and hydration stays in sync.
  const reduced = useReducedMotion();
  const focused = useRef("");
  const panel = useRef<HTMLElement>(null);
  const rules = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (location.hash === "#cup-rules" && rules.current) rules.current.open = true; }, []);
  const mine = board?.entries.find(e => e.mine);
  const start = Date.parse(board?.startsAt ?? "");
  const end = Date.parse(board?.endsAt ?? "");
  const upcoming = now < start;
  const closed = now >= end;
  const active = !!board && !upcoming && !closed;
  const removed = board?.removed;
  const choices = board?.choices.filter(e => e.slug !== mine?.slug) ?? [];
  const selected = choices.some(e => e.slug === choice) ? choice : !choice && choices.length === 1 ? choices[0].slug : "";
  const standings = board?.entries.slice().sort(byStanding);
  const byNeed = board?.entries.slice().sort((a,b) =>
    a.testerCount - b.testerCount || a.votes - b.votes || Date.parse(a.enteredAt) - Date.parse(b.enteredAt));
  const entries = sort === "feedback" ? byNeed : sort === "newest"
    ? board?.entries.slice().sort((a,b) => Date.parse(b.enteredAt) - Date.parse(a.enteredAt)) : standings;
  const leader = board?.entries.find(entry => entry.slug === board.leaderSlug);
  const winner = board?.result ? board.result.name : leader?.name;
  const waiting = byNeed?.filter(entry => !entry.mine && !entry.reviewed && (entry.canVote || entry.voted)) ?? [];
  const place = mine ? standings!.indexOf(mine) : -1;
  const above = place > 0 ? standings![place - 1] : undefined;
  // Tests come first: votes alone cannot lift a project past one that already qualifies.
  const testsFirst = !!mine && !!above && !mine.eligible && !!qualifies(above);
  const votesToPass = !mine || !above ? 0 : qualifies(above) || !mine.eligible ? above.votes - mine.votes + 1 : 1;
  const mostVotes = Math.max(1, ...(board?.entries.map(entry => entry.votes) ?? []));
  const podium = sort === "votes" && (entries?.length ?? 0) > 2;
  const projectPath = (slug: string) => "/projects/" + encodeURIComponent(slug) + "?cup=vibe";
  const mode = mine && change?.id === mine.entryId ? change?.action : undefined;
  const showForm = mine ? mode === "replace" : open;

  // Coming back from publishing a new project still requires explicit confirmation.
  const offered = useRef(false);
  useEffect(() => {
    if (!board || offered.current) return;
    offered.current = true;
    if (mine?.entryId && project && project === selected) {
      setChange({ id: mine.entryId, action: "replace" });
    }
    const vote = takeHeldVote();
    if (vote && board.signedIn && board.entries.some(entry => entry.slug === vote && entry.canVote)) void submit("votes", vote);
    if (entered && mine) setMessage(t("Your project is in the cup!"));
    // The next step sits below the hero on a phone.
    if (enter || project || entered) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "center" }));
  });

  function showEntry() {
    setOpen(true);
    track("vibe_enter_click");
    // The panel can open off screen, below the hero on a phone or far above the board.
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    });
  }

  async function confirm(action: "entries" | "replace" | "withdraw") {
    if (action !== "entries" && !mine?.entryId) return;
    if (await submit(action, action === "withdraw" ? mine!.slug : selected, mine?.entryId)) {
      setOpen(false);
      setChoice("");
      setChange(undefined);
    }
  }
  useEffect(() => {
    if (pick && board && focused.current !== pick) {
      const row = document.getElementById("cup-" + pick);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
      focused.current = pick;
    }
  }, [board, pick]);

  return <div className={`shell ${s.cup}`}>
    <header className={s.hero}>
      <div className={s.top}>
        <div className={s.art}><CupArt label={t("Spin the cup")}/></div>
        <div className={s.intro}>
          <h1>{t("Vibe Coding Cup")}</h1>
          <p className={s.pitch}>{t("Bring your project. Tell us what to test.")}</p>
        </div>
      </div>
      <div className={s.scoreboard}>
        <p className={s.prize}><strong>{t("$20")}</strong><span>{t("for first place")}</span></p>
        {board ? <Clock target={upcoming ? start : end} now={now}
          label={upcoming ? "Starts" : closed ? "Voting ended" : "Until"}/> : <div className={s.clockSpace} aria-hidden="true"/>}
        <div className={s.actions}>
          {active && !removed && (mine ? <a href={"#cup-"+mine.slug} className={s.primary}>{t("Your entry ↓")}</a> :
            <button className={s.primary} aria-expanded={open} onClick={() => open ? setOpen(false) : showEntry()}>{open ? t("Cancel") : <><Plus size={18}/>{t("Enter a project")}</>}</button>)}
          {!mine && !!entries?.length && <a className={s.browse} href="#cup-board">{t("Browse projects")} <ArrowDown size={16}/></a>}
          {board && (mine || !active || !entries?.length) && <Share entry={mine} full/>}
        </div>
      </div>
    </header>
    <p role="status" className={s.message}>{votedSlug ? "" : message}</p>
    {removed && <section className={s.join} role="alert">
      <h2>{t("{name} was removed from the cup", { name: `\u2068${removed.name}\u2069` })}</h2>
      {removed.reason && <p dir="auto">{removed.reason}</p>}
      <p>{t("Your project stays on vhouse. You can still vote and give feedback.")}</p>
    </section>}
    {active && !board.signedIn && open && <section className={s.join} ref={panel} tabIndex={-1} aria-labelledby="cup-entry">
      <h2 id="cup-entry">{t("Is your project on vhouse yet?")}</h2>
      <div className={s.paths}>
        <Link href="/submit?cup=vibe">
          <Plus size={22} aria-hidden/>
          <strong>{t("Not yet, I’ll add it now")}</strong>
          <span>{t("Start without an account.")}</span>
        </Link>
        <Link href={enterPath}>
          <LogIn size={22} aria-hidden/>
          <strong>{t("Yes, it’s already here")}</strong>
          <span>{t("Sign in and choose it.")}</span>
        </Link>
      </div>
    </section>}
    {active && board.signedIn && !removed && (mine?.entryId || open) && <section className={s.join} ref={panel} tabIndex={-1}>
      {mine?.entryId ? <>
        <div className={s.standing}>
          <span className={s.place} role="img" aria-label={t("Rank {rank}", { rank: formatNumber(place + 1) })}>{formatNumber(place + 1)}</span>
          <div>
            <h2><bdi>{mine.name}</bdi> · {formatNumber(mine.votes)} {t("votes")}</h2>
            {above && <p>{testsFirst ? t("Finish your two tests to move up") : t(votesToPass === 1 ? "1 more vote to pass {name}" : "{count} more votes to pass {name}", {
              count: formatNumber(votesToPass), name: `\u2068${above.name}\u2069`,
            })}</p>}
          </div>
        </div>
        {!mode && <TestRequest key={mine.entryId} entry={mine} refresh={refresh}/>}
        <div className={s.manage}>
          {mode ? <button className="button" disabled={!!pending} onClick={() => setChange(undefined)}>
            {t("Keep my entry")}
          </button> : <>
            <button className="button" disabled={!!pending} onClick={() => {
              setChoice("");
              setChange({ id: mine.entryId!, action: "replace" });
            }}>{t("Change project")}</button>
            <button className="button" disabled={!!pending} onClick={() => setChange({ id: mine.entryId!, action: "withdraw" })}>
              {t("Withdraw from cup")}
            </button>
          </>}
        </div>
        {mode && <p role="alert">{t("All {count} cup votes for this entry will be lost. Your published project and its regular votes will stay.", { count: formatNumber(mine.votes) })}{" "}
          {t("A replacement or re-entry starts with zero votes and a new entry time.")}</p>}
        {mode === "withdraw" && <button className="button" disabled={!!pending} onClick={() => confirm("withdraw")}>
          {t("Confirm withdrawal")}
        </button>}
      </> : <>
        <h2>{t("Enter one vibe-coded project")}</h2>
      </>}
      {showForm && <>
        {!!choices.length && <form key={mine?.entryId ?? "new"} onSubmit={e => {
          e.preventDefault();
          if (selected) confirm(mine ? "replace" : "entries");
        }}>
          <FilterSelect variant="field" label={t("Your project")} value={selected} onChange={setChoice} name="project" required disabled={!!pending}
            options={[["",t("Choose your project")], ...choices.map(({slug,name}): [string,string]=>[slug,name])]}/>
          <label><input key={selected} type="checkbox" required/> {t("I vibe-coded this project and agree to the rules below.")}</label>
          <button className="button primary" disabled={!selected || !!pending}>{t(mine ? "Confirm project change" : "Confirm entry")}</button>
        </form>}
        <Link href="/submit?cup=vibe">{t("Publish a new project")} <ArrowUpRight size={16}/></Link>
      </>}
    </section>}
    {board && !closed && <CupSteps mine={mine && { feedbackCount: mine.feedbackCount ?? 0, eligible: mine.eligible }}/>}
    {active && !mode && <CupSpotlight waiting={waiting} path={projectPath}/>}
    {mine?.entryId && active && !mode && <CupInvite key={mine.entryId} entry={mine}/>}
    <div id="cup-board" className={s.heading}><h2>{t("Leaderboard")}</h2>
      {!!board?.entries.length && <small>{formatNumber(board.entries.length)} {t(board.entries.length === 1 ? "project" : "projects")}</small>}
      {active && !offline && <span title={t("Updates every 5 seconds")}>{fa ? "زنده" : "Live"}</span>}
      {!!entries?.length && <div className={s.sort} role="group" aria-label={t("Sort projects")}>
        <button aria-pressed={sort==="votes"} onClick={()=>setSort("votes")}>{t("Ranking")}</button>
        <button aria-pressed={sort==="feedback"} onClick={()=>setSort("feedback")}>{t("Least feedback")}</button>
        <button aria-pressed={sort==="newest"} onClick={()=>setSort("newest")}>{t("Newest")}</button>
      </div>}
    </div>
    {process.env.NODE_ENV === "development" && entries?.some(e=>e.slug.startsWith("demo-") && e.maker.handle.endsWith("_demo")) &&
      <small className={s.demo}>{t("Local preview · Sample projects and votes")}</small>}
    {closed && <p className={s.result}>{winner ? <><Trophy size={16}/> {t(board?.result ? "Winner" : "Provisional winner")} · <strong><bdi>{winner}</bdi></strong></> : t("No qualifying entry with votes.")}</p>}
    {closed && !board?.result && <p>{t("Voting has closed. Standings are subject to review.")}</p>}
    {offline ? <LoadError onRetry={refresh}>{t("Standings unavailable or out of date.")}</LoadError> : !board && <p role="status">{t("Loading standings…")}</p>}
    {board && pick && !board.entries.some(e=>e.slug===pick) && <p role="status">{t("This entry is no longer in the cup.")}</p>}
    {board && !board.entries.length && !active && <p className={s.empty}>{t("No entries yet.")}</p>}
    <ol className={s.board} data-podium={podium}>{entries?.map((entry,i) => {
      const { slug, name, imageUrl, maker, voted, votes, canVote } = entry;
      const title = entry.checking ? t("Vote being checked") : voted ? t("Voted") : !canVote ? t("Own project") : t("Vote");
      const leads = slug === board?.leaderSlug;
      const given = entry.feedbackCount ?? 0;
      // Enough votes for first place, held back only by the maker's own tests.
      const held = active && !entry.eligible && votes > (leader?.votes ?? mostVotes - 1);
      return <motion.li layout={reduced ? false : "position"} transition={{ duration: .35 }} key={slug} id={"cup-"+slug} tabIndex={-1}
        data-place={sort==="votes" && votes > 0 && i < 3 ? i+1 : undefined} data-leader={leads} data-picked={pick===slug} className={podium && i < 3 ? `${s.row} ${s.winner}` : s.row}
        style={{ "--share": votes / mostVotes } as CSSProperties}>
        <div className={s.rank}>{sort==="votes" ? formatNumber(i+1) : "·"}</div>
        <Link className={s.project} href={projectPath(slug)} onClick={()=>track("vibe_project_open",{project_id:slug})}>
          <ProjectIcon size="sm" project={{name,slug,images:imageUrl ? [{id:slug,url:imageUrl,kind:"icon"}] : []}}/>
          <div><bdi>{name}</bdi><small><bdi>@{maker.handle}</bdi></small><p dir="auto">{entry.tagline}</p></div>
        </Link>
        <div className={s.facts}>
          {leads && !closed && <strong className={s.leads}><Trophy size={14} aria-hidden/>{t("On track for the $20")}</strong>}
          <small className={s.qualification} data-ready={entry.eligible} data-held={held}>
            <span className={s.pips} aria-hidden="true">{[0,1].map(n => <i key={n} data-on={n < given}/>)}</span>
            {entry.eligible ? t("Eligible") : held ? t("Tests left to take first place: {count}", {count:formatNumber(2-given)}) : t("Reviews given: {count}/2", {count:formatNumber(given)})}
          </small>
        </div>
        <div className={s.rowActions}>
          <button className={s.vote} data-unit={t("votes")} data-voted={voted} data-fresh={votedSlug===slug} aria-label={`${title} · ${name} · ${formatNumber(votes)} ${t("votes")}`} title={title} aria-disabled={!active || !canVote || !!pending}
            onClick={()=>{ if (active && canVote && !pending) submit("votes",slug); }}>
            {voted ? <Check size={17}/> : <ArrowUp size={17}/>} {pending===slug ? "…" : formatNumber(votes)}
          </button>
          <Link className={s.feedback} aria-label={[t(entry.mine ? "Request feedback" : "Give feedback"), name, t("Reviewers: {count}", {count:formatNumber(entry.testerCount ?? 0)})].join(" · ")}
            data-done={entry.reviewed} href={projectPath(slug)+"#comments"} onClick={()=>track("vibe_feedback_open",{project_id:slug,method:entry.mine?"owner":"tester"})}>
            {entry.reviewed ? <Check size={16}/> : <MessageSquare size={16}/>}{t("Feedback")}{!!entry.testerCount && <b>{formatNumber(entry.testerCount)}</b>}
          </Link>
          <Share entry={entry}/>
        </div>
        {votedSlug === slug && voted && <small className={s.thanks} role="status">{message}</small>}
      </motion.li>;
    })}
      {active && !offline && !mine && !removed && board.entries.length < 3 && <li className={s.open}>
        <span className={s.rank} aria-hidden="true">{formatNumber(board.entries.length+1)}</span>
        <p>{t(board.entries.length ? "This spot is open for your project." : "Be the first to enter your project.")}</p>
        <button className="button" onClick={showEntry}>{t("Claim this spot")}</button>
      </li>}
    </ol>
    <details className={s.rules} id="cup-rules" ref={rules}>
      <summary>{t("How to enter & vote")}</summary>
      <ul>
        <li>{t("Sign in as the primary owner. Enter one project built with AI coding tools, new or already published.")}</li>
        <li>{t("Cast one permanent vote per project here. Owners can’t vote for their own projects. Regular product votes don’t count.")}</li>
        <li>{t("Entry and voting close together. Earlier entries win ties. Fake votes and duplicate accounts are disallowed.")}</li>
        <li>{t("Repeated votes from one browser or mailbox wait for a manual check. We can remove fake votes or a project that broke the rules.")}</li>
        <li>{t("To find duplicate accounts, we keep a scrambled code of the browser and network with each vote and entry. We delete it 30 days after the cup.")}</li>
        <li>{t("You can withdraw or change projects until the deadline. Cup votes and entry time do not carry over.")}</li>
        <li>{t("During the cup, leave a new public comment on each of two different vhouse projects. Projects outside the cup count. Your own and co-owned projects do not.")}</li>
        <li>{t("Describe what you tested and the result in at least 40 characters per comment. Replies, duplicate text, hidden comments, repeated words and spam do not count.")}</li>
        <li>{t("After verification, the eligible primary owner with the most valid votes wins $20. At least one vote is required. If nobody qualifies, there is no winner.")}</li>
        <li>{t("Projects whose maker finished both tests rank above the rest. Votes decide the order after that.")}</li>
        <li>{t("Telegram is optional and gives no extra votes.")}</li>
      </ul>
    </details>
  </div>;
}
