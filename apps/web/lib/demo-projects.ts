const demoEnabled = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_SHIPIR_DEMO === "1";

type DemoProject = {
  aspiration: string;
  photos: readonly [string, string];
  monthlyRevenueUSD: readonly [number, number, number, number, number, number];
  testers: number;
};

const projects: Record<string, DemoProject> = {
  hamnevesht: { aspiration: "نسخهٔ آفلاین یادداشت‌ها و جست‌وجوی یکپارچه برای تیم‌های فارسی‌زبان.", photos: ["workspace", "studio"], monthlyRevenueUSD: [200, 300, 300, 500, 700, 900], testers: 164 },
  kaargah: { aspiration: "برنامه‌ریزی هفتگی کارهای مستقل و یادآوری موعد قراردادها در یک صفحه.", photos: ["studio", "workspace"], monthlyRevenueUSD: [0, 100, 200, 400, 600, 800], testers: 93 },
  pixelbaz: { aspiration: "ویرایشگر پیکسل‌آرت مشارکتی با خروجی اسپرایت‌شیت برای تیم‌های کوچک بازی.", photos: ["arcade", "workspace"], monthlyRevenueUSD: [100, 200, 100, 400, 500, 700], testers: 130 },
  atlas: { aspiration: "ساخت نقشه‌های عمومی محله به کمک فهرست‌هایی که اهالی شهر نگه می‌دارن.", photos: ["landscape", "workspace"], monthlyRevenueUSD: [0, 0, 100, 200, 300, 500], testers: 63 },
  daftar: { aspiration: "گزارش ماهانهٔ درآمد و هزینه برای فریلنسرها با خروجی قابل اشتراک.", photos: ["studio", "mobile"], monthlyRevenueUSD: [100, 300, 400, 400, 600, 1100], testers: 72 },
  ritm: { aspiration: "پشتیبانی از عادت‌های گروهی، یادآوری منعطف و گزارش‌گیری هفتگی.", photos: ["mobile", "workspace"], monthlyRevenueUSD: [0, 100, 100, 300, 500, 600], testers: 147 },
  safar: { aspiration: "نقشهٔ آفلاین و فهرست مشترک مکان‌ها برای سفرهای گروهی کوتاه.", photos: ["landscape", "mobile"], monthlyRevenueUSD: [0, 0, 100, 200, 200, 400], testers: 51 },
  madar: { aspiration: "انتشار یک دموی قابل‌بازی با سه مدار و یک حالت رکورد زمانی.", photos: ["space", "arcade"], monthlyRevenueUSD: [0, 100, 200, 300, 400, 800], testers: 210 },
  barf: { aspiration: "طراحی بیست معمای یخی تازه و اضافه کردن سازندهٔ مرحله.", photos: ["winter", "arcade"], monthlyRevenueUSD: [0, 0, 100, 100, 300, 400], testers: 88 },
  tunnel: { aspiration: "آماده‌کردن نسخهٔ آزمایشی با مسیرهای چندشاخه و تنظیم دشواری.", photos: ["arcade", "space"], monthlyRevenueUSD: [0, 0, 0, 100, 100, 200], testers: 33 },
  manzar: { aspiration: "ساخت راهنمای عمومی برای نشانه‌گذاری مسیرهای پیاده‌روی هر شهر.", photos: ["landscape", "mobile"], monthlyRevenueUSD: [0, 0, 0, 100, 200, 200], testers: 26 },
  avaz: { aspiration: "انتشار خروجی متن و زیرنویس فارسی برای سازنده‌های پادکست.", photos: ["studio", "workspace"], monthlyRevenueUSD: [100, 200, 300, 600, 800, 1200], testers: 81 },
};

export function getDemoProject(project: { slug: string; website: string }) {
  return demoEnabled && project.website === `https://example.com/#${project.slug}` && Object.hasOwn(projects, project.slug)
    ? projects[project.slug] : undefined;
}

const avatars: Record<string, string> = {
  "ali-rezaei": "ali",
  "sara-moradi": "sara",
  "nima-kadkhoda": "nima",
  "roya-mehr": "roya",
  "arman-sadeghi": "arman",
  "laleh-azadi": "laleh",
};

export function demoAvatar(handle: string) {
  return demoEnabled && Object.hasOwn(avatars, handle) ? `/demo/${avatars[handle]}.webp` : undefined;
}
