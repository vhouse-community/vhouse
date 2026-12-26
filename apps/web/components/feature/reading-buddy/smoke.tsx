"use client";

import { useEffect, useRef, type RefObject } from "react";
import styles from "../reading-buddy.module.css";

type Particle = { x: number; y: number; age: number; life: number; size: number; drift: number };

/** A bounded particle pool; no work is scheduled in a hidden tab. */
export function Smoke({ source }: { source: RefObject<SVGCircleElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let frame = 0;
    let previous = 0;
    let emission = 0;
    let particles: Particle[] = [];
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 96;
    const ink = sprite.getContext("2d");
    if (!ink) return;
    const gradient = ink.createRadialGradient(48, 48, 0, 48, 48, 48);
    gradient.addColorStop(0, "rgba(165,174,184,.35)");
    gradient.addColorStop(.45, "rgba(165,174,184,.13)");
    gradient.addColorStop(1, "rgba(165,174,184,0)");
    ink.fillStyle = gradient;
    ink.fillRect(0, 0, 96, 96);
    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      element!.width = Math.round(window.innerWidth * ratio);
      element!.height = Math.round(window.innerHeight * ratio);
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    function draw(now: number) {
      const dt = Math.min((now - previous) / 1000 || 0, .04);
      previous = now;
      context!.clearRect(0, 0, window.innerWidth, window.innerHeight);
      emission += dt;
      if (emission > .075 && particles.length < 90) {
        emission = 0;
        const origin = source.current?.getBoundingClientRect();
        if (origin) particles.push({ x: origin.x + origin.width / 2, y: origin.y, age: 0, life: 4 + Math.random() * 3, size: 10, drift: Math.random() * 20 - 10 });
      }
      particles = particles.filter(p => p.age < p.life);
      for (const p of particles) {
        p.age += dt;
        p.y -= (30 + p.age * 8) * dt;
        p.x += (p.drift + Math.sin(p.age * 2.2) * 18) * dt;
        p.size += 23 * dt;
        context!.globalAlpha = Math.min(p.age * 3, 1) * (1 - p.age / p.life) * .65;
        context!.drawImage(sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      context!.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    }
    function visibility() {
      cancelAnimationFrame(frame);
      previous = 0;
      particles = [];
      context!.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }
    resize();
    visibility();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [source]);
  return <canvas ref={canvas} data-effect="buddy-smoke" className={styles.smoke} aria-hidden="true" />;
}
