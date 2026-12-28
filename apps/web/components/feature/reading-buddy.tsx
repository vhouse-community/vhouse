"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useMotionValue } from "motion/react";
import { Coffee, Flame, Minus, X } from "lucide-react";
import { usePathname } from "../../lib/locale-navigation";
import { useTranslator } from "../ui/locale-provider";
import { Mug, Lighter, CigaretteStick, Orbit } from "./reading-buddy/gear";
import { Smoke } from "./reading-buddy/smoke";
import { season } from "../../lib/season";
import { BuddyHat } from "../season/christmas";
import styles from "./reading-buddy.module.css";

type Mood = "idle" | "coffee" | "sip" | "cigarette" | "lighting" | "lit" | "rest";
type Position = { x: number; y: number };
const storageKey = "vhouse:reading-buddy";
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, Math.max(min, max)));
const bottomSpace = (width: number) => width < 600 ? 230 : 158;
/** The area the buddy can sit in: the window without the desktop sidebar, which is on the right in Persian. */
function area() {
  const page = getComputedStyle(document.body);
  return {
    left: 12 + (parseFloat(page.paddingLeft) || 0), right: window.innerWidth - 104 - (parseFloat(page.paddingRight) || 0),
    bottom: window.innerHeight - bottomSpace(window.innerWidth), width: window.innerWidth, height: window.innerHeight,
  };
}

export function ReadingBuddy() {
  // The floating launcher would obscure the benchmark axes and values.
  const path = usePathname();
  return path === "/tools/benchmarks" || path === "/vibe" ? null : <Buddy />;
}

function Buddy() {
  const t = useTranslator();
  const [reduced, setReduced] = useState(true);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [mood, setMood] = useState<Mood>("idle");
  const [viewport, setViewport] = useState({ left: 12, right: 0, bottom: 0, width: 0, height: 0 });
  const [position, setPosition] = useState<Position>({ x: 20, y: 20 });
  const x = useMotionValue(20);
  const y = useMotionValue(20);
  const ember = useRef<SVGCircleElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const miniRef = useRef(false);

  function persist(next: Position, minimized = miniRef.current) {
    try { localStorage.setItem(storageKey, JSON.stringify({ ...next, mini: minimized })); } catch { /* Optional preference. */ }
  }
  function move(next: Position) {
    const { left, right, bottom } = area();
    const bounded = { x: clamp(next.x, left, right), y: clamp(next.y, 12, bottom) };
    x.set(bounded.x);
    y.set(bounded.y);
    setPosition(bounded);
    persist(bounded);
  }
  useEffect(() => {
    let saved: Partial<Position> & { mini?: boolean } = {};
    try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}") ?? {}; } catch { /* Storage may be unavailable. */ }
    const { left, right, bottom } = area();
    const initial = {
      x: clamp(typeof saved.x === "number" && Number.isFinite(saved.x) ? saved.x : 20, left, right),
      y: clamp(typeof saved.y === "number" && Number.isFinite(saved.y) ? saved.y : bottom, 12, bottom),
    };
    x.set(initial.x); y.set(initial.y); setPosition(initial);
    miniRef.current = saved.mini === true;
    setMini(miniRef.current);
    setReady(true);
    function resize() {
      const box = area();
      setViewport(box);
      const next = { x: clamp(x.get(), box.left, box.right), y: clamp(y.get(), 12, box.bottom) };
      x.set(next.x); y.set(next.y); setPosition(next);
    }
    resize();
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); };
  }, [x, y]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (mood === "lighting") timer.current = setTimeout(() => setMood("lit"), 850);
    if (mood === "lit") timer.current = setTimeout(() => setMood("cigarette"), 45_000);
    if (mood === "sip") timer.current = setTimeout(() => setMood("coffee"), 2400);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [mood]);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus();
    function dismiss(event: PointerEvent) {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !launcher.current?.parentElement?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function close() { setOpen(false); launcher.current?.focus(); }
  function minimize() {
    setMood("idle"); setOpen(false); setMini(true); miniRef.current = true;
    persist({ x: x.get(), y: y.get() }, true);
    launcher.current?.focus();
  }
  function keyboardMove(event: KeyboardEvent<HTMLButtonElement>) {
    const delta: Record<string, Position> = { ArrowLeft: { x: -20, y: 0 }, ArrowRight: { x: 20, y: 0 }, ArrowUp: { x: 0, y: -20 }, ArrowDown: { x: 0, y: 20 } };
    if (!delta[event.key]) return;
    event.preventDefault();
    move({ x: x.get() + delta[event.key].x, y: y.get() + delta[event.key].y });
  }
  if (!ready) return null;
  const smoking = ["cigarette", "lighting", "lit"].includes(mood);
  const coffee = mood === "coffee" || mood === "sip";
  const status = mood === "lighting" ? "Lighting up…" : mood === "lit" ? "A little smoke break." : mood === "sip" ? "One sip. Back to the good stuff." : coffee ? "Coffee and a good read." : smoking ? "Got a light?" : mood === "rest" ? "Quiet company. Keep reading." : "A little company while you explore.";
  const panelWidth = Math.min(284, viewport.width - 24);

  return <>
    {mood === "lit" && !reduced && <Smoke source={ember} />}
    <motion.aside className={styles.buddy} aria-label={t("Reading buddy")} style={{ x, y }} drag dragMomentum={false} dragElastic={0}
      dragConstraints={{ left: viewport.left, top: 12, right: viewport.right, bottom: viewport.bottom }}
      onDragStart={() => setOpen(false)} onDragEnd={() => move({ x: x.get(), y: y.get() })}
      onKeyDown={event => { if (event.key === "Escape") close(); }}>
      <button ref={launcher} type="button" className={`${styles.launcher} ${mini ? styles.mini : ""}`} aria-label={t(open ? "Close buddy menu" : "Open buddy menu")} aria-expanded={open} aria-controls="reading-buddy-menu"
        onKeyDown={keyboardMove}
        onClick={() => { if (mini) { setMini(false); miniRef.current = false; persist({ x: x.get(), y: y.get() }, false); } setOpen(!open); }}>
        {mini ? <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><path d="M2 6h8l6 12 6-12h8L19 28h-7Z" fill="currentColor" /></svg> : <svg viewBox="0 0 120 112" className={`${styles.character} ${styles[mood]}`} aria-hidden="true">
          <ellipse cx="60" cy="101" rx="33" ry="5" fill="currentColor" opacity=".1" />
          <g className={styles.body}>
            <path d="m37 83-4 12 14 1 4-12m17-1 4 13 14-2-6-12" fill="#58636a" stroke="#242a32" strokeWidth="3" />
            <path d="m32 95 14 1m27 0 12-2" stroke="#bc99ff" strokeWidth="4" strokeLinecap="round" />
            <path d="m30 61-9 7 2 10m64-19 10 5 1 10" fill="none" stroke="#67727b" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M16 31q-3-7 5-9l16-3q6-1 9 5l12 23 14-28q2-4 7-4l17 1q8 1 5 8L81 78q-4 10-13 12l-18 2q-9 0-13-10Z" fill="#92af35" stroke="#283428" strokeWidth="2.5" />
            <path d="m18 28 20-5 18 34 4-1 17-36 20 1-24 53-32 6Z" fill="#d5fa62" />
            <path d="m22 28 14-3 8 15m33-10 4-7 11 1" stroke="#f4ffc5" strokeWidth="3" fill="none" strokeLinecap="round" />
            <path d="M34 53q0-5 6-5l41-5q7-1 5 6l-4 13q-2 5-7 6l-29 3q-6 0-8-5Z" fill="#18272d" stroke="#788f40" strokeWidth="2" />
            <g className={styles.eyes} stroke="#bafbd5" strokeWidth="4" fill="none" strokeLinecap="round"><path d="m45 56 4 3-3 4m20-8 4 3-3 4" /></g>
            <path d="m52 77 5 7 7-11" stroke="#38482c" strokeWidth="3" fill="none" />
            <circle cx="73" cy="75" r="2" fill="#ad8ef5" />
            {season && <BuddyHat />}
            {coffee && <g className={styles.cup}>
              <g transform="translate(53 67)"><Mug /></g>
              <path className={styles.steam} d="M61 65q-5-5 0-11m9 10q5-5 0-11" fill="none" stroke="#b1bdb7" strokeWidth="2" strokeLinecap="round" />
              <path d="m48 82 8 2" stroke="#79888e" strokeWidth="6" strokeLinecap="round" />
            </g>}
            {smoking && <g>
              <g transform="translate(63 68) rotate(9)"><CigaretteStick lit={mood === "lit"} tip={ember} /></g>
              {mood === "lighting" && <g className={styles.lighter}>
                <g transform="translate(86 79) scale(.8)"><Lighter /></g>
                <path className={styles.flame} d="M94 82C83 76 94 69 94 63c1 9 11 13 0 19" fill="#ffa646" /><path d="M94 81q-5-4 0-10 5 7 0 10" fill="#fff1ad" />
              </g>}
            </g>}
            {mood === "rest" && <g className={styles.zzz}><g transform="translate(77 -4) scale(.9)"><Orbit /></g></g>}
          </g>
        </svg>}
        {!mini && <span className={styles.name}>{t("Little break")}</span>}
      </button>
    </motion.aside>
    <AnimatePresence>
      {open && <motion.div ref={panel} id="reading-buddy-menu" role="region" aria-label={t("Buddy activities")} className={styles.panel}
        style={{ width: panelWidth, left: clamp(position.x, 12, viewport.width - panelWidth - 12), top: clamp(position.y > 370 ? position.y - 346 : position.y + 110, 12, viewport.height - 346) }}
        initial={{ opacity: 0, y: reduced ? 0 : 10, scale: reduced ? 1 : .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: reduced ? 1 : .96 }} transition={{ duration: reduced ? 0 : .18 }}
        onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
        <div className={styles.panelHeader}><div><span className={styles.eyebrow}>VHOUSE / {t("SIDEKICK")}</span><h2>{t("Take a little break")}</h2></div><button type="button" className={styles.iconButton} onClick={close} aria-label={t("Close buddy menu")}><X size={17} /></button></div>
        <p className={styles.status} role="status">{t(status)}</p>
        <div className={styles.activities}>
          <button type="button" aria-pressed={coffee} onClick={() => setMood("coffee")}><svg width="45" height="34" viewBox="-4 -3 48 40" aria-hidden="true"><Mug /></svg><span>{t("Coffee")}</span></button>
          <button type="button" aria-pressed={smoking} onClick={() => setMood("cigarette")}><svg width="45" height="34" viewBox="-4 -3 48 40" aria-hidden="true"><g transform="translate(4 5) rotate(-12 14 12)"><Lighter /></g><g transform="translate(9 29) rotate(-20)"><CigaretteStick /></g></svg><span>{t("Cigarette")}</span></button>
          <button type="button" aria-pressed={mood === "rest"} onClick={() => setMood("rest")}><svg width="45" height="34" viewBox="-4 -3 48 40" aria-hidden="true"><Orbit /></svg><span>{t("Daydream")}</span></button>
        </div>
        <div className={styles.actionArea}>
          {coffee ? <button type="button" className={styles.action} disabled={mood === "sip"} onClick={() => setMood("sip")}><Coffee size={17} />{t(mood === "sip" ? "Enjoying…" : "Take a sip")}</button>
            : smoking ? <button type="button" className={`${styles.action} ${styles.warm}`} disabled={mood === "lighting"} onClick={() => setMood(mood === "lit" ? "cigarette" : "lighting")}><Flame size={18} />{t(mood === "lighting" ? "Lighting up…" : mood === "lit" ? "Put it out" : "Flick the lighter")}</button>
            : <p>{t(mood === "rest" ? "No rush. I'll be right here." : "Pick a small ritual. Make yourself at home.")}</p>}
        </div>
        <div className={styles.panelFooter}><span><span className={styles.dot} />{t("Here for the good reads")}</span><button type="button" onClick={minimize} aria-label={t("Minimize buddy")} title={t("Minimize buddy")}><Minus size={17} /></button></div>
      </motion.div>}
    </AnimatePresence>
  </>;
}
