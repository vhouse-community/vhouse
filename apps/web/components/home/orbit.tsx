"use client";

import { useEffect, useRef, useState } from "react";
import type { GlobeHandle } from "./orbit-globe";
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

const meridians = Array.from({ length: 28 }, (_, index) => (
  Array.from({ length: 73 }, (_, step) => project((step / 72 - 0.5) * Math.PI, index * tau / 28))
));

const mesh = [...parallels, ...meridians];
const front = mesh.map((points) => wire(points, true)).join("");
const back = mesh.map((points) => wire(points, false)).join("");

const dust = Array.from({ length: 36 }, (_, index) => {
  const angle = index * 2.39996323;
  const distance = 83 + ((index * 89) % 162);
  return {
    x: (center.x + distance * Math.cos(angle) * 1.13).toFixed(3),
    y: (center.y + distance * Math.sin(angle) * 0.66).toFixed(3),
    size: index % 11 === 0 ? 1.5 : index % 3 === 0 ? 0.9 : 0.5,
    opacity: 0.13 + (index % 6) * 0.105,
  };
});

function canUseWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export function Orbit() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const globeRef = useRef<GlobeHandle | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cancelled = false;

    const stop = () => {
      cancelled = true;
      globeRef.current?.dispose();
      globeRef.current = null;
      setLive(false);
    };

    const start = () => {
      cancelled = false;
      if (query.matches || !canvasRef.current || !canUseWebGL()) return;
      import("./orbit-globe").then(({ createGlobe }) => {
        if (cancelled || !canvasRef.current || globeRef.current) return;
        try {
          globeRef.current = createGlobe(canvasRef.current);
          setLive(true);
        } catch {
          globeRef.current = null;
        }
      }).catch(() => undefined);
    };

    const onChange = () => { stop(); start(); };
    query.addEventListener("change", onChange);
    start();
    return () => {
      query.removeEventListener("change", onChange);
      stop();
    };
  }, []);

  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className={styles.orbitStage}
      data-live={live || undefined}
      onPointerMove={(event) => {
        const globe = globeRef.current;
        if (!globe) return;
        if (event.buttons && event.currentTarget.hasPointerCapture(event.pointerId)) {
          globe.dragMove(event.clientX);
          return;
        }
        if (event.pointerType !== "mouse") return;
        const box = event.currentTarget.getBoundingClientRect();
        globe.pointer(((event.clientX - box.left) / box.width - 0.5) * 2, ((event.clientY - box.top) / box.height - 0.5) * 2);
      }}
      onPointerDown={(event) => {
        const globe = globeRef.current;
        if (!globe || (event.pointerType === "mouse" && event.button !== 0)) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        globe.dragStart(event.clientX);
      }}
      onPointerUp={() => globeRef.current?.dragEnd()}
      onPointerCancel={() => globeRef.current?.dragEnd()}
      onLostPointerCapture={() => globeRef.current?.dragEnd()}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") globeRef.current?.pointerLeave();
      }}
    >
      <svg viewBox="0 0 560 404" fill="none" role="presentation" className={styles.orbitLayer}>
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
          <path id="orbit-front-mesh" d={front} />
          <clipPath id="orbit-signal-slices">
            <path d="M128 122h302v13H128zM130 213h312v9H130zM121 269h314v15H121z" />
          </clipPath>
        </defs>
        <path d="M0 0h560v404H0z" fill="url(#orbit-grid)" mask="url(#orbit-grid-mask)" />
        <g stroke="#74874D" strokeWidth=".7" opacity=".4" className={styles.orbitChrome}>
          <path d="M282 31v342M36 202h489" strokeDasharray="3 7" />
          <path d="M32 55V38h17m460 0h17v17m0 294v17h-17m-460 0H32v-17" />
          <path d="M28 202h8m-4-4v8m490-4h8m-4-4v8M282 34v8m-4-4h8m-4 324v8m-4-4h8" />
        </g>
        {/* Static artwork: shown before WebGL loads, without WebGL, and for reduced motion. */}
        <g className={styles.orbitMesh}>
          <circle cx={center.x} cy={center.y} r="193" fill="url(#orbit-glow)" />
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
          <use href="#orbit-front-mesh" stroke="url(#orbit-lines)" strokeWidth=".8" opacity=".88" />
          <g className={styles.orbitSignal} clipPath="url(#orbit-signal-slices)">
            <use href="#orbit-front-mesh" stroke="#a98aff" strokeWidth="1.1" transform="translate(-5 0)" />
            <use href="#orbit-front-mesh" stroke="#76e5ef" strokeWidth="1.1" transform="translate(5 0)" />
            <path d="M132 132h41m211-10h35m-283 97h49m198 57h38" stroke="#8de3eb" strokeWidth="1.2" />
          </g>
          <circle cx={center.x} cy={center.y} r="127" stroke="url(#orbit-lines)" strokeWidth="1.15" />
          <g transform="rotate(-27 282 202)" stroke="url(#orbit-ring)">
            <path d="M58 202a224 47 0 0 0 448 0" strokeWidth=".65" strokeDasharray="2 5" />
            <path d="M71 202a211 40 0 0 0 422 0" strokeWidth="1.05" />
            <path d="M85 202a197 34 0 0 0 394 0" strokeWidth=".7" />
          </g>
        </g>
      </svg>
      <canvas ref={canvasRef} className={styles.orbitCanvas} />
      <svg viewBox="0 0 560 404" fill="none" role="presentation" className={styles.orbitLayer}>
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Circuit sketch */}
          <g transform="translate(85 117)" stroke="#a98aff">
            <path d="M58 22h28l21 21" strokeDasharray="3 5" opacity=".65" />
            <rect width="58" height="43" rx="5" fill="#1a1930" strokeWidth="1.3" />
            <path d="M10 13h15l9 9h14M10 30h12l7-7m8 8h11" strokeWidth="1.3" />
            <path d="M18-6v6m10-6v6m10-6v6M18 43v6m10-6v6m10-6v6" opacity=".75" />
            <g fill="#ded0ff" stroke="none">
              <circle cx="10" cy="13" r="2" /><circle cx="10" cy="30" r="2" />
              <circle cx="48" cy="22" r="2" /><circle cx="48" cy="31" r="2" />
            </g>
          </g>

          {/* Exploded view of a construction block */}
          <g transform="translate(367 255)" stroke="#76e5ef" strokeWidth="1.3">
            <path d="M8 12h-23l-25-17" strokeDasharray="3 5" opacity=".65" />
            <path d="M0 27l32-16 32 16-32 17z" fill="#244352" />
            <path d="M0 27v16l32 17 32-17V27L32 44z" fill="#162734" />
            <path d="M32 44v16" />
            <path d="M12 8l20-10L52 8 32 18z" fill="#3c6470" />
            <path d="M12 8v9l20 10 20-10V8L32 18z" fill="#1c3946" />
            <path d="M32 18v9M12 1v-6m40 6v-6" />
            <path d="M32-5v-11m-4 4 4-4 4 4" stroke="#b4f1f4" />
          </g>

          {/* Idea sparks */}
          <g transform="translate(414 99)" stroke="#ffe2a2">
            <path d="M-12 17l-17 19-23 3" strokeDasharray="3 5" opacity=".7" />
            <path d="M0-22Q2-3 19 0 2 3 0 22-2 3-19 0-2-3 0-22Z" fill="#ffe2a2" stroke="none" />
            <path d="M31-16v13m-6.5-6.5h13M21 13v9m-4.5-4.5h9M-23-22v9m-4.5-4.5h9" strokeWidth="1.5" />
            <circle cx="33" cy="11" r="1.5" fill="#ffe2a2" stroke="none" />
          </g>
        </g>
      </svg>
    </div>
  );
}
