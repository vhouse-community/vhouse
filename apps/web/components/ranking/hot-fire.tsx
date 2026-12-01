"use client";

import { useEffect, useRef } from "react";
import type { WebGLRenderer } from "three";
import styles from "./ranking.module.css";

const vertexShader = `
  varying vec2 uvAtPixel;
  void main() {
    uvAtPixel = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const fragmentShader = `
  uniform float elapsed;
  varying vec2 uvAtPixel;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
      mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }

  float plume(vec2 uv, float center, float phase, float height) {
    float y = uv.y;
    float shear = (noise(vec2(y * 3.2 - elapsed, phase)) - .5) * y * .72;
    float width = mix(.19, .045, clamp(y * 1.35, 0., 1.));
    float core = 1. - abs(uv.x - center + shear) / width;
    float eddies = noise(vec2(uv.x * 14. + phase, y * 6. - elapsed * 2.4));
    return core * height - y * 1.15 + (eddies - .45) * .34;
  }

  void main() {
    vec2 uv = uvAtPixel;
    float heat = max(plume(uv, .27, 2., .62), plume(uv, .53, 6., .92));
    heat = max(heat, plume(uv, .75, 11., .72));
    float organicEdge = smoothstep(0., .2, heat);
    float flames = organicEdge * smoothstep(0., .13, uv.y) * (1. - smoothstep(.61, 1., uv.y));
    vec2 ember = vec2(uv.x * 26. + .35 * sin(uv.y * 18. + elapsed), uv.y * 11. - elapsed * 2.4);
    vec2 cell = floor(ember);
    vec2 point = (fract(ember) - vec2(.25 + .5 * hash(cell), .5)) * vec2(1., .68);
    float sparks = (1. - smoothstep(.02, .11, length(point))) * step(.86, hash(cell + 9.))
      * (1. - smoothstep(.2, 1., uv.y)) * smoothstep(.05, .26, uv.x) * (1. - smoothstep(.75, 1., uv.x));
    vec3 red = vec3(1., .19, .035);
    vec3 amber = vec3(1., .49, .08);
    vec3 pale = vec3(1., .88, .55);
    vec3 body = mix(red, amber, smoothstep(.04, .37, heat));
    body = mix(body, pale, max(sparks, smoothstep(.3, .75, heat)) * .9);
    gl_FragColor = vec4(body, max(flames * .88, sparks));
  }
`;

export function HotFire() {
  const container = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let generation = 0;
    let dispose: (() => void) | undefined;

    async function start(version: number, element: HTMLSpanElement) {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false });
      if (!context) return;
      const three = await import("three").catch(() => null);
      if (!three || version !== generation) {
        context.getExtension("WEBGL_lose_context")?.loseContext();
        return;
      }

      let renderer: WebGLRenderer;
      try {
        renderer = new three.WebGLRenderer({ canvas, context, alpha: true, premultipliedAlpha: false });
      } catch {
        context.getExtension("WEBGL_lose_context")?.loseContext();
        return;
      }
      const scene = new three.Scene();
      const camera = new three.Camera();
      const geometry = new three.PlaneGeometry(2, 2);
      const elapsed = { value: 0 };
      const material = new three.ShaderMaterial({
        uniforms: { elapsed },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      scene.add(new three.Mesh(geometry, material));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      element.append(canvas);
      element.dataset.fireReady = "true";

      function draw() {
        if (element.clientWidth && element.clientHeight) {
          renderer.setSize(element.clientWidth, element.clientHeight, false);
          renderer.render(scene, camera);
        }
      }
      const size = new ResizeObserver(draw);
      size.observe(element);
      draw();
      const started = performance.now();
      let lastFrame = 0;
      renderer.setAnimationLoop((now) => {
        if (document.hidden || now - lastFrame < 32) return;
        lastFrame = now;
        elapsed.value = (now - started) / 1000;
        renderer.render(scene, camera);
      });

      function onContextLost(event: Event) {
        event.preventDefault();
        stop();
      }

      dispose = () => {
        size.disconnect();
        canvas.removeEventListener("webglcontextlost", onContextLost);
        renderer.setAnimationLoop(null);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
        delete element.dataset.fireReady;
      };
      canvas.addEventListener("webglcontextlost", onContextLost, { once: true });
    }

    function stop() {
      generation += 1;
      const cleanup = dispose;
      dispose = undefined;
      cleanup?.();
    }

    let visible = false;
    function sync() {
      stop();
      if (element && visible && !preference.matches) void start(generation, element);
    }

    const visibility = new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return;
      visible = entry.isIntersecting;
      sync();
    });
    visibility.observe(element);
    preference.addEventListener("change", sync);
    return () => {
      visibility.disconnect();
      preference.removeEventListener("change", sync);
      stop();
    };
  }, []);

  return <span ref={container} className={styles.fire} aria-hidden="true" data-hot-fire />;
}
