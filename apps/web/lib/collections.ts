import { isCurrentLaunchWeek, isPreviousLaunchWeek } from "./launch-week";
import { compareProjectRank } from "./project-ranking";
import { searchableTagline } from "./project-languages";
import type { Maker, Project } from "./types";
import type { ToolSummary } from "./tools";

export const collections = {
  "/projects/ai": ["AI projects", "پروژه‌های هوش مصنوعی", "Explore AI products and the models and tools their makers use.", "محصولات هوش مصنوعی رو ببین و با مدل‌ها و ابزارهایی که سازنده‌ها استفاده کردن آشنا شو."],
  "/projects/open-source": ["Open-source projects", "پروژه‌های متن‌باز", "Find public projects to study, test or contribute to. Check each repository for its contribution guide.", "پروژه‌هایی رو پیدا کن که می‌تونی کدشون رو بخونی، تست کنی یا در توسعه‌شون مشارکت کنی. راهنمای مشارکت رو در مخزن هر پروژه ببین."],
  "/projects/saas": ["SaaS projects", "نرم‌افزارهای اشتراکی و SaaS", "Compare hosted software and subscription web services by use case and launch stage.", "سرویس‌های نرم‌افزاری تحت وب و محصولات اشتراکی رو بر اساس کاربرد و مرحلهٔ رشد مقایسه کن."],
  "/projects/mobile": ["Mobile apps", "اپلیکیشن‌های موبایل", "See apps built for phones, preview their screens and leave feedback for their teams.", "صفحه‌های اپلیکیشن‌های موبایل رو ببین و تجربهٔ استفاده‌ات رو با تیم سازنده در میون بذار."],
  "/tools/ai": ["AI tools for builders", "ابزارهای هوش مصنوعی برای سازنده‌ها", "Discover coding agents, model tools and AI assistants in the tool directory.", "دستیارهای برنامه‌نویسی، عامل‌های هوشمند و ابزارهای کار با مدل‌ها رو از فهرست ابزارها پیدا کن."],
  "/builders/frontend": ["Frontend developers", "برنامه‌نویس‌های فرانت‌اند", "Meet makers who list frontend skills. Explore their work and availability for collaboration.", "نمونه‌کارهای سازنده‌هایی رو ببین که مهارت‌های فرانت‌اند رو در پروفایلشون ثبت کردن و برای همکاری باهاشون آشنا شو."],
  "/launches/weekly": ["Weekly launches", "منتخب پروژه‌های هفته", "Launches ranked by votes, Saturday through Friday in Tehran. When the week is empty, the previous week is shown.", "پروژه‌های شنبه تا جمعه به وقت تهران، به ترتیب رأی. اگر این هفته هنوز پروژه‌ای منتشر نشده باشه، منتخب هفتهٔ قبل رو می‌بینی."],
} as const;
export type Collection = keyof typeof collections;
export const paths = Object.keys(collections) as Collection[];
export function isCollection(path: string): path is Collection { return Object.hasOwn(collections, path); }

const builderToolCategories = new Set([
  "agents", "agent", "assistant", "codeassist", "code-review", "ai-ide", "ide", "ide_plugin", "cli",
  "appbuilder", "app_builder", "api", "mcp", "automation", "ai-search", "fine-tuning", "integrations",
  "qa-automation", "sql", "spreadsheets", "text-generation", "other",
]);
const builderToolFeatures = new Set([
  "agents", "assistant", "codeassist", "code-review", "ai-ide", "cli", "appbuilder", "api", "mcp",
  "automation", "ai-search", "fine-tuning", "integrations", "qa-automation", "sql", "text-generation",
]);

export function entries(path: Collection, projects: Project[], tools: ToolSummary[], makers: Maker[]): { name: string; text: string; href: string; project?: Project }[] {
  if (path === "/tools/ai") return tools.filter(tool => builderToolCategories.has(tool.category)
    || tool.features?.some((feature) => builderToolFeatures.has(feature.slug))
    || tool.tags?.includes("multiple_models")
    || /\b(ai|llm|gpt|copilot)\b|هوش مصنوعی/i.test(tool.name + " " + tool.tagline))
    .map(tool => ({ name: tool.name, text: tool.tagline, href: "/tools/" + encodeURIComponent(tool.slug) }));
  if (path === "/builders/frontend") return makers.filter(maker =>
    /\b(front[ -]?end|react|vue|svelte|angular|next\.?js|css)\b|فرانت/i.test([maker.bio, maker.skills].join(" ")))
    .map(maker => ({ name: maker.name, text: maker.bio || maker.skills || "@" + maker.handle, href: "/builders/" + encodeURIComponent(maker.handle) }));
  const current = projects.some(p => isCurrentLaunchWeek(p.createdAt));
  return projects.filter(p => {
    const terms = [p.name, searchableTagline(p), ...(p.tags ?? [])].join(" ");
    switch (path) {
      case "/projects/ai": return p.category === "ai" || /\b(ai|llm|gpt)\b|هوش مصنوعی/i.test(terms);
      case "/projects/open-source": return p.stage === "open-source";
      case "/projects/mobile": return p.kind === "mobile" || p.images?.some(image => image.kind === "mobile");
      case "/projects/saas": return /\bsaas\b/i.test(terms) || (p.kind === "web" && p.businessModel === "subscription");
      case "/launches/weekly": return current ? isCurrentLaunchWeek(p.createdAt) : isPreviousLaunchWeek(p.createdAt);
    }
  }).sort(compareProjectRank).map(p => ({
    name: p.name, text: p.tagline, href: "/projects/" + encodeURIComponent(p.slug), project: p,
  }));
}
