"use client";

import { useId } from "react";
import type { Project } from "../../lib/types";
import styles from "./project-art.module.css";

const codeLines = [
  [21, 52, 78, 19], [42, 73, 40, 48], [43, 57, 92, 12],
  [22, 46, 37, 59], [42, 81, 42, 27], [42, 51, 63, 21], [22, 52, 28, 28],
];

function CodeArt({ signal }: { signal: boolean }) {
  const grid = useId();
  return (
    <>
      <defs>
        <pattern id={grid} width="19" height="19" patternUnits="userSpaceOnUse">
          <path d="M19 0H0v19" fill="none" stroke="#3B3161" strokeOpacity=".45" />
        </pattern>
      </defs>
      <path d="M0 0h360v190H0z" fill="#1B1731" />
      <path d="M0 0h360v190H0z" fill={`url(#${grid})`} />
      <circle cx="182" cy="94" r="112" fill="none" stroke="#5C488C" opacity=".54" />
      <circle cx="182" cy="94" r="144" fill="none" stroke="#5C488C" opacity=".42" />
      <g transform="rotate(-7 180 101)">
        <rect x="51" y="44" width="261" height="124" rx="8" fill="#150F28" opacity=".65" />
        <rect x="48" y="39" width="261" height="124" rx="7" fill="#6B55AC" />
        <rect x="42" y="33" width="261" height="124" rx="7" fill="#161327" stroke="#A68BE1" />
        <path d="M42.5 42a8.5 8.5 0 0 1 8.5-8.5h243a8.5 8.5 0 0 1 8.5 8.5v11h-260Z" fill="#242038" />
        <path d="M43 53h259" stroke="#4A3D69" />
        <circle cx="54" cy="43.5" r="2" fill="#F993AF" />
        <circle cx="62" cy="43.5" r="2" fill="#E7BF7D" />
        <circle cx="70" cy="43.5" r="2" fill="#B1D77E" />
        <text x="171" y="45" textAnchor="middle" fill="#B4A7CF" fontSize="6" fontFamily="monospace">hamnevesht.md</text>
        <path d="M76 53v103m111-103v103" stroke="#363046" />
        <path d="M52 64h14m-14 8h9m-9 8h12m-12 8h10m-10 8h12m-12 8h7" stroke="#6D5B92" strokeWidth="2" />
        <g className={styles.codeLines}>
          {codeLines.map(([a, b, c, d], i) => (
            <g key={i} transform={`translate(85 ${69 + i * 11}) scale(.56 1)`}>
              <path d={`M0 0h${a}m4 0h${d}`} stroke={i % 2 ? "#B49BFA" : "#E8A5D2"} strokeWidth="2" />
              <path d={`M0 4h${b}m5 0h${c / 2}`} stroke={i % 2 ? "#89D6C1" : "#736591"} strokeWidth="1.3" />
            </g>
          ))}
        </g>
        <text x="198" y="75" fill="#EEE7FC" fontSize="12" fontWeight="bold" fontFamily="monospace"># Hello!</text>
        <path d="M198 85h79m-79 6h84m-84 6h61m-61 13h86m-86 6h67m-67 6h79" stroke="#87799D" strokeWidth="1.6" />
        <rect x="198" y="132" width="31" height="10" rx="2" fill="#59458C" />
        <path d="M204 137h18" stroke="#D0BDFB" />
      </g>
      <path d="m25 123 6 0m-3-3v6m298-39h12m-6-6v12m-54 74h8m-4-4v8" stroke="#AF93EC" opacity=".65" />
      {signal && <g className={styles.signal} stroke="#89f3de" fill="none">
        <path d="M11 148h45l13-18 14 25 18-34 16 27h28m85-8h20l13-26 15 33 17-23 13 16h42" strokeWidth="1.5" />
        <circle cx="11" cy="148" r="2" /><circle cx="350" cy="140" r="2" />
      </g>}
    </>
  );
}

function WorkspaceArt({ orbit }: { orbit: boolean }) {
  const grid = useId();
  return (
    <>
      <defs>
        <pattern id={grid} x="5" y="10" width="13" height="13" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".8" fill="#607151" opacity=".55" />
        </pattern>
      </defs>
      <path d="M0 0h360v190H0z" fill="#202D23" />
      <path d="M0 0h360v190H0z" fill={`url(#${grid})`} />
      <path d="M0 162C136 203 193 38 360 47M0 174C136 215 193 50 360 59M0 186C136 227 193 62 360 71" fill="none" stroke="#597B56" opacity=".56" />
      <g transform="rotate(7 176 99)">
        <rect x="58" y="35" width="249" height="123" rx="8" fill="#0F1C15" opacity=".6" />
        <rect x="52" y="29" width="250" height="123" rx="7" fill="#CADEAC" />
        <rect x="52" y="29" width="250" height="23" rx="7" fill="#E7F0D8" />
        <path d="M52 49h250" stroke="#A8BB8E" />
        <circle cx="63" cy="39" r="1.8" fill="#78A16D" /><circle cx="70" cy="39" r="1.8" fill="#78A16D" /><circle cx="77" cy="39" r="1.8" fill="#78A16D" />
        <path d="M91 50v102" stroke="#AAC38F" />
        <path d="M61 63h20m-20 9h15m-15 9h19m-19 9h12m-12 9h21" stroke="#79906D" strokeWidth="1.8" />
        <text x="102" y="68" fill="#213E2B" fontSize="11" fontWeight="bold" fontFamily="sans-serif">Builder workspace</text>
        <g className={styles.documents}>
          <g fill="#E3EED4">
            <rect x="102" y="78" width="59" height="61" rx="3" />
            <rect x="166" y="78" width="59" height="61" rx="3" />
            <rect x="230" y="78" width="59" height="61" rx="3" />
          </g>
          <g strokeWidth="2" strokeLinecap="round">
            <path d="M108 88h21m43 0h26m38 0h15" stroke="#668255" />
            <path d="M111 107h26m-26 5h33m-33 14h20m44-19h32m-32 5h25m-25 14h20m44-19h28m-28 5h33m-33 14h21" stroke="#8AA174" />
          </g>
          <rect x="108" y="98" width="8" height="3" rx="1.5" fill="#81A2A4" />
          <rect x="172" y="98" width="12" height="3" rx="1.5" fill="#E5AD72" />
          <rect x="236" y="98" width="11" height="3" rx="1.5" fill="#77B271" />
        </g>
      </g>
      <g fill="#CBE7A4">
        <path d="m39 57 2.4 5.6 5.6 2.4-5.6 2.4L39 73l-2.4-5.6L31 65l5.6-2.4Z" />
        <path d="m318 121 1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8Z" opacity=".8" />
      </g>
      {orbit && <g className={styles.orbit} transform="rotate(-13 180 95)" fill="none" stroke="#d2edab">
        <ellipse cx="180" cy="95" rx="171" ry="55" strokeDasharray="18 5 2 5" />
      </g>}
    </>
  );
}

const sprite = [
  "......xxxx......",
  ".....xaaax......",
  "....xaabbax.....",
  "...xaaaabbax....",
  "..xaabbbbbaax...",
  ".xaabbbcbaaaax..",
  "xaabbbccbaaaaax.",
  "xabbcccbbaaaaax.",
  "xabbccccbbbaaax.",
  "xaabbbbccccbbax.",
  ".xaaabbbcccbbx..",
  "..xxaaabbbaxx...",
  "....xaabaxx.....",
  ".....xaxx.......",
  "......x.........",
];

function PixelArt() {
  const grid = useId();
  const colors = { x: "#321D1B", a: "#F2A981", b: "#FFD7A6", c: "#FAF0C4" };
  return (
    <>
      <defs>
        <pattern id={grid} width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="3" height="3" fill="#61434B" opacity=".15" />
          <rect x="3" y="3" width="3" height="3" fill="#61434B" opacity=".15" />
        </pattern>
      </defs>
      <path d="M0 0h360v190H0z" fill="#432626" />
      <path d="M8 143h34v29H8zm315-109h29v24h-29zM17 25h29v25H17zm313 112h20v28h-20z" fill="#774638" />
      <path d="M10 148h22v18H10zm319-110h23v17h-23zM17 29h23v17H17zm319 108h14v19h-14z" fill="#9B5740" />
      <g transform="rotate(-5 180 98)">
        <rect x="62" y="36" width="247" height="128" rx="6" fill="#1F1011" opacity=".6" />
        <rect x="52" y="30" width="247" height="128" rx="5" fill="#21171B" stroke="#BA8470" />
        <path d="M53 45h245" stroke="#765753" />
        <circle cx="61" cy="37" r="1.6" fill="#D38277" /><circle cx="67" cy="37" r="1.6" fill="#D5A279" /><circle cx="73" cy="37" r="1.6" fill="#A4B190" />
        <text x="174" y="39" textAnchor="middle" fill="#DDB29E" fontSize="6" fontFamily="monospace">pixelbaz / untitled.png</text>
        <path d="M77 45v112m176-112v112" stroke="#765753" />
        <rect x="80" y="48" width="170" height="107" fill="#B19291" />
        <rect x="80" y="48" width="170" height="107" fill={`url(#${grid})`} />
        <g className={styles.pixels}>
          {sprite.map((row, y) => Array.from(row, (color, x) => color === "." ? null : (
            <rect key={`${x},${y}`} x={134 + x * 4.6} y={66 + y * 4.6} width="4.8" height="4.8" fill={colors[color as keyof typeof colors]} />
          )))}
        </g>
        <path d="M110 77h10m-5-5v10m90 48h10m-5-5v10m-5-58h6m-3-3v6" stroke="#FFF0DA" />
        <path d="M62 56h8v8h-8zm0 15h8v8h-8zm0 15h8v8h-8zm0 15h8v8h-8zm0 15h8v8h-8z" fill="#765753" />
        <g>
          {["#321D1B", "#855652", "#F2A981", "#FFD7A6", "#FAF0C4", "#D68463", "#BC7BB1", "#8778AF", "#6B9E94"].map((color, i) => (
            <rect key={color} x={259 + i % 3 * 11} y={59 + Math.floor(i / 3) * 11} width="9" height="9" rx=".7" fill={color} />
          ))}
          <path d="M259 101h30m-30 6h25m-25 6h28m-28 6h13" stroke="#936F66" strokeWidth="2" />
        </g>
      </g>
      <path d="M23 86h4v4h-4zm-4 4h4v4h-4zm8 0h4v4h-4zm-4 4h4v4h-4zm302 5h4v4h-4zm-4 4h4v4h-4zm8 0h4v4h-4zm-4 4h4v4h-4z" fill="#E6A588" opacity=".75" />
    </>
  );
}

export function ProjectArt({ art, category, cover }: Pick<Project, "art" | "category"> & { cover?: boolean }) {
  return (
    <svg className={styles.illustration} data-art-category={category} viewBox="0 0 360 190" preserveAspectRatio={cover ? "xMidYMid slice" : undefined} width="100%" aria-hidden="true" focusable="false">
      {art === "workspace" ? <WorkspaceArt orbit={category === "other"} />
        : art === "pixel" ? <PixelArt /> : <CodeArt signal={category === "ai"} />}
    </svg>
  );
}
