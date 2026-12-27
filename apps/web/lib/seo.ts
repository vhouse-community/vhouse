import { one, pageNumber, type SearchParams } from "./ai-directory";
import type { Metadata } from "next";
import { openGraphLocale, translator, type Locale } from "./locale";
import { localePath } from "./locale-path";
import { siteUrl } from "./site";

const copy = {
  "/community": {
    en: ["Maker discussions and requests for help", "Ask for beta testers, share a build update or help another maker solve a development problem."],
    fa: ["گفت‌وگو و درخواست کمک از سازندگان", "برای محصولتان تستر پیدا کنید، از پیشرفت پروژه بنویسید یا به پرسش‌های سازندگان دیگر پاسخ بدهید."],
    ru: ["Обсуждения и взаимопомощь разработчиков", "Найдите тестировщиков, расскажите о ходе разработки или помогите другому автору решить проблему."],
  },
  "/builders": {
    en: ["Independent developers and designers", "Meet Iranian makers, explore their projects and find people to collaborate with."],
    fa: ["برنامه‌نویسان و طراحان مستقل", "با سازندگان ایرانی و پروژه‌هایشان آشنا شوید و برای ایدهٔ بعدی خود همکار پیدا کنید."],
    ru: ["Независимые разработчики и дизайнеры", "Познакомьтесь с авторами из Ирана, изучите их проекты и найдите единомышленников."],
  },
  "/peer-groups": {
    en: ["Peer groups for independent makers", "Find a group of makers with shared interests to exchange feedback and build together."],
    fa: ["گروه‌های همراهی سازندگان مستقل", "برای تبادل تجربه، بازخورد و ساخت محصول، گروهی از سازندگان هم‌مسیر پیدا کنید."],
    ru: ["Группы для авторов проектов", "Найдите сообщество по интересам, обменивайтесь отзывами и работайте над проектами вместе."],
  },
  "/ideas": {
    en: ["Product ideas for indie developers", "Explore ideas from independent makers and find a problem to tackle in your next project."],
    fa: ["ایده‌های ساخت محصول", "ایده‌های سازندگان مستقل را بخوانید و برای پروژهٔ بعدی خود مسئله‌ای برای حل کردن پیدا کنید."],
    ru: ["Идеи для инди-проектов", "Изучите идеи независимых авторов и выберите задачу для своего следующего проекта."],
  },
  "/build-board": {
    en: ["Build logs and project updates", "Follow work in progress as makers share new features, experiments and milestones."],
    fa: ["گزارش ساخت و پیشرفت پروژه‌ها", "از قابلیت‌های تازه، آزمایش‌ها و پیشرفت پروژه‌های در حال ساخت باخبر شوید."],
    ru: ["Дневники разработки и новости проектов", "Следите за разработкой продуктов, экспериментами и новыми функциями в сообщениях авторов."],
  },
  "/starting-up": {
    en: ["Guides to starting a product", "Learn how independent founders test ideas and take their first products to market."],
    fa: ["راهنمای شروع کسب‌وکار مستقل", "از تجربهٔ بنیان‌گذاران مستقل در ارزیابی ایده و عرضهٔ اولین محصول به بازار بخوانید."],
    ru: ["Руководства по запуску продукта", "Узнайте, как независимые основатели проверяют идеи и выводят первые продукты на рынок."],
  },
  "/podcast": {
    en: ["Indie maker podcast", "Explore podcast episodes about the experiences of independent product builders."],
    fa: ["پادکست سازندگان مستقل", "قسمت‌های پادکست دربارهٔ تجربه‌های سازندگان مستقل در مسیر ساخت محصول را مرور کنید."],
    ru: ["Подкаст о независимой разработке", "Изучите выпуски подкаста об опыте авторов независимых продуктов."],
  },
  "/mcp": {
    en: ["Connect AI assistants with vhouse MCP", "Set up the vhouse MCP server, choose permissions and connect your AI assistant to the maker community."],
    fa: ["اتصال دستیار هوش مصنوعی به سرور MCP وی‌هاوس", "سرور MCP وی‌هاوس را تنظیم کنید و با انتخاب سطح دسترسی، دستیار خود را به جامعهٔ سازندگان وصل کنید."],
    ru: ["Подключение ИИ-ассистентов к vhouse через MCP", "Настройте MCP-сервер vhouse, выберите разрешения и подключите помощника к сообществу разработчиков."],
  },
  "/plus": {
    en: ["Plus membership", "Explore vhouse Plus membership and access to premium articles from the maker community."],
    fa: ["عضویت پلاس", "با عضویت پلاس وی‌هاوس و دسترسی به نوشته‌های ویژهٔ جامعهٔ سازندگان آشنا شوید."],
    ru: ["Подписка Plus", "Узнайте о подписке vhouse Plus и доступе к закрытым статьям сообщества."],
  },

  "/": {
    en: ["Launch indie products and find beta testers", "Discover apps, games and open-source projects by independent Iranian makers. Launch your product, get feedback and meet collaborators."],
    fa: ["معرفی محصولات مستقل و جذب تستر", "اپلیکیشن‌ها، بازی‌ها و پروژه‌های متن‌باز سازندگان مستقل ایرانی را کشف کنید. محصولتان را معرفی کنید، بازخورد بگیرید و هم‌تیمی پیدا کنید."],
    ru: ["Запуск инди-проектов и поиск бета-тестировщиков", "Откройте для себя приложения, игры и открытые проекты независимых разработчиков из Ирана. Представьте свой продукт, получите отзывы и найдите команду."],
  },
  "/projects": {
    en: ["Indie apps, games and open-source projects", "Browse products by category and development stage. Try a beta, vote for new launches and share feedback with the makers."],
    fa: ["اپلیکیشن‌ها، بازی‌ها و پروژه‌های متن‌باز", "محصولات مستقل را بر اساس دسته و مرحلهٔ ساخت پیدا کنید، نسخهٔ آزمایشی را امتحان کنید و به محصولات تازه رأی بدهید."],
    ru: ["Инди-приложения, игры и открытые проекты", "Выбирайте продукты по категории и стадии разработки. Пробуйте бета-версии, голосуйте за новинки и делитесь отзывами с авторами."],
  },
  "/blog": {
    en: ["Maker blog on building and launching products", "Read first-hand accounts from indie developers and designers about building apps, testing ideas and launching products."],
    fa: ["بلاگ سازندگان مستقل دربارهٔ ساخت و عرضهٔ محصول", "از تجربهٔ برنامه‌نویسان و طراحان مستقل در ساخت اپلیکیشن، آزمودن ایده‌ها و معرفی محصول به اولین کاربران بخوانید."],
    ru: ["Блог о разработке и запуске продуктов", "Разработчики и дизайнеры делятся опытом создания приложений, проверки идей и запуска продуктов для первых пользователей."],
  },
  "/tools": {
    en: ["AI tools and coding assistants", "Compare AI coding tools by price, features and availability in Iran. See which tools independent developers use in real projects."],
    fa: ["ابزارهای هوش مصنوعی و دستیارهای برنامه‌نویسی", "قیمت، امکانات و دسترسی به ابزارهای هوش مصنوعی در ایران را مقایسه کنید و ببینید برنامه‌نویسان مستقل در پروژه‌هایشان از چه ابزارهایی استفاده می‌کنند."],
    ru: ["ИИ-инструменты и помощники для программирования", "Сравните цены, функции и доступность ИИ-инструментов в Иране. Узнайте, что используют независимые разработчики в своих проектах."],
  },
} as const;

export function languages(path: string) {
  const fa = siteUrl(path);
  return { fa, en: siteUrl(localePath(path, "en")), ru: siteUrl(localePath(path, "ru")), "x-default": fa };
}

export function preview(locale: Locale, path: string) {
  const image = siteUrl(`/share/${locale}${path === "/" ? "/home" : path}`);
  return `${image}${image.includes("?") ? "&" : "?"}v=2`;
}

export function pageMetadata(locale: Locale, path: string, title: string, description: string, image?: string): Metadata {
  const links = languages(path);
  const url = links[locale];
  const images = image ? [{ url: image, width: 1200, height: 630, alt: title }] : undefined;
  return {
    title, description, alternates: { canonical: url, languages: links },
    openGraph: { type: "website", siteName: "vhouse", title, description, url, locale: openGraphLocale(locale), images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export function sectionCopy(locale: Locale, path: string) {
  if (Object.hasOwn(copy, path)) return copy[path as keyof typeof copy][locale];
  const t = translator(locale);
  const section = translatedSections[path];
  if (section) return [t(section[0]), t(section[1])] as const;
}

export function sectionMetadata(locale: Locale, path: string, page = 1) {
  const [name, description] = sectionCopy(locale, path)!;
  const suffix = page > 1 ? `?page=${page}` : "";
  const label = { en: "Page", fa: "صفحهٔ", ru: "Страница" }[locale];
  const title = page > 1 ? `${name} · ${label} ${page.toLocaleString(locale)}` : name;
  return pageMetadata(locale, path + suffix, title, description, preview(locale, path));
}

export function directoryMetadata(locale: Locale, path: string, params: Awaited<SearchParams>) {
  const filtered = ["q", "category", "feature", "pricing", "flag", "iran", "sort", "view", "group"].some(key => one(params[key]));
  const metadata = sectionMetadata(locale, path, filtered ? 1 : pageNumber(params.page));
  if (one(params.q) || one(params.iran)) metadata.robots = { index: false, follow: true };
  return metadata;
}

const translatedSections: Record<string, [string, string]> = {
  "/setups": ["Setups", "Share and discover the skill stacks, prompts, and workflows builders use to start new projects."],
  "/tools/advisor": ["AI tool advisor", "Describe your work in one sentence and get tailored AI tool picks, costs, access from Iran and a practical first step."],
  "/tools/benchmarks": ["Coding benchmarks", "Compare coding agents on terminal tasks and feature work in small codebases."],
  "/tools/companies": ["AI companies", "Who builds the tools and models, where they are based and what else they make."],
  "/tools/compare": ["Compare tools", "Compare pricing, ratings, tasks, capabilities and access from Iran side by side."],
  "/tools/hardware": ["AI hardware", "Memory, bandwidth, power and launch price of the chips that run AI models."],
  "/tools/iran": ["Works in Iran", "Check which AI tools list Iran as a supported region, which run offline, and when each source was reviewed."],
  "/tools/leaderboard": ["AI tool ranking", "The leading AI tools each month, with every move since the month before."],
  "/tools/models": ["AI models", "Find models by license, weight availability and task. Compare context windows and API prices."],
  "/tools/news": ["AI news", "Headlines from AI labs and Hacker News, refreshed every hour. Links open the original page."],
  "/tools/skills": ["Agent skills", "Open skills that teach coding agents new work, ordered by GitHub stars."],
};
