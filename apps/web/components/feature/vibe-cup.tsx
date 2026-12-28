"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp, ArrowUpRight, Check, Link2, Plus, Trophy } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useRouter } from "../../lib/locale-navigation";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { track } from "../../lib/product-events";
import Link from "../ui/locale-link";
import { FilterSelect } from "../ui/select";
import { LoadError } from "./shared";
import { ProjectIcon } from "./project-icon";
import { CupArt } from "./cup-art";
import { countdownParts } from "../../lib/cup-countdown";
import s from "./vibe-cup.module.css";

type Choice = { slug: string; name: string };
type Entry = Choice & {
  tagline: string; imageUrl: string | null; maker: { name: string; handle: string };
  entryId?: string; votes: number; voted: boolean; mine: boolean; canVote: boolean;
};
type Board = {
  startsAt: string; endsAt: string; now: string; signedIn: boolean;
  entries: Entry[]; choices: Choice[];
};
const tehran = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran",
});
const pickPath = (slug: string) => "/vibe?pick=" + encodeURIComponent(slug);

function Clock({ target, now, label }: { target: number; now: number; label: string }) {
  const t = useTranslator();
  const fa = useLocale() === "fa";
  const { formatDateTime, formatNumber } = useFormats();
  const units = fa ? ["روز", "ساعت", "دقیقه", "ثانیه"] : ["d", "h", "m", "s"];
  const parts = countdownParts(target, now);
  return <div className={s.clock}>
    {label !== "Ended" && <div role="timer">{parts.map((n,i) => <span key={i}>{formatNumber(n).padStart(2, fa ? "۰" : "0")}<small>{units[i]}</small></span>)}</div>}
    <time dateTime={new Date(target).toISOString()}>{t(label)} {fa ? formatDateTime(new Date(target).toISOString()) : tehran.format(target)} {t("Tehran")}</time>
  </div>;
}

function Share({ entry, full }: { entry?: Entry; full?: boolean }) {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(timeout);
  }, [copied]);
  const label = copied ? t("Link copied") : entry ? t("Copy voting link for {name}", { name: entry.name }) : t("Copy cup link");
  return <button aria-label={label} title={label} className={s.share} onClick={async () => {
    const url = location.origin + (entry ? pickPath(entry.slug) : "/vibe");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("vibe_share", { project_id: entry?.slug });
    } catch { window.prompt(t("Copy link"), url); }
  }}>{copied ? <Check size={18}/> : <Link2 size={18}/>}{full && (entry && !copied ? t("Copy voting link") : label)}</button>;
}

function useScoreboard() {
  const t = useTranslator();
  const [board, setBoard] = useState<Board>();
  const [now, setNow] = useState(0);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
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
    } catch {
      if (current === revision.current) setOffline(true);
    } finally { loading.current = false; }
  }, [accept]);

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
    if (!board?.signedIn) return router.push(login);
    writing.current = true;
    revision.current++;
    setPending(slug);
    setMessage("");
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
        entries: "You’re in! Share your voting link.",
        replace: "Project changed. Share your new voting link.",
        withdraw: "You left the cup. Your project is still published.",
      };
      setMessage(t(messages[action]));
      if (changing) router.replace("/vibe", { scroll: false });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) router.push(login);
      else setMessage(error instanceof ApiError ? error.message : t("Could not confirm. Check the standings and try again."));
    } finally {
      writing.current = false;
      setPending("");
    }
  }
  return { board, now, offline, refresh, submit, pending, message };
}

export function VibeCup({ project, enter, pick }: { project: string; enter: boolean; pick: string }) {
  const t = useTranslator();
  const { board, now, offline, refresh, submit, pending, message } = useScoreboard();
  const fa = useLocale() === "fa";
  const { formatNumber } = useFormats();
  const [open, setOpen] = useState(enter || !!project);
  const [choice, setChoice] = useState(project);
  const [change, setChange] = useState<{ id: string; action: "replace" | "withdraw" }>();
  const reduced = useReducedMotion();
  const focused = useRef(false);
  const mine = board?.entries.find(e => e.mine);
  const start = Date.parse(board?.startsAt ?? "");
  const end = Date.parse(board?.endsAt ?? "");
  const upcoming = now < start;
  const closed = now >= end;
  const active = !!board && !upcoming && !closed;
  const choices = board?.choices.filter(e => e.slug !== mine?.slug) ?? [];
  const selected = choices.some(e => e.slug === choice) ? choice : "";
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
  }, [board, mine, project, selected]);

  async function confirm(action: "entries" | "replace" | "withdraw") {
    if (action !== "entries" && !mine?.entryId) return;
    if (await submit(action, action === "withdraw" ? mine!.slug : selected, mine?.entryId)) {
      setOpen(false);
      setChoice("");
      setChange(undefined);
    }
  }
  useEffect(() => {
    if (pick && board && !focused.current) {
      const row = document.getElementById("cup-" + pick);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "center" });
      focused.current = true;
    }
  }, [board, pick]);

  return <div className={`shell ${s.cup}`}>
    <header className={s.hero}>
      <div className={s.art}><CupArt/></div>
      <div className={s.kicker}><Trophy size={15}/> {t("VHOUSE / COMMUNITY CHALLENGE")}</div>
      <h1>{fa ? <>جام <em>وایب‌کد</em></> : <>Vibe Coding <em>Cup</em></>}</h1>
      <p>{fa ? <>۳ سازندهٔ برتر، هر کدام <strong>۲۰ دلار نقدی</strong> · مجموعاً ۶۰ دلار</> : <>Top 3 makers win <strong>$20&nbsp;each</strong> · $60 total</>}</p>
      {board && <Clock target={upcoming ? start : end} now={now} label={upcoming ? "Starts" : closed ? "Ended" : "Ends"}/>}
      <div className={s.actions}>
        {active && (mine ? <a href={"#cup-"+mine.slug} className={s.primary}>{t("Your entry ↓")}</a> :
          !board.signedIn ? <Link className={s.primary} href="/login?next=%2Fvibe%3Fenter%3D1" onClick={()=>track("vibe_enter_click")}><Plus size={18}/>{t("Enter a project")}</Link> :
          <button className={s.primary} aria-expanded={open} onClick={()=>{setOpen(!open); track("vibe_enter_click");}}>{open ? t("Cancel") : <><Plus size={18}/>{t("Enter a project")}</>}</button>)}
        <Share entry={mine} full/>
      </div>
    </header>
    {active && board.signedIn && (mine?.entryId || open) && <section className={s.join}>
      {mine?.entryId ? <>
        <h2><bdi>{mine.name}</bdi> · {formatNumber(mine.votes)} {t("votes")}</h2>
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
        <p>{t("Choose an existing project or publish a new one. Every entry starts with zero cup votes.")}</p>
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
    <details className={s.rules}>
      <summary>{t("How to enter & vote")}</summary>
      <ul>
        <li>{t("Sign in as the primary owner. Enter one project built with AI coding tools, new or already published.")}</li>
        <li>{t("Cast one permanent vote per project here. Owners can’t vote for their own projects. Regular product votes don’t count.")}</li>
        <li>{t("Entry and voting close together. Earlier entries win ties. Fake votes and duplicate accounts are disallowed.")}</li>
        <li>{t("You can withdraw or change projects until the deadline. Cup votes and entry time do not carry over.")}</li>
        <li>{t("After review, each of the top three projects’ primary owners receives $20 cash.")}</li>
      </ul>
    </details>
    <div className={s.heading}><h2>{t("Leaderboard")}</h2>
      {active && !offline && <span title={t("Updates every 5 seconds")}>{fa ? "زنده" : "Live"}</span>}
      {board && <small>{formatNumber(board.entries.length)} {t(board.entries.length === 1 ? "project" : "projects")}</small>}
    </div>
    {closed && <p>{t("Voting has closed. Standings are subject to review.")}</p>}
    {offline ? <LoadError onRetry={refresh}>{t("Standings unavailable or out of date.")}</LoadError> : !board && <p role="status">{t("Loading standings…")}</p>}
    {board && !board.entries.length && <p className={s.empty}>{active ? t("Be the first to enter your project.") : t("No entries yet.")}</p>}
    <p role="status" className={s.message}>{message}</p>
    <ol className={s.board}>{board?.entries.map((entry,i) => {
      const { slug, name, imageUrl, maker, voted, votes, canVote } = entry;
      const title = voted ? t("Voted") : !canVote ? t("Own project") : t("Vote");
      return <motion.li layout={reduced ? false : "position"} transition={{ duration: .35 }} key={slug} id={"cup-"+slug} tabIndex={-1} data-picked={pick===slug} className={s.row}>
        <div className={s.rank}>{formatNumber(i+1)}</div>
        <Link className={s.project} href={"/projects/"+encodeURIComponent(slug)}>
          <ProjectIcon size="sm" project={{name,slug,images:imageUrl ? [{id:slug,url:imageUrl,kind:"icon"}] : []}}/>
          <div><bdi>{name}</bdi><small><bdi>@{maker.handle}</bdi></small><p dir="auto">{entry.tagline}</p></div>
        </Link>
        <Share entry={entry}/>
        <button className={s.vote} data-voted={voted} aria-label={`${title} · ${name} · ${formatNumber(votes)} ${t("votes")}`} title={title} aria-disabled={!active || !canVote || !!pending}
          onClick={()=>{ if (active && canVote && !pending) submit("votes",slug); }}>
          {voted ? <Check size={15}/> : <ArrowUp size={15}/>} {pending===slug ? "…" : formatNumber(votes)}
        </button>
        {i===2 && board.entries.length>3 && <div className={s.cut}>{t("Prize cutoff")}</div>}
      </motion.li>;
    })}</ol>
  </div>;
}
