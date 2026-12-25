import { translator, type Locale } from "./locale";

export type Localized = Record<Locale, string>;
export const localized = (fa: string, en: string): Localized => ({ fa, en, ru: translator("ru")(en) });
export const pick = (value: Localized, locale: Locale) => value[locale];

export const needIds = ["content", "support", "sales", "visual", "site", "coding", "ops", "research"] as const;
export type NeedId = (typeof needIds)[number];

export const businessIds = ["cafe", "shop", "freelancer", "creator", "tech", "education", "service", "trade", "general"] as const;
export type BusinessType = (typeof businessIds)[number];
export type TeamSize = "solo" | "small" | "team" | "large";
export type BudgetMode = "lean" | "balanced" | "quality";
export type IranPriority = "important" | "any";

export interface NeedDefinition {
  label: Localized;
  description: Localized;
}

export const needs: Record<NeedId, NeedDefinition> = {
  content: {
    label: localized("تولید محتوا و متن", "Content and copy"),
    description: localized("پست، کپشن، مقاله، خبرنامه و متن‌های فروش", "Posts, captions, articles and newsletters"),
  },
  support: {
    label: localized("پاسخ‌گویی و پشتیبانی", "Customer support"),
    description: localized("جواب مشتری‌ها، دایرکت، سفارش‌گیری و سوالات پرتکرار", "Replies, DMs, orders and repeat questions"),
  },
  sales: {
    label: localized("فروش و بازاریابی", "Sales and marketing"),
    description: localized("جذب مشتری، تبلیغات، پروپوزال و پیگیری فروش", "Leads, ads, proposals and follow-ups"),
  },
  visual: {
    label: localized("طراحی، عکس و ویدیو", "Visuals and video"),
    description: localized("پست بصری، عکس محصول، ریلز، صدا و برند", "Graphics, product photos, reels and voice"),
  },
  site: {
    label: localized("سایت و فروشگاه آنلاین", "Website and online store"),
    description: localized("لندینگ، سایت معرفی، فروشگاه و فرم سفارش", "Landing pages, websites, stores and order forms"),
  },
  coding: {
    label: localized("برنامه‌نویسی و محصول", "Coding and product"),
    description: localized("نوشتن کد، رفع باگ، ساخت اپ و توسعهٔ محصول", "Writing code, fixing bugs and shipping an app"),
  },
  ops: {
    label: localized("نظم کار و اتوماسیون", "Operations and automation"),
    description: localized("کارهای تکراری، گزارش، فاکتور، انبار و هماهنگی تیم", "Repetitive work, reports, invoices and team coordination"),
  },
  research: {
    label: localized("تحقیق، تحلیل و یادگیری", "Research and learning"),
    description: localized("تحقیق بازار، بررسی رقبا، خلاصه‌سازی و یادگیری", "Market research, competitors, summaries and learning"),
  },
};

export const budgets: Record<BudgetMode, { label: Localized; hint: Localized }> = {
  lean: {
    label: localized("کم‌هزینه", "Budget-first"),
    hint: localized("اول ارزان‌ترین گزینه‌های کارآمد", "Cheapest workable options first"),
  },
  balanced: {
    label: localized("متعادل", "Balanced"),
    hint: localized("تعادل قیمت و کیفیت", "A balance of price and quality"),
  },
  quality: {
    label: localized("بهترین کیفیت", "Best quality"),
    hint: localized("بهترین کیفیت، حتی اگر گران‌تر باشد", "Best result, even if it costs more"),
  },
};

export const iranPriorities: Record<IranPriority, { label: Localized; hint: Localized }> = {
  important: {
    label: localized("مهمه", "Matters to me"),
    hint: localized("گزینه‌های قابل‌دسترس‌تر از ایران جلوتر می‌افتند", "Options that are easier to use from Iran rank higher"),
  },
  any: {
    label: localized("فرقی نمی‌کنه", "Doesn't matter"),
    hint: localized("فقط کیفیت و قیمت را می‌سنجیم", "We compare quality and price only"),
  },
};

export const teamLabels: Record<TeamSize, Localized> = {
  solo: localized("فردی", "Solo"),
  small: localized("تیم کوچک", "Small team"),
  team: localized("تیمی", "Team"),
  large: localized("سازمان", "Organization"),
};

export interface BusinessDefinition {
  label: Localized;
  keywords: string[];
  /** Baseline importance of each need before the user's own words are added. */
  preset: Partial<Record<NeedId, number>>;
  defaultTeam: TeamSize;
  technical?: boolean;
}

export const businesses: Record<BusinessType, BusinessDefinition> = {
  cafe: {
    label: localized("کافه یا رستوران", "Café or restaurant"),
    keywords: ["کافه", "کافی شاپ", "رستوران", "غذاخوری", "فست فود", "قهوه", "کباب", "پیتزا", "ساندویچ", "شیرینی", "قنادی", "نانوایی", "بستنی", "آبمیوه", "کترینگ", "فودکورت", "تحویل غذا", "menu", "cafe", "café", "coffee shop", "restaurant", "bakery", "pizzeria", "catering", "fast food"],
    preset: { support: 5, content: 4, visual: 4, sales: 3, ops: 2 },
    defaultTeam: "small",
  },
  shop: {
    label: localized("فروشگاه یا فروش آنلاین", "Shop or online store"),
    keywords: ["فروشگاه", "فروش آنلاین", "فروش اینترنتی", "اینترنتی می فروشم", "آنلاین می فروشم", "لوازم خانگی", "پوشاک", "لباس", "کفش", "آرایشی", "بهداشتی", "عطر", "زیورآلات", "دست ساز", "صنایع دستی", "لوازم", "عمده فروشی", "پخش", "انبار", "سبد خرید", "ارسال سفارش", "گل و گیاه", "سوپرمارکت", "هایپر", "online store", "online shop", "ecommerce", "e-commerce", "retail", "boutique", "clothing", "cosmetics", "perfume", "jewelry", "handmade", "wholesale", "store", "shop"],
    preset: { site: 5, sales: 4, content: 4, support: 4, visual: 3, ops: 2 },
    defaultTeam: "small",
  },
  freelancer: {
    label: localized("فریلنسر یا متخصص", "Freelancer or specialist"),
    keywords: ["فریلنسر", "فریلنس", "طراح", "گرافیست", "عکاس", "نویسنده", "مترجم", "مشاور", "وکیل", "حسابدار", "معمار", "تدوینگر", "موشن", "برنامه نویس آزاد", "پروژه ای", "قرارداد", "پروپوزال", "سفارش طراحی", "freelancer", "freelance", "designer", "photographer", "writer", "translator", "consultant", "lawyer", "accountant", "architect", "self-employed", "client work"],
    preset: { sales: 5, content: 3, ops: 3, visual: 3, research: 2 },
    defaultTeam: "solo",
  },
  creator: {
    label: localized("تولیدکنندهٔ محتوا", "Content creator"),
    keywords: ["اینفلوئنسر", "تولیدکننده محتوا", "تولید محتوا", "یوتیوبر", "یوتیوب", "پادکستر", "پادکست", "بلاگر", "وبلاگ نویس", "محتواساز", "استریمر", "پیج اینستاگرام", "کانال تلگرام", "کانال یوتیوب", "فالوور", "creator", "content creator", "influencer", "youtuber", "podcaster", "blogger", "streamer", "instagram page"],
    preset: { content: 5, visual: 5, sales: 3, ops: 2 },
    defaultTeam: "solo",
  },
  tech: {
    label: localized("تیم نرم‌افزاری یا استارتاپ", "Software team or startup"),
    keywords: ["استارتاپ", "تیم نرم افزاری", "شرکت نرم افزاری", "نرم افزاری", "نرم افزار", "ساس", "پلتفرم", "محصول نرم افزاری", "توسعه محصول", "برنامه نویس", "برنامه نویسی", "توسعه دهنده", "تیم فنی", "دواپس", "اپلیکیشن", "وب اپ", "startup", "saas", "software team", "software company", "developer", "software product", "tech team", "devops", "indie developer", "web app", "mobile app"],
    preset: { coding: 5, research: 3, ops: 3, content: 3, site: 2 },
    defaultTeam: "solo",
    technical: true,
  },
  education: {
    label: localized("آموزش و تدریس", "Education and teaching"),
    keywords: ["معلم", "مدرس", "آموزشگاه", "آموزش آنلاین", "تدریس", "دوره", "کلاس", "کنکور", "دانشجو", "دانشگاه", "مدرسه", "مربی", "آموزش زبان", "جزوه", "امتحان", "پایان نامه", "teacher", "tutor", "school", "academy", "course", "courses", "teaching", "online course", "university", "student", "coaching"],
    preset: { content: 5, sales: 4, visual: 3, support: 3, ops: 2 },
    defaultTeam: "solo",
  },
  service: {
    label: localized("خدمات محلی یا کلینیک", "Local service or clinic"),
    keywords: ["کلینیک", "مطب", "دندانپزشک", "پزشک", "سالن زیبایی", "آرایشگاه", "مشاور املاک", "بنگاه", "تعمیرات", "تعمیرگاه", "خدمات", "بیمه", "گردشگری", "آژانس", "تاکسی", "پیک", "خشکشویی", "باشگاه", "نظافت", "لوله کشی", "برقکار", "تاسیسات", "پزشکی", "فیزیوتراپی", "clinic", "doctor", "dentist", "salon", "barber", "real estate", "repair", "services", "insurance", "tourism", "travel agency", "taxi", "delivery", "gym", "trainer", "cleaning", "plumbing", "electrician", "physiotherapy"],
    preset: { support: 5, sales: 4, content: 3, ops: 3 },
    defaultTeam: "small",
  },
  trade: {
    label: localized("تولیدی یا عمده‌فروشی", "Manufacturer or wholesale"),
    keywords: ["کارگاه", "تولیدی", "کارخانه", "صنعتی", "تولید کننده", "عمده", "صادرات", "واردات", "مونتاژ", "workshop", "factory", "manufacturer", "manufacturing", "industrial", "b2b", "export", "import", "production", "assembly"],
    preset: { sales: 4, ops: 4, content: 3, support: 3, visual: 2 },
    defaultTeam: "small",
  },
  general: {
    label: localized("کسب‌وکار", "Business"),
    keywords: [],
    preset: { content: 3, sales: 3, ops: 3, research: 3 },
    defaultTeam: "solo",
  },
};

export const needKeywords: Record<NeedId, string[]> = {
  content: ["اینستاگرام", "پیج", "پست", "استوری", "کپشن", "محتوا", "بلاگ", "مقاله", "خبرنامه", "کپی رایتینگ", "سوشال", "لینکدین", "تلگرام", "کانال", "توییت", "سئو", "کلمه کلیدی", "متن تبلیغ", "متن محصول", "توضیح محصول", "توضیحات محصول", "بروشور", "کاتالوگ", "ایمیل مارکتینگ", "instagram", "post", "posts", "caption", "captions", "content", "blog", "article", "articles", "newsletter", "copywriting", "social media", "linkedin", "telegram", "tweet", "seo", "keyword", "product description", "email marketing"],
  support: ["پشتیبانی", "پاسخ", "جواب", "دایرکت", "کامنت", "تیکت", "چت", "سوالات", "سوالات پرتکرار", "پرتکرار", "تماس", "رزرو", "نوبت", "سفارش گیری", "سفارش می گیریم", "پیگیری", "شکایت", "مشتری ها", "ارباب رجوع", "مراجعه کننده", "منشی", "support", "reply", "replies", "replying", "customer", "customers", "dm", "dms", "comment", "comments", "ticket", "tickets", "chat", "faq", "booking", "reservations", "order", "orders", "follow up", "complaint", "reception"],
  sales: ["فروش", "بازاریابی", "تبلیغات", "تبلیغ", "جذب مشتری", "مشتری جدید", "لید", "سرنخ", "پروپوزال", "پیشنهاد قیمت", "قیمت گذاری", "مناقصه", "کمپین", "پیگیری فروش", "تماس سرد", "مارکتینگ", "فروش بیشتر", "سفارش بیشتر", "مشتری جذب", "sales", "sell", "selling", "marketing", "ads", "advertise", "promotion", "promos", "clients", "client", "leads", "lead", "proposal", "proposals", "pricing", "campaign", "outreach", "growth", "more clients", "get more clients"],
  visual: ["طراحی", "طراح", "لوگو", "پوستر", "عکس", "تصویر", "ویدیو", "ریلز", "ریل", "کلیپ", "تدوین", "ادیت", "بنر", "برند", "رابط کاربری", "کاور", "گرافیک", "منو", "عکاسی", "موشن", "اینفوگرافیک", "تامبنیل", "صداگذاری", "صدا گذاری", "design", "designer", "graphic design", "logo", "poster", "photo", "photos", "image", "images", "video", "videos", "reels", "edit", "editing", "banner", "brand", "ui", "ux", "cover", "graphics", "motion", "thumbnail", "voiceover", "voice over", "menu"],
  site: ["سایت", "وبسایت", "وب سایت", "لندینگ", "صفحه فرود", "فروشگاه آنلاین", "فروشگاه اینترنتی", "فروش اینترنتی", "فروش آنلاین", "سفارش آنلاین", "رزرو آنلاین", "منو آنلاین", "منوی آنلاین", "online menu", "اپلیکیشن", "اپ موبایل", "وب اپ", "ووکامرس", "وردپرس", "شاپیفای", "دامنه", "هاست", "درگاه", "درگاه پرداخت", "سبد خرید", "محصول دیجیتال", "دوره آنلاین", "پنل کاربری", "website", "web site", "site", "landing", "landing page", "online store", "online shop", "ecommerce", "e-commerce", "webshop", "shop", "woocommerce", "wordpress", "shopify", "domain", "hosting", "checkout", "payment gateway", "web app"],
  coding: ["برنامه نویسی", "برنامه نویس", "کدنویسی", "کد نویسی", "کد بزن", "کد می زنم", "کد میزنم", "باگ", "دیباگ", "توسعه دهنده", "دولوپر", "نرم افزار", "توسعه محصول", "فرانت اند", "بک اند", "فرانت", "دیتابیس", "ریپازیتوری", "ریپو", "گیت", "اسکریپت", "کامپوننت", "ری اکت", "جاوااسکریپت", "تایپ اسکریپت", "پایتون", "لاراول", "محصول نرم افزاری", "code", "coding", "developer", "dev", "bug", "bugs", "debug", "software", "frontend", "backend", "database", "repo", "repository", "git", "script", "component", "react", "nextjs", "typescript", "javascript", "python", "php", "laravel", "api", "saas", "mvp", "app development"],
  ops: ["حساب و کتاب", "حسابداری", "فاکتور", "صورتحساب", "هزینه", "هزینه ها", "درآمد", "مالیات", "اکسل", "شیت", "صفحه گسترده", "زمان بندی", "نوبت دهی", "تقویم", "انبار", "انبارداری", "اتوماسیون", "کار تکراری", "کارهای تکراری", "تکراری", "اتصال ابزار", "گزارش", "گزارش گیری", "مدیریت پروژه", "تسک", "وظایف", "منظم", "نظم", "هماهنگی", "تیم", "کارمند", "مستندات", "حقوق", "قرارداد", "پیش فاکتور", "ثبت سفارش", "پردازش سفارش", "ارسال سفارش", "accounting", "bookkeeping", "invoice", "invoices", "billing", "expenses", "income", "tax", "excel", "spreadsheet", "schedule", "scheduling", "calendar", "inventory", "automation", "automate", "repetitive", "report", "reports", "reporting", "project management", "tasks", "docs", "organized", "organize", "team", "documentation", "contract", "contracts", "payroll", "operations"],
  research: ["تحقیق", "بازار", "رقبا", "رقیب", "تحلیل", "داده", "آمار", "خلاصه", "یادگیری", "آموزش", "مطالعه", "ترجمه", "مقاله علمی", "منبع", "جستجو", "جست و جو", "بررسی بازار", "تحقیق بازار", "بازخورد", "نظرسنجی", "نظر مشتری", "داده ها", "research", "market research", "competitor", "competitors", "analysis", "analyze", "data", "statistics", "summary", "summarize", "learning", "learn", "study", "translate", "translation", "sources", "survey", "feedback"],
};
