// Generates the install icons, shortcut icons and iOS launch screens in public/pwa.
// Run from apps/web: node scripts/pwa-assets.mjs
import { mkdir } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { ChatsCircleIcon, PlusCircleIcon, RocketLaunchIcon, UserCircleIcon } from "@phosphor-icons/react/dist/ssr";

const out = new URL("../public/pwa/", import.meta.url);
const file = (name) => new URL(name, out).pathname;
const canvas = "#090a0c";
const lime = "#d5fa62";
await mkdir(out, { recursive: true });

// Black V on transparent: the single source for every generated mark.
const mark = file("vhouse-transparent-512.png");
const glyph = (size, color) => sharp(mark).resize(size, size).composite([{ input: { create: { width: size, height: size, channels: 4, background: color } }, blend: "in" }]).png().toBuffer();

// "any" icons: a white tile with the black mark, as shown on light launchers and the browser UI.
for (const size of [48, 72, 96, 128, 144, 152, 192, 256, 384, 512]) {
  await sharp(file("vhouse-512.png")).resize(size, size).png().toFile(file(`icon-any-${size}.png`));
}

// Maskable: the mark sits inside the 80% safe zone on a full-bleed white square.
for (const size of [192, 512]) {
  await sharp(file("vhouse-maskable-512.png")).resize(size, size).flatten({ background: "#ffffff" }).png().toFile(file(`icon-maskable-${size}.png`));
}

// Monochrome: Android themed icons use only the alpha channel.
await sharp(await glyph(512, "#ffffff")).png().toFile(file("icon-monochrome-512.png"));

// Shortcut icons: a lime Phosphor glyph on the app canvas.
const shortcuts = { projects: RocketLaunchIcon, community: ChatsCircleIcon, submit: PlusCircleIcon, profile: UserCircleIcon };
for (const [name, Icon] of Object.entries(shortcuts)) {
  const svg = renderToStaticMarkup(createElement(Icon, { size: 60, weight: "fill", color: lime }));
  const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="22" fill="${canvas}"/></svg>`);
  await sharp(tile).composite([{ input: Buffer.from(svg), top: 18, left: 18 }]).png().toFile(file(`shortcut-${name}.png`));
}

// iOS launch screens (portrait): the white mark centred on the app canvas.
export const startupSizes = [
  [640, 1136, 2], [750, 1334, 2], [828, 1792, 2], [1125, 2436, 3], [1170, 2532, 3], [1179, 2556, 3],
  [1206, 2622, 3], [1242, 2688, 3], [1284, 2778, 3], [1290, 2796, 3], [1320, 2868, 3], [1536, 2048, 2],
  [1668, 2388, 2], [2048, 2732, 2],
];
for (const [width, height] of startupSizes) {
  const size = Math.round(Math.min(width, height) * 0.28);
  await sharp({ create: { width, height, channels: 3, background: canvas } })
    .composite([{ input: await glyph(size, "#ffffff"), gravity: "centre" }])
    .png({ compressionLevel: 9 }).toFile(file(`startup-${width}x${height}.png`));
}
console.log("PWA assets written to", out.pathname);
