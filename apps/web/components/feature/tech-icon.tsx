import { Braces, CodeXml, Map, Paintbrush } from "lucide-react";
import {
  SiAseprite, SiDart, SiExpo, SiFastapi, SiFlutter, SiGodotengine, SiJavascript, SiMarkdown,
  SiNextdotjs, SiPostgresql, SiPython, SiReact, SiSqlite, SiSupabase, SiSvelte, SiTypescript, SiUnity,
} from "react-icons/si";

const icons = {
  react: SiReact, "react native": SiReact, "next.js": SiNextdotjs, flutter: SiFlutter, expo: SiExpo,
  sqlite: SiSqlite, postgresql: SiPostgresql, supabase: SiSupabase, unity: SiUnity, godot: SiGodotengine,
  aseprite: SiAseprite, canvas: Paintbrush, tiled: Map, maplibre: Map, markdown: SiMarkdown,
  gdscript: Braces, "c#": Braces, dart: SiDart, svelte: SiSvelte, typescript: SiTypescript,
  javascript: SiJavascript, python: SiPython, fastapi: SiFastapi,
};

export function TechIcon({ name }: { name: string }) {
  const tech = name.toLowerCase().trim();
  const Icon = Object.hasOwn(icons, tech) ? icons[tech as keyof typeof icons] : CodeXml;
  return <Icon size={13} aria-hidden />;
}
