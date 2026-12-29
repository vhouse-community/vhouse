import dayjs from "dayjs";
import jalaliday from "jalaliday";

dayjs.extend(jalaliday);

export const fontStack =
  '"Vazirmatn Variable", "Vazirmatn", -apple-system, BlinkMacSystemFont, "Segoe UI", Tahoma, sans-serif';

export const S = {
  app: {
    name: "وی‌هاوس",
    adminCenter: "مرکز مدیریت وی‌هاوس",
    adminSubtitle: "مدیریت محتوا، جامعه، نقش‌ها و دسترسی‌های MCP",
    adminFallback: "مدیر سیستم",
    collapseMenu: "بستن منو",
    expandMenu: "باز کردن منو",
  },
  nav: {
    dashboard: "داشبورد",
    searchNav: "جستجو در بخش‌ها...",
    pinned: "بخش‌های سنجاق‌شده",
    pin: "سنجاق کردن",
    unpin: "برداشتن سنجاق",
    openMenu: "باز کردن منو",
    commandOpen: "جستجوی سریع",
    keyboardShortcut: "Ctrl+K",
    logout: "خروج از حساب",
    groupContent: "محتوا و محصولات",
    groupContentHint: "بلاگ، مقالات، پروژه‌ها و ستاپ‌ها",
    groupCommunity: "جامعه و کاربران",
    groupCommunityHint: "کاربران، نقش‌ها، پست‌ها، گروه‌ها و گزارش‌ها",
    groupGrowth: "رشد و درآمد",
    groupGrowthHint: "خبرنامه، تبلیغات و اشتراک‌های پلاس",
    groupPlatform: "پلتفرم و تنظیمات",
    groupPlatformHint: "ایجنت‌ها، اتصال سرویس‌ها و تنظیمات پنل",
    articles: "بلاگ و مقالات",
    projects: "پروژه‌ها",
    setups: "ستاپ‌های AI",
    tools: "ابزارهای AI",
    users: "کاربران و سازندگان",
    rbac: "نقش‌ها و دسترسی‌ها",
    posts: "پست‌های جامعه",
    replies: "پاسخ‌ها و دیدگاه‌ها",
    groups: "گروه‌های جامعه",
    reports: "گزارش‌های تخلف",
    cup: "جام وایب‌کد",
    newsletter: "خبرنامه و ایمیل‌ها",
    advertising: "درخواست‌های تبلیغات",
    subscriptions: "اشتراک‌های پلاس",
    agents: "ایجنت‌ها و MCP",
    appearance: "ظاهر و تم پنل",
    integrations: "اتصال‌های بیرونی",
  },
  common: {
    save: "ذخیره تغییرات",
    create: "ایجاد",
    edit: "ویرایش",
    delete: "حذف",
    cancel: "انصراف",
    refresh: "به‌روزرسانی",
    search: "جستجو...",
    actions: "عملیات",
    createdAt: "تاریخ ایجاد",
    updatedAt: "آخرین ویرایش",
    status: "وضعیت",
    yes: "بله",
    no: "خیر",
    all: "همه",
    confirmDelete: "آیا از حذف این مورد مطمئن هستید؟",
    switchToLight: "حالت روشن",
    switchToDark: "حالت تیره",
    loading: "در حال بارگذاری...",
    noData: "موردی یافت نشد",
    savedSuccess: "تغییرات با موفقیت ذخیره شد.",
    deletedSuccess: "با موفقیت حذف شد.",
    createdSuccess: "با موفقیت ایجاد شد.",
    errorOccurred: "خطایی رخ داد. دوباره تلاش کنید.",
  },
  profile: {
    open: "باز کردن پروفایل ادمین",
    title: "پروفایل و دسترسی‌های من",
    roles: "نقش‌های فعال",
    permissions: "مجوزهای مؤثر",
    mcpActive: "دسترسی MCP ادمین فعال است",
    mcpInactive: "دسترسی MCP ادمین غیرفعال است",
    openAgents: "مدیریت MCP و کلیدها",
  },
  auth: {
    title: "ورود به پنل مدیریت وی‌هاوس",
    subtitle: "با ایمیل و گذرواژه حساب ادمین خود وارد شوید",
    email: "ایمیل",
    emailPlaceholder: "maker@vhouse.local",
    password: "گذرواژه",
    passwordPlaceholder: "گذرواژه خود را وارد کنید",
    submit: "ورود به پنل مدیریت",
    demoHint: "حساب نمونه محلی: maker@vhouse.local / VHouse-demo-2026",
  },
  authErrors: {
    loginFailedTitle: "خطا در ورود",
    forbiddenTitle: "عدم دسترسی ادمین",
    adminOnly: "حساب شما دارای نقش ادمین برای ورود به این پنل نیست.",
    invalidCredentials: "ایمیل یا گذرواژه نادرست است.",
  },
  rbac: {
    title: "مدیریت نقش‌ها و ماتریس دسترسی",
    newRole: "ایجاد نقش جدید",
    editRole: "ویرایش نقش",
    roleKey: "کلید انگلیسی نقش",
    roleName: "نام فارسی نقش",
    description: "توضیحات",
    color: "رنگ برچسب",
    systemRole: "سیستمی",
    customRole: "سفارشی",
    usersCount: "کاربران",
    savePermissions: "ذخیره دسترسی‌های نقش",
    assignRolesTitle: "تخصیص چند نقش به کاربر",
    effectivePermissions: "مجوزهای مؤثر نهایی",
  },
} as const;

const ENUM_LABELS: Record<string, string> = {
  // Article kinds
  blog: "پست بلاگ",
  story: "داستان سازنده",
  idea: "گزارش ایده",
  podcast: "پادکست",
  guide: "راهنما",
  // Project categories
  dev: "ابزار توسعه",
  productivity: "بهره‌وری",
  design: "طراحی",
  ai: "هوش مصنوعی",
  other: "سایر",
  // Project stages
  idea_stage: "ایده",
  building: "در حال ساخت",
  beta: "نسخه بتا",
  live: "منتشرشده",
  growing: "در حال رشد",
  open_source: "متن‌باز",
  "open-source": "متن‌باز",
  // Post kinds
  discussion: "گفت‌وگو",
  help: "درخواست کمک",
  update: "گزارش ساخت",
  // Setup categories
  skills: "مهارت",
  prompts: "پرامپت",
  research: "پژوهش",
  recipes: "دستورکار",
  // Group kinds
  topic: "موضوعی",
  peer: "همتا",
  // Ad statuses
  new: "جدید",
  contacted: "تماس گرفته شد",
  accepted: "پذیرفته‌شده",
  declined: "ردشده",
  // Subscription statuses
  trial: "آزمایشی",
  active: "فعال",
  cancelled: "لغوشده",
  expired: "منقضی",
  // Availability
  not_looking: "در دسترس نیست",
  open: "آماده همکاری",
  cofounder: "به‌دنبال هم‌بنیان‌گذار",
  feedback: "آماده تست و بازخورد",
};

export function enumLabel(value?: string | null): string {
  if (!value) return "—";
  return ENUM_LABELS[value] ?? value;
}

export function formatJalali(value?: string | Date | null, withTime = false): string {
  if (!value) return "—";
  const d = dayjs(value);
  if (!d.isValid()) return "—";
  try {
    return d.calendar("jalali").locale("fa").format(withTime ? "YYYY/MM/DD · HH:mm" : "YYYY/MM/DD");
  } catch {
    return d.format(withTime ? "YYYY-MM-DD HH:mm" : "YYYY-MM-DD");
  }
}

export function extractErrorMessage(error: unknown, fallback: string = S.common.errorOccurred): string {
  const res = (error as { response?: { data?: { message?: unknown } } })?.response?.data;
  if (typeof res?.message === "string" && res.message.trim()) return res.message;
  if (Array.isArray(res?.message) && typeof res.message[0] === "string") return res.message[0];
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
