import {
  Bell, BookOpen, Bookmark, Boxes, Building2, ChartColumn, CalendarDays, Clapperboard, Cpu, Hammer, Handshake, House, LayoutGrid, LifeBuoy, Lightbulb,
  Mail, MessagesSquare, Newspaper, PenLine, Plug, Plus, Podcast, Puzzle, Rocket, SlidersHorizontal, Sparkles, Trophy, UserCheck,
  UserRound, Users, Wrench, type LucideIcon,
} from "lucide-react";

export type NavigationItem = { href: string; label: string; icon: LucideIcon };

/** Every section of the site, as listed in the searchable directory. */
export const navigationGroups: { id: string; title: string; items: NavigationItem[] }[] = [
  { id: "projects", title: "Projects and builders", items: [
    { href: "/projects", label: "Products", icon: LayoutGrid },
    { href: "/launches/weekly", label: "This week's launches", icon: CalendarDays },
    { href: "/vibe", label: "Vibe Coding Cup", icon: Trophy },
    { href: "/explore", label: "Explore", icon: Clapperboard },
    { href: "/builders", label: "Builders", icon: Users },
  ] },
  { id: "launch", title: "Build and launch", items: [
    { href: "/submit", label: "New project", icon: Plus },
    { href: "/deployments", label: "Deployments", icon: Rocket },
    { href: "/mcp", label: "AI assistant · MCP", icon: Plug },
  ] },
  { id: "community", title: "Community", items: [
    { href: "/community", label: "Discussions", icon: MessagesSquare },
    { href: "/community?tab=help", label: "Help requests", icon: LifeBuoy },
    { href: "/build-board", label: "Build board", icon: Hammer },
    { href: "/blog", label: "Blog", icon: BookOpen },
    { href: "/podcast", label: "Podcast", icon: Podcast },
    { href: "/ideas", label: "Ideas", icon: Lightbulb },
    { href: "/peer-groups", label: "Peer groups", icon: Handshake },
  ] },
  { id: "ai", title: "AI directory", items: [
    { href: "/tools", label: "Tools", icon: Wrench },
    { href: "/tools/advisor", label: "AI tool advisor", icon: Sparkles },
    { href: "/tools/benchmarks", label: "Benchmarks", icon: ChartColumn },
    { href: "/tools/leaderboard", label: "Ranking", icon: Trophy },
    { href: "/tools/models", label: "Models", icon: Boxes },
    { href: "/tools/companies", label: "Companies", icon: Building2 },
    { href: "/tools/skills", label: "Agent skills", icon: Puzzle },
    { href: "/tools/hardware", label: "Hardware", icon: Cpu },
    { href: "/tools/news", label: "News", icon: Newspaper },
    { href: "/setups", label: "Setups", icon: SlidersHorizontal },
  ] },
  { id: "workspace", title: "Your workspace", items: [
    { href: "/profile", label: "Profile", icon: UserRound },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/messages", label: "Messages", icon: Mail },
    { href: "/saved", label: "Saved", icon: Bookmark },
    { href: "/following", label: "Following", icon: UserCheck },
  ] },
];

/** The routes the sidebar leads with, at every desktop width. */
export const mainItems: NavigationItem[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/projects", label: "Products", icon: LayoutGrid },
  { href: "/explore", label: "Explore", icon: Clapperboard },
  { href: "/community", label: "Community", icon: MessagesSquare },
  { href: "/tools", label: "AI tools", icon: Wrench },
  { href: "/deployments", label: "Deployments", icon: Rocket },
];

const sections = new Map(navigationGroups.flatMap(group => group.items.map(item => [item.href, item])));
const pick = (...hrefs: string[]) => hrefs.map(href => sections.get(href)!);

/** Quieter sidebar groups. A section left out here is still in the directory under "All sections". */
export const sidebarGroups: { id: string; title: string; items: NavigationItem[] }[] = [
  { id: "discover", title: "More to explore", items: pick("/vibe", "/launches/weekly", "/builders", "/blog", "/community?tab=help", "/mcp") },
  { id: "ai", title: "AI directory", items: pick("/tools/advisor", "/tools/benchmarks", "/tools/leaderboard", "/tools/models", "/tools/skills", "/tools/news") },
  { id: "workspace", title: "Your workspace", items: pick("/notifications", "/messages", "/saved", "/following") },
];

export const blogsItem: NavigationItem = { href: "/dashboard/blogs", label: "My blogs", icon: PenLine };

/** The most specific link for this address, so /tools/models selects Models and not Tools. */
export function activeHref(hrefs: string[], path: string, search: string) {
  const params = new URLSearchParams(search);
  return hrefs.filter(href => {
    const [target, query] = href.split("?");
    if (query) return path === target && [...new URLSearchParams(query)].every(([key, value]) => params.get(key) === value);
    return path === target || (target !== "/" && path.startsWith(`${target}/`));
  }).sort((a, b) => b.length - a.length)[0];
}

/** "page" on the section itself, "location" on a page inside it. */
export function currentState(href: string, active: string | undefined, path: string) {
  if (href !== active) return undefined;
  return path === href.split("?")[0] ? "page" : "location";
}
