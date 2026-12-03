import * as THREE from "three";

/**
 * Three.js scene for the homepage hero globe.
 *
 * World units match the 560×404 SVG viewBox the hero chrome is drawn in, so the
 * canvas lines up with the SVG layers above and below it.
 */

const VIEW_W = 560;
const VIEW_H = 404;
const R = 127;
const CENTER = new THREE.Vector3(2, 0, 0);

const LIME = new THREE.Color("#D5FA62");

type City = { name: string; lat: number; lon: number };

const cities: City[] = [
  { name: "Tehran", lat: 35.69, lon: 51.39 },
  { name: "Tabriz", lat: 38.08, lon: 46.29 },
  { name: "Mashhad", lat: 36.3, lon: 59.6 },
  { name: "Isfahan", lat: 32.65, lon: 51.67 },
  { name: "Shiraz", lat: 29.59, lon: 52.58 },
  { name: "Istanbul", lat: 41.01, lon: 28.97 },
  { name: "Berlin", lat: 52.52, lon: 13.4 },
  { name: "London", lat: 51.51, lon: -0.13 },
  { name: "Stockholm", lat: 59.33, lon: 18.07 },
  { name: "Dubai", lat: 25.2, lon: 55.27 },
  { name: "Toronto", lat: 43.65, lon: -79.38 },
  { name: "San Francisco", lat: 37.77, lon: -122.42 },
];

const routes: [number, number][] = [
  [0, 6], [0, 10], [0, 1], [0, 4], [0, 9], [0, 5], [3, 7], [2, 8],
  [0, 11], [1, 5], [4, 9], [0, 3], [2, 0], [6, 10], [0, 7],
];

const deg = Math.PI / 180;

function onSphere(lat: number, lon: number, radius = R) {
  const c = Math.cos(lat * deg);
  return new THREE.Vector3(c * Math.sin(lon * deg), Math.sin(lat * deg), c * Math.cos(lon * deg)).multiplyScalar(radius);
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const phase = (time: number, start: number, length: number) => clamp01((time - start) / length);

/* ------------------------------------------------------------------ shaders */

const wireVertex = /* glsl */ `
  uniform float uRadius;
  varying float vFacing;
  varying float vLat;
  varying vec2 vScreen;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * position);
    vFacing = n.z;
    vLat = position.y / uRadius;
    vScreen = n.xy;
    gl_Position = projectionMatrix * mv;
  }
`;

const wireFragment = /* glsl */ `
  uniform float uSide;
  uniform float uReveal;
  uniform float uScan;
  uniform float uTime;
  varying float vFacing;
  varying float vLat;
  varying vec2 vScreen;

  vec3 ramp(float t) {
    vec3 a = vec3(0.906, 1.0, 0.608);
    vec3 b = vec3(0.725, 0.871, 0.396);
    vec3 c = vec3(0.4, 0.549, 0.22);
    vec3 d = vec3(0.255, 0.345, 0.173);
    if (t < 0.36) return mix(a, b, t / 0.36);
    if (t < 0.78) return mix(b, c, (t - 0.36) / 0.42);
    return mix(c, d, (t - 0.78) / 0.22);
  }

  void main() {
    float front = smoothstep(-0.04, 0.06, vFacing);
    float side = uSide > 0.0 ? front : 1.0 - front;
    if (side < 0.01) discard;

    // Draw the mesh in from the north pole.
    float lat01 = 1.0 - (vLat * 0.5 + 0.5);
    float reveal = 1.0 - smoothstep(uReveal * 1.15 - 0.15, uReveal * 1.15, lat01);

    // Bright upper-left limb fading to a darker lower-right, like the static art.
    float t = clamp(0.48 + (vScreen.x - vScreen.y) * 0.34, 0.0, 1.0);
    vec3 color = uSide > 0.0 ? ramp(t) : vec3(0.467, 0.569, 0.294);
    float alpha = uSide > 0.0 ? mix(0.95, 0.55, t) : 0.16;

    // A soft scan band sweeping pole to pole.
    float scan = exp(-pow((vLat - uScan) / 0.07, 2.0));
    color = mix(color, vec3(0.894, 1.0, 0.62), scan * 0.8 * front);
    alpha += scan * 0.45 * front;

    // Limb brightening.
    alpha *= mix(1.0, 1.35, 1.0 - abs(vFacing));

    gl_FragColor = vec4(color, alpha * side * reveal);
  }
`;

const bodyVertex = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const bodyFragment = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uLime;
  varying vec3 vNormal;
  void main() {
    vec3 n = normalize(vNormal);
    float light = smoothstep(-0.3, 1.0, dot(n, normalize(vec3(-0.55, 0.6, 0.6))));
    vec3 color = mix(vec3(0.055, 0.067, 0.045), vec3(0.18, 0.235, 0.105), light);
    float rim = pow(1.0 - max(n.z, 0.0), 3.0);
    color += uLime * rim * 0.12;
    gl_FragColor = vec4(color, uOpacity * (0.9 + rim * 0.1));
  }
`;

const haloFragment = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float glow = smoothstep(1.0, 0.0, d) * 0.22;
    float edge = exp(-pow((d - 0.5) / 0.05, 2.0)) * (0.16 + 0.05 * sin(uTime * 1.3));
    gl_FragColor = vec4(0.58, 0.745, 0.259, (glow * glow * 4.0 + edge) * uOpacity);
  }
`;

const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ringVertex = /* glsl */ `
  attribute float aAngle;
  varying float vAngle;
  varying float vX;
  void main() {
    vAngle = aAngle;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vX = world.x;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const ringFragment = /* glsl */ `
  uniform float uReveal;
  uniform float uHead;
  uniform float uDash;
  uniform float uStrength;
  uniform vec3 uLime;
  varying float vAngle;
  varying float vX;
  const float TAU = 6.28318530718;
  void main() {
    if (vAngle / TAU > uReveal) discard;
    if (uDash > 0.0 && fract(vAngle * uDash) > 0.32) discard;
    float t = clamp((vX + 205.0) / 406.0, 0.0, 1.0);
    float a = t < 0.24 ? mix(0.12, 0.85, t / 0.24)
            : t < 0.66 ? mix(0.85, 0.4, (t - 0.24) / 0.42)
            : mix(0.4, 0.1, (t - 0.66) / 0.34);
    float lag = mod(uHead - vAngle, TAU);
    float comet = exp(-lag * 2.2) * step(0.0, lag);
    gl_FragColor = vec4(mix(uLime, vec3(1.0), comet * 0.5), (a + comet * 0.9) * uStrength);
  }
`;

const pointsVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aAlpha;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uTwinkle;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float tw = mix(1.0, 0.55 + 0.45 * sin(uTime * (0.8 + aPhase * 0.25) + aPhase * 6.2831), uTwinkle);
    vAlpha = aAlpha * tw;
    gl_PointSize = aSize * uPixelRatio * (0.85 + 0.3 * tw);
    gl_Position = projectionMatrix * mv;
  }
`;

const pointsFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(uColor, core * core * vAlpha * uOpacity);
  }
`;

const arcVertex = /* glsl */ `
  attribute float aT;
  varying float vT;
  void main() {
    vT = aT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const arcFragment = /* glsl */ `
  uniform float uHead;
  uniform float uTail;
  uniform float uOpacity;
  uniform vec3 uLime;
  varying float vT;
  void main() {
    if (vT > uHead || vT < uTail) discard;
    float span = max(uHead - uTail, 0.0001);
    float k = (vT - uTail) / span;
    vec3 color = mix(uLime, vec3(1.0, 1.0, 0.9), pow(k, 4.0));
    gl_FragColor = vec4(color, (0.35 + 0.65 * k) * uOpacity);
  }
`;

const pulseFragment = /* glsl */ `
  uniform float uProgress;
  uniform vec3 uLime;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float ring = exp(-pow((d - uProgress) / 0.08, 2.0));
    float alpha = ring * (1.0 - uProgress) * step(d, 1.0);
    gl_FragColor = vec4(uLime, alpha);
  }
`;

/* ------------------------------------------------------------------ scene */

export type GlobeHandle = {
  dispose(): void;
  pointer(x: number, y: number): void;
  pointerLeave(): void;
  dragStart(x: number): void;
  dragMove(x: number): void;
  dragEnd(): void;
};

export function createGlobe(canvas: HTMLCanvasElement): GlobeHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-VIEW_W / 2, VIEW_W / 2, VIEW_H / 2, -VIEW_H / 2, -1000, 1000);
  camera.position.z = 500;

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(item: T) => { disposables.push(item); return item; };

  /* Root groups: parallax rig → tilt → spin */
  const rig = new THREE.Group();
  rig.position.copy(CENTER);
  scene.add(rig);

  const globeRig = new THREE.Group();
  rig.add(globeRig);
  const tiltZ = new THREE.Group();
  tiltZ.rotation.z = 0.39;
  globeRig.add(tiltZ);
  const tiltX = new THREE.Group();
  tiltX.rotation.x = 0.31;
  tiltZ.add(tiltX);
  const spin = new THREE.Group();
  tiltX.add(spin);

  /* Halo */
  const haloMaterial = track(new THREE.ShaderMaterial({
    vertexShader: uvVertex,
    fragmentShader: haloFragment,
    uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
  }));
  const halo = new THREE.Mesh(track(new THREE.PlaneGeometry(R * 4, R * 4)), haloMaterial);
  halo.position.z = -400;
  halo.renderOrder = -2;
  globeRig.add(halo);

  /* Wireframe (one geometry, back and front passes) */
  const wireVerts: number[] = [];
  const pushPolyline = (pts: THREE.Vector3[]) => {
    for (let i = 0; i < pts.length - 1; i++) wireVerts.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
  };
  for (let i = 0; i < 17; i++) {
    const lat = ((i - 8) * 180) / 19;
    pushPolyline(Array.from({ length: 145 }, (_, s) => onSphere(lat, (s * 360) / 144)));
  }
  for (let i = 0; i < 28; i++) {
    const lon = (i * 360) / 28;
    pushPolyline(Array.from({ length: 73 }, (_, s) => onSphere((s / 72 - 0.5) * 180, lon)));
  }
  const wireGeometry = track(new THREE.BufferGeometry());
  wireGeometry.setAttribute("position", new THREE.Float32BufferAttribute(wireVerts, 3));

  const wireUniforms = { uReveal: { value: 0 }, uScan: { value: 2 }, uTime: { value: 0 }, uRadius: { value: R } };
  const makeWire = (side: number, order: number) => {
    const material = track(new THREE.ShaderMaterial({
      vertexShader: wireVertex,
      fragmentShader: wireFragment,
      uniforms: { ...wireUniforms, uSide: { value: side } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }));
    const lines = new THREE.LineSegments(wireGeometry, material);
    lines.renderOrder = order;
    spin.add(lines);
  };
  makeWire(-1, 0);

  /* Body */
  const bodyMaterial = track(new THREE.ShaderMaterial({
    vertexShader: bodyVertex,
    fragmentShader: bodyFragment,
    uniforms: { uOpacity: { value: 0.92 }, uLime: { value: LIME } },
    transparent: true,
  }));
  const body = new THREE.Mesh(track(new THREE.SphereGeometry(R * 0.995, 64, 48)), bodyMaterial);
  body.renderOrder = 1;
  spin.add(body);

  makeWire(1, 2);

  /* Rings */
  const ringGroup = new THREE.Group();
  ringGroup.rotation.z = 0.47;
  const ringTilt = new THREE.Group();
  ringTilt.rotation.x = 0.21;
  ringGroup.add(ringTilt);
  rig.add(ringGroup);

  const ringMaterials: THREE.ShaderMaterial[] = [];
  const ringSpecs = [
    { radius: 224, dash: 22, strength: 0.75, speed: 0.22 },
    { radius: 211, dash: 0, strength: 1, speed: 0.38 },
    { radius: 197, dash: 0, strength: 0.7, speed: 0.3 },
  ];
  for (const spec of ringSpecs) {
    const segments = 360;
    const positions: number[] = [];
    const angles: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      positions.push(Math.cos(a) * spec.radius, 0, Math.sin(a) * spec.radius);
      angles.push(a);
    }
    const geometry = track(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("aAngle", new THREE.Float32BufferAttribute(angles, 1));
    const material = track(new THREE.ShaderMaterial({
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      uniforms: {
        uReveal: { value: 0 },
        uHead: { value: 0 },
        uDash: { value: spec.dash },
        uStrength: { value: spec.strength },
        uLime: { value: LIME },
      },
      transparent: true,
      depthWrite: false,
    }));
    ringMaterials.push(material);
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 3;
    ringTilt.add(line);
  }

  /* Satellites riding the rings */
  const satellites = [
    { ring: 1, speed: 0.34, offset: 0, size: 6 },
    { ring: 0, speed: 0.2, offset: 2.4, size: 4.5 },
    { ring: 2, speed: -0.27, offset: 4.1, size: 4 },
    { ring: 1, speed: 0.34, offset: 3.4, size: 3.5 },
  ];
  const satPositions = new Float32Array(satellites.length * 3);
  const satGeometry = track(new THREE.BufferGeometry());
  satGeometry.setAttribute("position", new THREE.BufferAttribute(satPositions, 3));
  satGeometry.setAttribute("aSize", new THREE.Float32BufferAttribute(satellites.map((s) => s.size * 2.2), 1));
  satGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(satellites.map((_, i) => i * 0.37), 1));
  satGeometry.setAttribute("aAlpha", new THREE.Float32BufferAttribute(satellites.map(() => 1), 1));
  const satMaterial = track(new THREE.ShaderMaterial({
    vertexShader: pointsVertex,
    fragmentShader: pointsFragment,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTwinkle: { value: 0.3 },
      uColor: { value: new THREE.Color("#EFFFB8") },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  const satPoints = new THREE.Points(satGeometry, satMaterial);
  satPoints.renderOrder = 4;
  satPoints.frustumCulled = false;
  ringTilt.add(satPoints);

  /* Dust */
  const dustCount = 180;
  const dustPositions: number[] = [];
  const dustSizes: number[] = [];
  const dustPhases: number[] = [];
  const dustAlphas: number[] = [];
  for (let i = 0; i < dustCount; i++) {
    const a = i * 2.39996323;
    const d = 150 + ((i * 89) % 120) + (i % 7) * 3;
    const h = (((i * 37) % 23) - 11) * 2.2;
    dustPositions.push(Math.cos(a) * d, h, Math.sin(a) * d);
    dustSizes.push(i % 11 === 0 ? 4.2 : i % 3 === 0 ? 2.8 : 1.9);
    dustPhases.push((i * 0.618) % 1);
    dustAlphas.push(0.2 + (i % 6) * 0.13);
  }
  const dustGeometry = track(new THREE.BufferGeometry());
  dustGeometry.setAttribute("position", new THREE.Float32BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute("aSize", new THREE.Float32BufferAttribute(dustSizes, 1));
  dustGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(dustPhases, 1));
  dustGeometry.setAttribute("aAlpha", new THREE.Float32BufferAttribute(dustAlphas, 1));
  const dustMaterial = track(new THREE.ShaderMaterial({
    vertexShader: pointsVertex,
    fragmentShader: pointsFragment,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTwinkle: { value: 1 },
      uColor: { value: LIME },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  }));
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.renderOrder = 3;
  const dustSpin = new THREE.Group();
  dustSpin.add(dust);
  const dustTilt = new THREE.Group();
  dustTilt.rotation.set(0.24, 0, 0.47);
  dustTilt.add(dustSpin);
  rig.add(dustTilt);

  /* City pins */
  const pinPositions = cities.map((c) => onSphere(c.lat, c.lon, R * 1.004));
  const pinGeometry = track(new THREE.BufferGeometry());
  pinGeometry.setAttribute("position", new THREE.Float32BufferAttribute(pinPositions.flatMap((p) => [p.x, p.y, p.z]), 3));
  pinGeometry.setAttribute("aSize", new THREE.Float32BufferAttribute(cities.map((_, i) => (i === 0 ? 9 : 6)), 1));
  pinGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(cities.map((_, i) => i * 0.13), 1));
  pinGeometry.setAttribute("aAlpha", new THREE.Float32BufferAttribute(cities.map(() => 1), 1));
  const pinMaterial = track(new THREE.ShaderMaterial({
    vertexShader: pointsVertex,
    fragmentShader: pointsFragment,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTwinkle: { value: 0.25 },
      uColor: { value: LIME },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  }));
  const pins = new THREE.Points(pinGeometry, pinMaterial);
  pins.renderOrder = 5;
  spin.add(pins);

  /* Pulses (tangent rings on the surface) */
  const pulseGeometry = track(new THREE.PlaneGeometry(1, 1));
  type Pulse = { mesh: THREE.Mesh; material: THREE.ShaderMaterial; start: number; length: number; size: number; active: boolean };
  const pulses: Pulse[] = Array.from({ length: 10 }, () => {
    const material = track(new THREE.ShaderMaterial({
      vertexShader: uvVertex,
      fragmentShader: pulseFragment,
      uniforms: { uProgress: { value: 0 }, uLime: { value: LIME } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(pulseGeometry, material);
    mesh.visible = false;
    mesh.renderOrder = 5;
    spin.add(mesh);
    return { mesh, material, start: 0, length: 1.6, size: 26, active: false };
  });
  const firePulse = (cityIndex: number, now: number, size = 26) => {
    const pulse = pulses.find((p) => !p.active) ?? pulses[0];
    const p = pinPositions[cityIndex];
    pulse.mesh.position.copy(p).multiplyScalar(1.003);
    spin.updateMatrixWorld();
    pulse.mesh.lookAt(spin.localToWorld(p.clone().multiplyScalar(2)));
    pulse.start = now;
    pulse.size = size;
    pulse.active = true;
    pulse.mesh.visible = true;
  };

  /* Arcs */
  type Arc = { line: THREE.Line; material: THREE.ShaderMaterial; head: THREE.Vector3[]; from: number; to: number; start: number; active: boolean };
  const arcs: Arc[] = routes.map(([from, to]) => {
    const a = pinPositions[from].clone().normalize();
    const b = pinPositions[to].clone().normalize();
    const angle = a.angleTo(b);
    const lift = 0.06 + angle * 0.3;
    const steps = Math.max(24, Math.round(angle * 90));
    const pts: THREE.Vector3[] = [];
    const ts: number[] = [];
    const q = new THREE.Quaternion();
    const axis = new THREE.Vector3().crossVectors(a, b).normalize();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      q.setFromAxisAngle(axis, angle * t);
      pts.push(a.clone().applyQuaternion(q).multiplyScalar(R * (1.006 + lift * Math.sin(Math.PI * t))));
      ts.push(t);
    }
    const geometry = track(new THREE.BufferGeometry().setFromPoints(pts));
    geometry.setAttribute("aT", new THREE.Float32BufferAttribute(ts, 1));
    const material = track(new THREE.ShaderMaterial({
      vertexShader: arcVertex,
      fragmentShader: arcFragment,
      uniforms: { uHead: { value: 0 }, uTail: { value: 0 }, uOpacity: { value: 1 }, uLime: { value: LIME } },
      transparent: true,
      depthWrite: false,
    }));
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 4;
    line.visible = false;
    spin.add(line);
    return { line, material, head: pts, from, to, start: 0, active: false };
  });

  const comets = new Float32Array(arcs.length * 3);
  const cometAlpha = new Float32Array(arcs.length);
  const cometGeometry = track(new THREE.BufferGeometry());
  cometGeometry.setAttribute("position", new THREE.BufferAttribute(comets, 3));
  cometGeometry.setAttribute("aAlpha", new THREE.BufferAttribute(cometAlpha, 1));
  cometGeometry.setAttribute("aSize", new THREE.Float32BufferAttribute(arcs.map(() => 12), 1));
  cometGeometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(arcs.map(() => 0), 1));
  const cometMaterial = track(new THREE.ShaderMaterial({
    vertexShader: pointsVertex,
    fragmentShader: pointsFragment,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uTwinkle: { value: 0 },
      uColor: { value: new THREE.Color("#F4FFD0") },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  const cometPoints = new THREE.Points(cometGeometry, cometMaterial);
  cometPoints.renderOrder = 6;
  cometPoints.frustumCulled = false;
  spin.add(cometPoints);

  /* ------------------------------------------------------------ state */

  const ARC_TRAVEL = 1.7;
  const ARC_FADE = 0.9;
  let nextArcAt = 1.9;
  let routeCursor = 0;

  // Start with Tehran turned slightly left of centre, then spin eastward.
  let spinAngle = -cities[0].lon * deg - 0.5;
  let spinVelocity = 0.9; // radians/sec, decays to cruise speed during the intro
  const CRUISE = 0.11;

  const pointerTarget = new THREE.Vector2();
  const pointerCurrent = new THREE.Vector2();
  let dragging = false;
  let dragLastX = 0;
  let dragLastTime = 0;

  let width = 0;
  let height = 0;
  const resize = () => {
    const box = canvas.getBoundingClientRect();
    if (box.width === width && box.height === height) return;
    width = box.width;
    height = box.height;
    renderer.setSize(width, height, false);
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  let visible = true;
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  });
  intersection.observe(canvas);
  const onVisibility = () => { if (!document.hidden) schedule(); };
  document.addEventListener("visibilitychange", onVisibility);

  let lastTime = performance.now();
  let paused = false;
  let elapsed = 0;
  let frameId = 0;
  let disposed = false;

  const tick = () => {
    frameId = 0;
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 1 / 20);
    lastTime = now;
    elapsed += dt;
    const t = elapsed;

    // Intro choreography.
    const introGlobe = easeOutExpo(phase(t, 0, 1.6));
    const reveal = easeOutCubic(phase(t, 0.1, 1.7));
    const ringReveal = easeOutCubic(phase(t, 0.45, 1.5));
    const fadeIn = easeOutCubic(phase(t, 0.2, 1.4));

    globeRig.scale.setScalar(0.84 + 0.16 * introGlobe);
    haloMaterial.uniforms.uOpacity.value = fadeIn;
    haloMaterial.uniforms.uTime.value = t;
    wireUniforms.uReveal.value = reveal;
    wireUniforms.uTime.value = t;
    bodyMaterial.uniforms.uOpacity.value = 0.92 * fadeIn;
    // Scan band: one pass during the intro, then every 7 seconds.
    const scanCycle = t < 2 ? phase(t, 0.6, 1.4) : ((t - 2) % 7) / 2.4;
    wireUniforms.uScan.value = scanCycle <= 1 ? 1.25 - scanCycle * 2.5 : 2;

    for (const [i, material] of ringMaterials.entries()) {
      material.uniforms.uReveal.value = ringReveal;
      material.uniforms.uHead.value = (t * ringSpecs[i].speed * 2 + i * 2.1) % (Math.PI * 2);
    }

    // Spin with inertia: drag adds velocity, which settles back to cruise.
    if (!dragging) spinVelocity += (CRUISE - spinVelocity) * Math.min(1, dt * 1.4);
    spinAngle += spinVelocity * dt;
    spin.rotation.y = spinAngle;

    // Pointer parallax, smoothed.
    pointerCurrent.lerp(pointerTarget, Math.min(1, dt * 4));
    globeRig.rotation.set(pointerCurrent.y * 0.14, pointerCurrent.x * 0.2, 0);
    globeRig.position.set(pointerCurrent.x * 6, -pointerCurrent.y * 5, 0);
    ringGroup.position.set(pointerCurrent.x * 11, -pointerCurrent.y * 9, 0);
    ringGroup.rotation.x = pointerCurrent.y * 0.12;
    dustTilt.position.set(pointerCurrent.x * 18, -pointerCurrent.y * 14, 0);
    dustSpin.rotation.y = t * 0.035;

    for (const material of [dustMaterial, satMaterial, pinMaterial, cometMaterial]) material.uniforms.uTime.value = t;
    dustMaterial.uniforms.uOpacity.value = fadeIn;
    satMaterial.uniforms.uOpacity.value = ringReveal;
    pinMaterial.uniforms.uOpacity.value = easeOutCubic(phase(t, 1.2, 0.8));

    satellites.forEach((s, i) => {
      const a = s.offset + t * s.speed;
      const r = ringSpecs[s.ring].radius;
      satPositions[i * 3] = Math.cos(a) * r;
      satPositions[i * 3 + 1] = 0;
      satPositions[i * 3 + 2] = Math.sin(a) * r;
    });
    satGeometry.attributes.position.needsUpdate = true;

    // Launch arcs.
    if (t >= nextArcAt) {
      const arc = arcs[routeCursor % arcs.length];
      routeCursor++;
      if (!arc.active) {
        arc.active = true;
        arc.start = t;
        arc.line.visible = true;
        firePulse(arc.from, t, 20);
      }
      nextArcAt = t + 0.75 + ((routeCursor * 0.37) % 0.6);
    }
    arcs.forEach((arc, i) => {
      if (!arc.active) { cometAlpha[i] = 0; return; }
      const local = t - arc.start;
      const head = easeOutCubic(clamp01(local / ARC_TRAVEL));
      const tail = easeOutCubic(clamp01((local - 0.35) / ARC_TRAVEL));
      const fade = 1 - clamp01((local - ARC_TRAVEL) / ARC_FADE);
      arc.material.uniforms.uHead.value = head;
      arc.material.uniforms.uTail.value = Math.min(tail, head);
      arc.material.uniforms.uOpacity.value = fade;
      const p = arc.head[Math.min(arc.head.length - 1, Math.round(head * (arc.head.length - 1)))];
      comets[i * 3] = p.x;
      comets[i * 3 + 1] = p.y;
      comets[i * 3 + 2] = p.z;
      cometAlpha[i] = head < 1 ? 1 : 0;
      if (head >= 1 && arc.line.userData.landed !== arc.start) {
        arc.line.userData.landed = arc.start;
        firePulse(arc.to, t, 34);
      }
      if (local > ARC_TRAVEL + ARC_FADE) {
        arc.active = false;
        arc.line.visible = false;
      }
    });
    cometGeometry.attributes.position.needsUpdate = true;
    cometGeometry.attributes.aAlpha.needsUpdate = true;

    for (const pulse of pulses) {
      if (!pulse.active) continue;
      const k = (t - pulse.start) / pulse.length;
      if (k >= 1) { pulse.active = false; pulse.mesh.visible = false; continue; }
      pulse.material.uniforms.uProgress.value = easeOutCubic(k);
      pulse.mesh.scale.setScalar(pulse.size);
    }

    renderer.render(scene, camera);

    schedule();
  };

  function schedule() {
    if (frameId || disposed) return;
    if (!visible || document.hidden) {
      paused = true;
      return;
    }
    if (paused) {
      paused = false;
      lastTime = performance.now();
    }
    frameId = requestAnimationFrame(tick);
  }
  schedule();

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      for (const item of disposables) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
    pointer(x, y) { pointerTarget.set(x, y); },
    pointerLeave() { pointerTarget.set(0, 0); },
    dragStart(x) {
      dragging = true;
      dragLastX = x;
      dragLastTime = performance.now();
    },
    dragMove(x) {
      if (!dragging) return;
      const now = performance.now();
      const dx = x - dragLastX;
      const dtMs = Math.max(8, now - dragLastTime);
      const delta = (dx / Math.max(width, 1)) * 4.2;
      spinAngle += delta;
      spinVelocity = THREE.MathUtils.clamp((delta / dtMs) * 1000, -6, 6);
      dragLastX = x;
      dragLastTime = now;
    },
    dragEnd() { dragging = false; },
  };
}
