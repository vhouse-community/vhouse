"use client";

import { useEffect, useRef, useState } from "react";
import { createCup, rings, type CupHandle } from "./cup-scene";
import s from "./cup-art.module.css";

const meridian = (angle: number) => rings.map(([r,y]) => [r*Math.cos(angle),y+r*.21*Math.sin(angle)].map(n => n.toFixed(2)).join(",")).join(" ");

/** Static drawing, shown until the canvas is ready and wherever it cannot run. */
function StillCup() {
  return <svg viewBox="0 0 360 280" fill="none" stroke="#d5fa62" aria-hidden="true">
    <g transform="rotate(-18 180 140)" strokeWidth=".8">
      <ellipse cx="180" cy="140" rx="178" ry="51" opacity=".45"/>
      <ellipse cx="180" cy="140" rx="168" ry="45" strokeDasharray="2 6" opacity=".7"/>
    </g>
    <g transform="translate(180 0) rotate(9 0 140)">
      {[1,-1].map(side => <path key={side} transform={`scale(${side} 1)`} strokeWidth="1.5" fill="#35451c"
        d="M75 68 Q146 43 90 107 Q75 124 48 129 L58 117 Q90 106 97 77 L74 82 Z"/>)}
      <polygon fill="#273512" stroke="none" points={[...rings.map(([r,y])=>[r,y]),...rings.map(([r,y])=>[-r,y]).reverse()].join(" ")}/>
      {rings.map(([r,y],i) => <ellipse key={y} rx={r} ry={(r*.21).toFixed(2)} cy={y} strokeWidth={i===0?2:1} opacity={i===0?1:.7}/>)}
      {Array.from({ length: 19 }, (_,i) => <polyline key={i} strokeWidth=".9" points={meridian(Math.PI/18*i)}/>)}
      <ellipse rx="75" ry="15" cy="52" fill="#142009" strokeWidth="2"/>
    </g>
  </svg>;
}

/** The cup turns on its own. With a `label` it is a button: drag to throw it, press to spin it. */
export function CupArt({ label }: { label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cup = useRef<CupHandle | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mount = () => {
      cup.current?.dispose();
      cup.current = canvas.current && createCup(canvas.current, reduced.matches);
      setLive(!!cup.current);
    };
    mount();
    reduced.addEventListener("change", mount);
    return () => {
      reduced.removeEventListener("change", mount);
      cup.current?.dispose();
      cup.current = null;
    };
  }, []);

  const art = <><StillCup/><canvas ref={canvas} aria-hidden="true"/></>;
  if (!label) return <span className={s.cup} data-live={live} aria-hidden="true">{art}</span>;

  const release = () => { start.current = null; cup.current?.dragEnd(); };
  return <button type="button" className={s.cup} data-live={live} aria-label={label} title={label}
    onClick={event => { if (!event.detail || !dragged.current) cup.current?.kick(); }}
    onPointerDown={event => {
      dragged.current = false;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      start.current = { x: event.clientX, y: event.clientY };
    }}
    onPointerMove={event => {
      const from = start.current;
      if (from && event.buttons) {
        // Wait for a real drag, so a press keeps the current spin.
        if (!dragged.current && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6) {
          dragged.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          cup.current?.dragStart(event.clientX);
        }
        if (dragged.current) cup.current?.dragMove(event.clientX);
        return;
      }
      if (event.pointerType !== "mouse") return;
      const box = event.currentTarget.getBoundingClientRect();
      cup.current?.pointer(((event.clientX - box.left) / box.width - .5) * 2, ((event.clientY - box.top) / box.height - .5) * 2);
    }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
    onPointerLeave={() => cup.current?.pointer(0, 0)}>{art}</button>;
}
