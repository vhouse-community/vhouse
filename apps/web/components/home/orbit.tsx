"use client";

import { motion, useMotionValue, useSpring } from "motion/react";
import styles from "./home.module.css";

const center = { x: 282, y: 202 };
const tiltX = -0.31;
const tiltZ = -0.39;
const tau = Math.PI * 2;

type Point = { x: number; y: number; z: number };

function project(latitude: number, longitude: number, radius = 127): Point {
  const equator = radius * Math.cos(latitude);
  const x = equator * Math.cos(longitude);
  const y = radius * Math.sin(latitude);
  const z = equator * Math.sin(longitude);
  const tiltedY = y * Math.cos(tiltX) - z * Math.sin(tiltX);

  return {
    x: center.x + x * Math.cos(tiltZ) - tiltedY * Math.sin(tiltZ),
    y: center.y + x * Math.sin(tiltZ) + tiltedY * Math.cos(tiltZ),
    z: y * Math.sin(tiltX) + z * Math.cos(tiltX),
  };
}

function wire(points: Point[], isFront: boolean) {
  let penDown = false;
  return points.map((point) => {
    if ((point.z >= 0) !== isFront) {
      penDown = false;
      return "";
    }
    const command = penDown ? "L" : "M";
    penDown = true;
    return `${command}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join("");
}

const parallels = Array.from({ length: 17 }, (_, index) => (
  Array.from({ length: 145 }, (_, step) => project((index - 8) * Math.PI / 19, step * tau / 144))
));

const meridians = Array.from({ length: 36 }, (_, index) => (
  Array.from({ length: 73 }, (_, step) => project((step / 72 - 0.5) * Math.PI, index * tau / 36))
));

const mesh = [...parallels, ...meridians];
const front = mesh.map((points) => wire(points, true)).join("");
const back = mesh.map((points) => wire(points, false)).join("");

const dust = Array.from({ length: 90 }, (_, index) => {
  const angle = index * 2.39996323;
  const distance = 83 + ((index * 89) % 162);
  return {
    x: (center.x + distance * Math.cos(angle) * 1.13).toFixed(3),
    y: (center.y + distance * Math.sin(angle) * 0.66).toFixed(3),
    size: index % 11 === 0 ? 1.5 : index % 3 === 0 ? 0.9 : 0.5,
    opacity: 0.13 + (index % 6) * 0.105,
  };
});

export function Orbit() {
  const dx = useMotionValue(0);
  const dy = useMotionValue(0);
  const x = useSpring(dx, { stiffness: 90, damping: 18 });
  const y = useSpring(dy, { stiffness: 90, damping: 18 });

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const box = event.currentTarget.getBoundingClientRect();
        dx.set(((event.clientX - box.left) / box.width - 0.5) * 24);
        dy.set(((event.clientY - box.top) / box.height - 0.5) * 22);
      }}
      onPointerLeave={() => { dx.set(0); dy.set(0); }}
    >
      <svg viewBox="0 0 560 404" fill="none" role="presentation">
        <defs>
          <pattern id="orbit-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" stroke="#242A1E" strokeWidth=".65" />
          </pattern>
          <radialGradient id="orbit-grid-fade">
            <stop stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="orbit-grid-mask">
            <ellipse cx="280" cy="202" rx="318" ry="224" fill="url(#orbit-grid-fade)" />
          </mask>
          <radialGradient id="orbit-glow">
            <stop stopColor="#7A9B33" stopOpacity=".22" />
            <stop offset="1" stopColor="#93BE42" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="orbit-body" cx=".35" cy=".3" r=".7">
            <stop stopColor="#34421E" stopOpacity=".56" />
            <stop offset="1" stopColor="#11150E" stopOpacity=".44" />
          </radialGradient>
          <linearGradient id="orbit-lines" x1="154" y1="82" x2="414" y2="321" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E7FF9B" />
            <stop offset=".36" stopColor="#B9DE65" />
            <stop offset=".78" stopColor="#668C38" />
            <stop offset="1" stopColor="#41582C" />
          </linearGradient>
          <linearGradient id="orbit-ring" x1="75" y1="140" x2="481" y2="274" gradientUnits="userSpaceOnUse">
            <stop stopColor="#D5FA62" stopOpacity=".05" />
            <stop offset=".24" stopColor="#D5FA62" stopOpacity=".81" />
            <stop offset=".66" stopColor="#D5FA62" stopOpacity=".31" />
            <stop offset="1" stopColor="#D5FA62" stopOpacity=".03" />
          </linearGradient>
        </defs>
        <path d="M0 0h560v404H0z" fill="url(#orbit-grid)" mask="url(#orbit-grid-mask)" />
        <circle cx={center.x} cy={center.y} r="193" fill="url(#orbit-glow)" />
        <g stroke="#74874D" strokeWidth=".7" opacity=".4">
          <path d="M282 31v342M36 202h489" strokeDasharray="3 7" />
          <path d="M32 55V38h17m460 0h17v17m0 294v17h-17m-460 0H32v-17" />
          <path d="M28 202h8m-4-4v8m490-4h8m-4-4v8M282 34v8m-4-4h8m-4 324v8m-4-4h8" />
        </g>
        <motion.g className={styles.orbitMesh} style={{ x, y }}>
          <g transform="rotate(-27 282 202)" stroke="url(#orbit-ring)">
            <ellipse cx={center.x} cy={center.y} rx="224" ry="47" strokeWidth=".65" strokeDasharray="2 5" />
            <ellipse cx={center.x} cy={center.y} rx="211" ry="40" strokeWidth="1.05" />
            <ellipse cx={center.x} cy={center.y} rx="197" ry="34" strokeWidth=".7" />
          </g>
          {dust.map((star, index) => (
            <circle key={index} cx={star.x} cy={star.y} r={star.size} opacity={star.opacity} fill="#D5FA62" />
          ))}
          <circle cx={center.x} cy={center.y} r="127" fill="#11150E" fillOpacity=".91" />
          <circle cx={center.x} cy={center.y} r="127" fill="url(#orbit-body)" />
          <path d={back} stroke="#77914B" strokeWidth=".45" opacity=".19" />
          <path d={front} stroke="url(#orbit-lines)" strokeWidth=".7" opacity=".88" />
          <circle cx={center.x} cy={center.y} r="127" stroke="url(#orbit-lines)" strokeWidth="1.15" />
          <g transform="rotate(-27 282 202)" stroke="url(#orbit-ring)">
            <path d="M58 202a224 47 0 0 0 448 0" strokeWidth=".65" strokeDasharray="2 5" />
            <path d="M71 202a211 40 0 0 0 422 0" strokeWidth="1.05" />
            <path d="M85 202a197 34 0 0 0 394 0" strokeWidth=".7" />
          </g>
          <path d="M383 130l19-22h62M168 275l-21 19h-37" stroke="#C1DC72" strokeWidth=".6" opacity=".73" />
          <circle cx="383" cy="130" r="3" fill="#D5FA62" />
          <circle cx="168" cy="275" r="2.5" fill="#D5FA62" />
          <circle cx="383" cy="130" r="7.5" stroke="#D5FA62" opacity=".6" />
          <path d="M93 261h12m-6-6v12m351-99h15m-7.5-7.5v15m-80 139h8m-4-4v8" stroke="#CBE681" opacity=".71" />
          <circle cx="458" cy="168" r="9" stroke="#A4BD6C" strokeWidth=".7" opacity=".53" />
        </motion.g>
        <g fill="#86916A" fontFamily="monospace" fontSize="9" letterSpacing="1.4">
          <text x="45" y="59">IR / 01</text>
          <text x="514" y="59" textAnchor="end">R 127</text>
          <text x="45" y="351">35° 41′ N</text>
          <text x="514" y="351" textAnchor="end">51° 23′ E</text>
        </g>
      </svg>
    </div>
  );
}
