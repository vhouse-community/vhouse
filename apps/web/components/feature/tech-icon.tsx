import { Braces, CodeXml, Map as MapIcon, Paintbrush } from "lucide-react";
import {
  SiAngular, SiAseprite, SiAstro, SiBun, SiCloudflare, SiCss, SiDart, SiDjango, SiDocker, SiDotnet,
  SiDrizzle, SiExpo, SiFastapi, SiFirebase, SiFlutter, SiGo, SiGodotengine, SiHtml5, SiJavascript,
  SiKotlin, SiLaravel, SiMaplibre, SiMarkdown, SiMongodb, SiNestjs, SiNextdotjs, SiNodedotjs, SiNuxt,
  SiPhp, SiPostgresql, SiPrisma, SiPython, SiReact, SiRedis, SiRuby, SiRubyonrails, SiRust, SiSqlite,
  SiSupabase, SiSvelte, SiSwift, SiTailwindcss, SiTypescript, SiUnity, SiVercel, SiVite, SiVuedotjs, SiZod,
} from "react-icons/si";

export const technologies = [
  ["React", SiReact, "React.js ReactJS"], ["Next.js", SiNextdotjs, "NextJS Next"], ["TypeScript", SiTypescript, "TS"],
  ["Vue.js", SiVuedotjs, "Vue VueJS"], ["Tailwind CSS", SiTailwindcss, "TailwindCSS"], ["Flutter", SiFlutter, ""],
  ["Angular", SiAngular, "Angular.js AngularJS"], ["Aseprite", SiAseprite, ""], ["Astro", SiAstro, ""],
  ["Bun", SiBun, ""], ["C#", Braces, "CSharp"], ["Canvas", Paintbrush, "Canvas API"],
  ["Cloudflare", SiCloudflare, "Workers Pages"], ["CSS", SiCss, "CSS3"], ["Dart", SiDart, ""], ["Django", SiDjango, ""],
  ["Docker", SiDocker, "Containers"], [".NET", SiDotnet, "Dotnet ASP.NET"], ["Drizzle", SiDrizzle, "ORM"],
  ["Expo", SiExpo, ""], ["FastAPI", SiFastapi, "Fast API"], ["Firebase", SiFirebase, "Firestore"],
  ["Go", SiGo, "Golang"], ["Godot", SiGodotengine, "Godot Engine"], ["GDScript", Braces, "Godot"],
  ["HTML", SiHtml5, "HTML5"], ["JavaScript", SiJavascript, "JS"], ["Kotlin", SiKotlin, ""], ["Laravel", SiLaravel, ""],
  ["MapLibre", SiMaplibre, ""], ["Markdown", SiMarkdown, ""], ["MongoDB", SiMongodb, "Mongo"],
  ["NestJS", SiNestjs, "Nest.js"], ["Node.js", SiNodedotjs, "NodeJS Node"], ["Nuxt", SiNuxt, "Nuxt.js NuxtJS"],
  ["PHP", SiPhp, ""], ["PostgreSQL", SiPostgresql, "Postgres PG"], ["Prisma", SiPrisma, "ORM"],
  ["Python", SiPython, ""], ["React Native", SiReact, "RN"], ["Redis", SiRedis, ""], ["Ruby", SiRuby, ""],
  ["Ruby on Rails", SiRubyonrails, "Rails RoR"], ["Rust", SiRust, ""], ["SQLite", SiSqlite, ""],
  ["Supabase", SiSupabase, ""], ["Svelte", SiSvelte, "SvelteKit"], ["Swift", SiSwift, "SwiftUI"], ["Tiled", MapIcon, ""],
  ["Unity", SiUnity, ""], ["Vercel", SiVercel, ""], ["Vite", SiVite, ""], ["Zod", SiZod, ""],
] as const;

export const techSearchKey = (value: string) => value.normalize("NFKC").toLowerCase().trim();

const icons = new Map(technologies.flatMap(([name, icon, aliases]) =>
  [name, ...aliases.split(" ")].filter(Boolean).map((key) => [techSearchKey(key), icon] as const)));
for (const [name, icon] of technologies) icons.set(techSearchKey(name), icon);

export function TechIcon({ name, size = 14 }: { name: string; size?: number }) {
  const Icon = icons.get(techSearchKey(name)) ?? CodeXml;
  return <Icon size={size} aria-hidden />;
}
