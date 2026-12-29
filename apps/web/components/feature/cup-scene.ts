/**
 * A lightweight 3D trophy on a 2D canvas. It behaves like the home page globe:
 * it cruises, can be thrown with a drag, and answers a click.
 * Units match the 360x280 viewBox of the static drawing it replaces.
 */

const VIEW_W = 360;
const VIEW_H = 280;
const CENTER_Y = 140;
const TAU = Math.PI * 2;
const SEGMENTS = 36;
const ROLL = Math.PI / 20;
const CRUISE = 0.55;

// Radius and height of each latitudinal ring, from rim to foot.
export const rings = [
  [76, 52], [75, 61], [74, 71], [72, 81], [69, 92], [65, 103],
  [60, 113], [54, 123], [47, 132], [38, 140], [27, 147], [15, 152],
  [13, 158], [10, 168], [10, 178], [13, 186], [22, 193], [38, 198],
  [46, 203], [46, 210], [52, 214], [52, 224],
];

type Pair = [number, number];
const curve = (a: Pair, b: Pair, c: Pair) => Array.from({ length: 11 }, (_, i): Pair => {
  const t = i / 10, u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
});
const outer = [...curve([74, 66], [146, 43], [90, 107]), ...curve([90, 107], [75, 124], [48, 129])];
const inner = [...curve([72, 81], [128, 62], [86, 99]), ...curve([86, 99], [74, 114], [56, 119])];

// Projects are the small blocks: a few circle the cup, and a click throws more out of it.
const cubeFaces = [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]];
const blocks = [
  { offset: .5, speed: .42, size: 9 },
  { offset: 2.7, speed: .42, size: 6 },
  { offset: 4.6, speed: .42, size: 7.5 },
];

type Chip = { x: number; y: number; vx: number; vy: number; life: number; size: number; turn: number; spin: number };

export type CupHandle = {
  dispose(): void;
  pointer(x: number, y: number): void;
  dragStart(x: number): void;
  dragMove(x: number): void;
  dragEnd(): void;
  kick(): void;
};

/** `still` draws one frame and only moves when the visitor turns the cup. */
export function createCup(canvas: HTMLCanvasElement, still = false): CupHandle | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  let width = 0, scale = 1, ratio = 1;
  let angle = 0.35, velocity = still ? 0 : 5;
  let tilt = 0.21, tiltTarget = 0.21, lean = 0, leanTarget = 0;
  let dragging = false, dragX = 0, dragAt = 0;
  let time = 0, last = performance.now(), frame = 0;
  let visible = true, disposed = false;
  let chips: Chip[] = [];

  let sin = 0, cos = 1;
  const px = (x: number) => x;
  const py = (y: number, z: number) => (y - CENTER_Y) * cos + z * sin;

  /** A block in the cup's own wireframe style. `size` is half an edge. */
  function cube(x: number, y: number, size: number, turn: number) {
    const c = ctx!, tc = Math.cos(turn), ts = Math.sin(turn), lift = .5, lc = Math.cos(lift), ls = Math.sin(lift);
    c.lineWidth = 1.1;
    c.strokeStyle = "#d5fa62";
    for (const [nx, ny, nz] of cubeFaces) {
      const z = nx * ts + nz * tc;
      if (z * lc - ny * ls <= 0) continue;
      const u = ny ? [1, 0, 0] : [0, 1, 0], v = nx ? [0, 0, 1] : ny ? [0, 0, 1] : [1, 0, 0];
      c.beginPath();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const X = nx + a * u[0] + b * v[0], Y = ny + a * u[1] + b * v[1], Z = nz + a * u[2] + b * v[2];
        c.lineTo(x + (X * tc - Z * ts) * size, y + (Y * lc + (X * ts + Z * tc) * ls) * size);
      }
      c.closePath();
      c.fillStyle = ny ? "#d5fa62" : nx * tc - nz * ts < 0 ? "#5d7a2c" : "#2a3a14";
      c.fill(); c.stroke();
    }
  }

  function orbits(front: boolean) {
    const c = ctx!;
    c.save();
    c.rotate(-Math.PI / 10 + lean * .5);
    const [from, to] = front ? [0, Math.PI] : [Math.PI, TAU];
    c.strokeStyle = "#d5fa62";
    c.lineWidth = .9;
    c.globalAlpha = front ? .75 : .35;
    c.beginPath(); c.ellipse(0, 0, 167, 48, 0, from, to); c.stroke();
    c.setLineDash([2, 6]);
    c.beginPath(); c.ellipse(0, 0, 156, 42, 0, from, to); c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
    for (const { offset, speed, size } of blocks) {
      const a = offset + time * speed, depth = Math.sin(a);
      if (depth >= 0 !== front) continue;
      cube(Math.cos(a) * 167, depth * 48, size * (1 + depth * .18), a * 2);
    }
    c.restore();
  }

  function handle(direction: number) {
    const c = ctx!;
    const cx = Math.cos(direction), cz = Math.sin(direction);
    const at = ([r, y]: Pair, depth: number): Pair => [px(r * cx - depth * cz), py(y, r * cz + depth * cx)];
    const trace = (depth: number) => {
      c.beginPath();
      outer.forEach((p) => c.lineTo(...at(p, depth)));
      [...inner].reverse().forEach((p) => c.lineTo(...at(p, depth)));
      c.closePath();
    };
    const near = cx > 0 ? 5 : -5;
    c.strokeStyle = "#d5fa62";
    c.fillStyle = cz < 0 ? "#1c260f" : "#35451c";
    c.globalAlpha = 1;
    c.lineWidth = 1;
    trace(-near); c.fill(); c.stroke();
    c.beginPath();
    for (let i = 0; i < outer.length; i += 2) for (const p of [outer[i], inner[i]]) { c.moveTo(...at(p, -near)); c.lineTo(...at(p, near)); }
    c.stroke();
    trace(near); c.fill();
    c.lineWidth = 1.5; c.stroke();
  }

  function body() {
    const c = ctx!;
    const sheen = c.createLinearGradient(-78, 0, 78, 0);
    sheen.addColorStop(0, "#1b260d"); sheen.addColorStop(.3, "#3d5220"); sheen.addColorStop(.62, "#263512"); sheen.addColorStop(1, "#141c0a");
    // One band of light runs from rim to foot every few seconds.
    const scan = still ? -99 : ((time % 5) / 1.6) * (rings.length + 6) - 3;
    // Seen from slightly above, each higher band covers the one below it.
    for (let i = rings.length - 2; i >= 0; i--) {
      const [r1, y1] = rings[i], [r2, y2] = rings[i + 1];
      const fill = new Path2D(), bright = new Path2D(), dim = new Path2D();
      for (let j = 0; j < SEGMENTS; j++) {
        const a = angle + j * TAU / SEGMENTS, b = a + TAU / SEGMENTS, mid = (a + b) / 2;
        if ((y2 - y1) * Math.sin(mid) * cos + (r2 - r1) * sin <= 0) continue;
        const x1 = r1 * Math.cos(a), Y1 = py(y1, r1 * Math.sin(a)), x2 = r1 * Math.cos(b), Y2 = py(y1, r1 * Math.sin(b));
        const x3 = r2 * Math.cos(b), Y3 = py(y2, r2 * Math.sin(b)), x4 = r2 * Math.cos(a), Y4 = py(y2, r2 * Math.sin(a));
        fill.moveTo(x1, Y1); fill.lineTo(x2, Y2); fill.lineTo(x3, Y3); fill.lineTo(x4, Y4); fill.closePath();
        const line = Math.cos(mid - 2.1) > .35 ? bright : dim;
        line.moveTo(x2, Y2); line.lineTo(x1, Y1); line.lineTo(x4, Y4); line.lineTo(x3, Y3);
      }
      const glow = Math.max(0, 1 - Math.abs(i - scan) / 2.5);
      c.globalAlpha = 1;
      c.fillStyle = sheen; c.fill(fill);
      c.strokeStyle = "#d5fa62";
      c.lineWidth = .8 + glow * .5;
      c.globalAlpha = Math.min(1, .5 + glow * .5); c.stroke(dim);
      c.globalAlpha = Math.min(1, .92 + glow); c.stroke(bright);
    }
    // The mouth: a dark opening with the far inner wall showing.
    const [r, y] = rings[0], top = py(y, 0);
    c.globalAlpha = 1;
    c.fillStyle = "#101a07";
    c.beginPath(); c.ellipse(0, top, r, r * sin, 0, 0, TAU); c.fill();
    c.save(); c.clip();
    c.lineWidth = .8; c.globalAlpha = .4;
    c.beginPath();
    for (let j = 0; j < SEGMENTS; j++) {
      const a = angle + j * TAU / SEGMENTS;
      if (Math.sin(a) > 0) continue;
      c.moveTo(r * Math.cos(a), py(y, r * Math.sin(a)));
      c.lineTo(rings[4][0] * Math.cos(a), py(rings[4][1], rings[4][0] * Math.sin(a)));
    }
    c.stroke(); c.restore();
    c.globalAlpha = 1; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, top, r, r * sin, 0, 0, TAU); c.stroke();
    c.lineWidth = .8; c.globalAlpha = .6;
    c.beginPath(); c.ellipse(0, top + 2, r - 5, (r - 5) * sin, 0, 0, TAU); c.stroke();
  }

  function draw() {
    const c = ctx!;
    sin = Math.sin(tilt); cos = Math.cos(tilt);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(scale * ratio, 0, 0, scale * ratio, canvas.width / 2, canvas.height / 2);
    c.lineJoin = "round";
    orbits(false);
    c.save();
    c.rotate(ROLL + lean);
    const sides = [angle, angle + Math.PI];
    for (const side of sides) if (Math.sin(side) < 0) handle(side);
    body();
    for (const side of sides) if (Math.sin(side) >= 0) handle(side);
    c.restore();
    orbits(true);
    for (const chip of chips) {
      c.globalAlpha = Math.min(1, chip.life * 2.5);
      cube(chip.x, chip.y, chip.size, chip.turn);
    }
    c.globalAlpha = 1;
  }

  function tick() {
    frame = 0;
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    time += dt;
    // A throw or a click settles back to cruise.
    if (!dragging) {
      const cruise = velocity < 0 ? -CRUISE : CRUISE;
      velocity += (cruise - velocity) * Math.min(1, dt * 1.3);
      angle += velocity * dt;
    }
    tilt += (tiltTarget - tilt) * Math.min(1, dt * 5);
    lean += (leanTarget - lean) * Math.min(1, dt * 5);
    chips = chips.filter((chip) => (chip.life -= dt * .8) > 0);
    for (const chip of chips) {
      chip.x += chip.vx * dt; chip.y += chip.vy * dt; chip.vy += 260 * dt; chip.turn += chip.spin * dt;
    }
    draw();
    schedule();
  }

  function schedule() {
    if (still || frame || disposed) return;
    if (!visible || document.hidden) return;
    frame = requestAnimationFrame(tick);
  }
  const wake = () => { last = performance.now(); schedule(); };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = box.width;
    scale = Math.min(box.width / VIEW_W, box.height / VIEW_H);
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    draw();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();
  const sight = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
  sight.observe(canvas);
  document.addEventListener("visibilitychange", wake);
  schedule();

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", wake);
    },
    pointer(x, y) {
      if (still) return;
      tiltTarget = .21 + y * .16;
      leanTarget = x * .07;
    },
    dragStart(x) { dragging = true; dragX = x; dragAt = performance.now(); velocity = 0; },
    dragMove(x) {
      if (!dragging) return;
      const now = performance.now();
      // Front of the cup follows the finger.
      const turn = -((x - dragX) / Math.max(width, 1)) * 5;
      angle += turn;
      velocity = Math.max(-14, Math.min(14, turn / Math.max(8, now - dragAt) * 1000));
      dragX = x; dragAt = now;
      if (still) draw();
    },
    dragEnd() {
      if (dragging && performance.now() - dragAt > 120) velocity = Math.sign(velocity) * CRUISE;
      dragging = false;
    },
    kick() {
      if (still) { angle += Math.PI / 4; draw(); return; }
      velocity = (velocity < 0 ? -1 : 1) * 15;
      chips = [...chips, ...Array.from({ length: 9 }, () => ({
        x: (Math.random() - .5) * 90, y: -80, vx: (Math.random() - .5) * 200, vy: -60 - Math.random() * 90,
        life: 1 + Math.random() * .4, size: 4 + Math.random() * 4, turn: Math.random() * TAU, spin: (Math.random() - .5) * 12,
      }))].slice(-36);
      wake();
    },
  };
}
