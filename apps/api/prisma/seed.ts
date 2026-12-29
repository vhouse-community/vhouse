import "dotenv/config";
import { Database } from "../src/database";
import type { Prisma } from "../src/generated/prisma/client";
import { hashPassword } from "../src/identity";
import { SYSTEM_ROLES } from "../src/rbac";
import { shiftDay, tehranDay, tehranWeekStart } from "../src/time";

const database = new Database();

async function seed() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The fictional vhouse demo dataset is intended for local development.");
  }

  const ali = await database.user.upsert({
    where: { handle: "ali-rezaei" },
    update: {},
    create: {
      name: "علی رضایی",
      handle: "ali-rezaei",
      email: "maker@vhouse.local",
      bio: "توسعه‌دهندهٔ وبم و ابزارهایی می‌سازم که نوشتن و کار تیمی رو راحت‌تر کنن.",
      passwordHash: await hashPassword("VHouse-demo-2026"),
    },
  });
  const sara = await database.user.upsert({
    where: { handle: "sara-moradi" },
    update: {},
    create: {
      name: "سارا مرادی",
      handle: "sara-moradi",
      email: "sara@vhouse.local",
      bio: "مشغول ساخت ابزارهای کوچیک برای آدم‌هایی که مستقل کار می‌کنن.",
    },
  });
  const nima = await database.user.upsert({
    where: { handle: "nima-kadkhoda" },
    update: {},
    create: {
      name: "نیما کدخدا",
      handle: "nima-kadkhoda",
      email: "nima@vhouse.local",
      bio: "طراح و توسعه‌دهندهٔ بازی. به رنگ‌های محدود و پیکسل‌های درشت علاقه دارم.",
    },
  });

  // A newcomer with no project, vote or comment, for trying the first-visit flows.
  await database.user.upsert({
    where: { handle: "nora-tazeh" },
    update: {},
    create: {
      name: "نورا تازه",
      handle: "nora-tazeh",
      email: "newcomer@vhouse.local",
      passwordHash: await hashPassword("VHouse-demo-2026"),
      emailVerifiedAt: new Date(),
    },
  });

  const participants = await database.$transaction([
    { handle: "roya-mehr", name: "رویا مهر", bio: "طراح محصول و عاشق امتحان کردن ابزارهای سفر." },
    { handle: "arman-sadeghi", name: "آرمان صادقی", bio: "توسعه‌دهندهٔ مستقل و طرف‌دار بازی‌های معمایی." },
    { handle: "laleh-azadi", name: "لاله آزادی", bio: "روی تجربهٔ اپ‌های فارسی و دسترس‌پذیری کار می‌کنم." },
  ].map((profile) => database.user.upsert({
    where: { handle: profile.handle },
    update: {},
    create: { ...profile, email: `${profile.handle}@vhouse.local` },
  })));

  const now = new Date();
  const weekStart = new Date(`${tehranWeekStart(now)}T00:00:00+03:30`).getTime();
  const releaseDate = (daysAgo: number) => new Date(Math.max(weekStart, now.getTime() - daysAgo * 86400000));
  const launches: Prisma.ProjectUncheckedCreateInput[] = [
    {
      slug: "hamnevesht",
      name: "هم‌نوشت",
      tagline: "یادداشت‌های تیمی، با مارک‌داون و به زبان خودت.",
      description: "هم‌نوشت فضایی برای نوشتن و مرور یادداشت‌های تیمیه. متن رو با مارک‌داون بنویس، تغییرات رو دنبال کن و نتیجه رو با یک لینک به بقیه نشون بده. نمایش راست‌به‌چپ و واژه‌های انگلیسی کنار متن فارسی از اول توی طراحی در نظر گرفته شدن.",
      category: "dev",
      kind: "web",
      stage: "beta",
      website: "https://example.com/#hamnevesht",
      tags: ["TypeScript", "Markdown"],
      art: "code",
      demoVotes: 128,
      createdAt: releaseDate(0),
      makerId: ali.id,
    },
    {
      slug: "kaargah",
      name: "کارگاه",
      tagline: "یک میز کار جمع‌وجور برای پروژه‌های مستقل.",
      description: "کارگاه ایده‌ها، کارهای در جریان و یادداشت‌های هر پروژه رو کنار هم می‌ذاره. می‌تونی با یک بورد ساده ببینی امروز باید سراغ چی بری و چه کارهایی منتظر بازخوردن.",
      category: "productivity",
      kind: "web",
      stage: "live",
      website: "https://example.com/#kaargah",
      tags: ["React", "SQLite"],
      art: "workspace",
      demoVotes: 94,
      createdAt: releaseDate(1),
      makerId: sara.id,
    },
    {
      slug: "pixelbaz",
      name: "پیکسل‌باز",
      tagline: "یه صفحه خالی و چند رنگ برای کشیدن پیکسل‌آرت.",
      description: "با پالت‌های کوچک شروع کن و کاراکتر، آیکن یا کاشی بازی خودت رو بکش. می‌تونی خروجی تصویری بگیری و طرح رو دوباره برای ادامهٔ کار باز کنی. این نسخه هنوز در حال ساخته و بازخورد دربارهٔ ابزارها برای ما ارزشمنده.",
      category: "design",
      kind: "web",
      stage: "open_source",
      website: "https://example.com/#pixelbaz",
      repositoryUrl: "https://github.com/piskelapp/piskel",
      tags: ["Canvas", "Svelte"],
      art: "pixel",
      demoVotes: 76,
      createdAt: releaseDate(2),
      makerId: nima.id,
    },
    {
      slug: "atlas",
      name: "اطلس",
      tagline: "کافه‌های دنج و فضاهای کار اشتراکی رو روی نقشه پیدا کن.",
      description: "فیلترهای محله، ساعت کار و امکانات، پیدا کردن یک جای مناسب برای چند ساعت کار رو ساده می‌کنن. جاهای خوب رو ذخیره کن و فهرستت رو با دوست‌ها به اشتراک بذار.",
      category: "other",
      kind: "web",
      stage: "live",
      website: "https://example.com/#atlas",
      tags: ["Next.js", "MapLibre", "PostgreSQL"],
      art: "workspace",
      demoVotes: 62,
      createdAt: releaseDate(3),
      makerId: sara.id,
    },
    {
      slug: "daftar",
      name: "دفتر",
      tagline: "هزینه‌ها، صورت‌حساب‌ها و درآمد پروژه‌های آزاد در یک داشبورد.",
      description: "داشبورد ماهانه خرج‌ها رو دسته‌بندی می‌کنه و وضعیت فاکتورها رو نشون می‌ده. خروجی CSV هم برای مرور جداگانه قابل دریافته.",
      category: "productivity",
      kind: "web",
      stage: "beta",
      website: "https://example.com/#daftar",
      tags: ["React", "TypeScript", "Supabase"],
      art: "workspace",
      demoVotes: 44,
      createdAt: releaseDate(4),
      makerId: ali.id,
    },
    {
      slug: "ritm",
      name: "ریتم",
      tagline: "عادت‌های کوچیکت رو ثبت کن و پیشرفت هفته رو ببین.",
      description: "هر روز با یک لمس عادت‌هات رو علامت بزن. نمای هفتگی نشون می‌ده در کدوم روزها راحت‌تر به برنامه پایبند موندی. داده‌ها روی گوشی می‌مونن.",
      category: "productivity",
      kind: "mobile",
      stage: "live",
      website: "https://example.com/#ritm",
      tags: ["Flutter", "Dart", "SQLite"],
      art: "workspace",
      demoVotes: 86,
      createdAt: releaseDate(3),
      makerId: sara.id,
    },
    {
      slug: "safar",
      name: "سفرک",
      tagline: "برنامهٔ سفر کوتاهت رو روی گوشی جمع کن.",
      description: "جاهایی که می‌خوای ببینی، مسیرها و یادداشت‌هات رو توی برنامهٔ هر روز بچین. فهرست برای مرور آفلاین روی گوشی ذخیره می‌شه.",
      category: "design",
      kind: "mobile",
      stage: "beta",
      website: "https://example.com/#safar",
      tags: ["React Native", "Expo", "TypeScript"],
      art: "workspace",
      demoVotes: 28,
      createdAt: releaseDate(4),
      makerId: nima.id,
    },
    {
      slug: "madar",
      name: "مدارگرد",
      tagline: "یه بازی آرکید فضایی با مرحله‌های کوتاه و حرکت مداری.",
      description: "بازی آرکید تک‌نفره برای مرورگر. با جهت‌های چپ و راست مدار سفینه رو تغییر بده، از خرده‌سنگ‌ها رد شو و برای ثبت رکورد قطعه‌های انرژی جمع کن. هر دور حدود سه دقیقه طول می‌کشه.",
      category: "other",
      kind: "game",
      stage: "beta",
      website: "https://example.com/#madar",
      tags: ["Godot", "GDScript", "Aseprite"],
      art: "pixel",
      demoVotes: 106,
      createdAt: releaseDate(2),
      makerId: nima.id,
    },
    {
      slug: "barf",
      name: "خط برف",
      tagline: "یک معمای کوتاه برای پیدا کردن مسیر در کوهستان.",
      description: "بازی معمایی تک‌نفره با مرحله‌های شبکه‌ای. با کلیدهای جهت حرکت کن و مسیر رسیدن به پناهگاه رو پیدا کن. روی کاشی‌های یخی تا اولین مانع سُر می‌خوری. نسخهٔ نمایشی ۱۲ مرحله داره.",
      category: "other",
      kind: "game",
      stage: "live",
      website: "https://example.com/#barf",
      tags: ["Phaser", "TypeScript", "Tiled"],
      art: "pixel",
      demoVotes: 54,
      createdAt: releaseDate(4),
      makerId: nima.id,
    },
    {
      slug: "tunnel",
      name: "تونل‌گرد",
      tagline: "از تونل‌های زیرزمینی عبور کن و چراغ‌ها رو روشن نگه دار.",
      description: "بازی سکوبازی دوبعدی تک‌نفره برای مرورگر. با A و D حرکت کن و با Space بپر. باتری‌های مسیر چراغت رو روشن نگه می‌دارن و راه‌های فرعی امتیاز اضافه دارن.",
      category: "other",
      kind: "game",
      stage: "building",
      website: "https://example.com/#tunnel",
      tags: ["Unity", "C#", "Aseprite"],
      art: "pixel",
      demoVotes: 19,
      createdAt: releaseDate(5),
      makerId: nima.id,
    },
    {
      slug: "manzar", name: "منظر", kind: "web", category: "other", stage: "idea",
      tagline: "مسیرهای پیاده‌روی محله‌ات رو روی نقشه جمع کن.",
      description: "منظر یک دفترچه برای ثبت مسیرهای پیاده‌روی، نشانه‌های محله و عکس‌های هر توقفه. اولین نسخه برای ثبت مسیرهای کوتاه طراحی شده.",
      website: "https://example.com/#manzar", tags: ["Svelte", "MapLibre", "SQLite"], art: "workspace",
      demoVotes: 6, createdAt: releaseDate(4), makerId: nima.id,
    },
    {
      slug: "avaz", name: "آواز", kind: "web", category: "ai", stage: "beta",
      tagline: "صداهای فارسی رو به متن قابل ویرایش تبدیل کن.",
      description: "آواز برای سازنده‌های پادکست یه پیش‌نویس از متن گفت‌وگو آماده می‌کنه. متن کنار نوار زمان ویرایش می‌شه و خروجی ساده برای زیرنویس داره.",
      website: "https://example.com/#avaz", tags: ["Python", "FastAPI", "React"], art: "code",
      demoVotes: 37, createdAt: releaseDate(4), makerId: sara.id,
    },
  ];

  const projects = await database.$transaction(
    launches.map((project) => database.project.upsert({
      where: { slug: project.slug },
      update: { createdAt: project.createdAt, kind: project.kind, ...(project.slug === "pixelbaz" ? { stage: project.stage, repositoryUrl: project.repositoryUrl } : {}) },
      create: project,
    })),
  );

  const [hamnevesht, kaargah, pixelbaz] = projects;

  const projectFeedback = [
    "کاش پیش‌نمایش زنده کلمه‌های فارسی و انگلیسی رو با یه میانبر عوض می‌کرد.",
    "برای کارهای تکراری، ساختن یه الگوی هفتگی خیلی به دردم می‌خوره.",
    "روی موبایل خروجی خوب بود. می‌شه اندازهٔ بوم رو قبل از شروع انتخاب کرد؟",
    "ثبت یه مسیر کوتاه راحت بود. برای مسیرهای بلند، ذخیرهٔ آفلاین خیلی کمک می‌کنه.",
    "اگه بشه گزارش هر ماه رو به صورت فایل گرفت، می‌تونم با حسابدارم به اشتراک بذارم.",
    "نمایش روزهای از دست‌رفته کمک کرد الگو رو بهتر ببینم. یادآوری قابل تنظیم هم خوبه.",
    "برنامهٔ سفر رو باز کردم و دوست داشتم مکان‌ها رو بدون اینترنت هم ببینم.",
    "حرکت سفینه خوبه. یه راهنمای کوتاه برای ورود به مدار دوم کمک می‌کنه.",
    "مسیرها رو دوست داشتم. کاش می‌شد حرکت آخر رو برگردوند.",
    "داشتم نسخهٔ اولیه رو امتحان می‌کردم. نشونهٔ باتری رو در صفحهٔ تاریک سخت می‌بینم.",
    "امتحان ثبت مسیر کوتاه خوب بود. می‌شه محل شروع رو با یه لینک فرستاد؟",
    "پیش‌نویس متن برای صدای واضح درست بود. دوست دارم بعدش برچسب گوینده رو عوض کنم.",
  ];
  const demoThreads = projects.map((project, index) => ({
    id: `demo-feedback-${project.slug}`,
    kind: "discussion" as const,
    title: `بازخورد آزمایشی برای ${project.name}`,
    body: projectFeedback[index],
    makerId: participants[index % participants.length].id,
    projectId: project.id,
    createdAt: releaseDate(1),
  }));

  const posts: Array<Prisma.PostUncheckedCreateInput & { id: string }> = [
    ...demoThreads,
    {
      id: "demo-discussion-early-users",
      kind: "discussion",
      title: "اولین ۱۰ کاربرتون رو از کجا پیدا کردین؟",
      body: "دارم روی نسخهٔ اولیهٔ کارگاه کار می‌کنم. معرفی مستقیم به دوست‌ها خوب جواب داده، ولی دوست دارم آدم‌هایی رو پیدا کنم که واقعاً هر هفته با این مسئله درگیرن. برای شما کدوم راه جواب داد؟",
      makerId: sara.id,
      projectId: kaargah.id,
      createdAt: releaseDate(1),
    },
    {
      id: "demo-discussion-documentation",
      kind: "discussion",
      title: "برای محصول فارسی، مستندات رو از کجا شروع کنیم؟",
      body: "فعلاً چند مثال کوتاه توی صفحهٔ اول گذاشتم. می‌خوام بدونم موقع امتحان کردن یه ابزار تازه، راهنمای گام‌به‌گام براتون راحت‌تره یا چند مثال واقعی؟",
      makerId: ali.id,
      projectId: hamnevesht.id,
      createdAt: releaseDate(2),
    },
    {
      id: "demo-help-pixelbaz",
      kind: "help",
      title: "برای تست خروجی پیکسل‌باز چند نفر می‌خوام",
      body: "اگه اهل پیکسل‌آرتی، یه طرح ۱۶ در ۱۶ بکش و خروجی PNG بگیر. برام مهمه روی موبایل هم بشه این کار رو راحت انجام داد. اگه جایی گیر کردی، همون مرحله رو بهم بگو. در این نمونهٔ آزمایشی، لینک GitHub به مخزن مرجع Piskel می‌رسه.",
      makerId: nima.id,
      projectId: pixelbaz.id,
      createdAt: releaseDate(0),
    },
    {
      id: "demo-update-hamnevesht",
      kind: "update",
      title: "پیش‌نمایش راست‌به‌چپ آماده شد",
      body: "حالا می‌تونی چند خط فارسی کنار کد و جدول بنویسی و پیش‌نمایش رو همون لحظه ببینی. هدف بعدی اینه که برای یادداشت‌هایی که بلندترن، جست‌وجوی متن اضافه کنم.",
      makerId: ali.id,
      projectId: hamnevesht.id,
      createdAt: releaseDate(0),
    },
  ];
  await database.$transaction(posts.map((post) => database.post.upsert({
    where: { id: post.id },
    update: { createdAt: post.createdAt, makerId: post.makerId, ...(post.id === "demo-help-pixelbaz" ? { body: post.body } : {}) },
    create: post,
  })));

  const demoReplies = demoThreads.flatMap((thread, index) => [
    { id: `${thread.id}-maker`, postId: thread.id, makerId: projects[index].makerId,
      body: "ممنون که نسخهٔ آزمایشی رو امتحان کردی. این مورد رو برای نوبت بعدی تست یادداشت کردم." },
    { id: `${thread.id}-tester`, postId: thread.id, makerId: thread.makerId,
      body: "عالیه، نسخهٔ بعدی رو هم روی گوشی امتحان می‌کنم و نتیجه رو همینجا می‌ذارم." },
  ]);
  await database.$transaction(demoReplies.map((reply) => database.reply.upsert({
    where: { id: reply.id },
    update: { makerId: reply.makerId },
    create: { ...reply, createdAt: releaseDate(0) },
  })));

  // Split each demo total over the last 30 Tehran calendar days.
  const today = tehranDay(now);
  const sampleEvents = projects.flatMap((project, projectIndex) => {
    const projectViews = project.id === hamnevesht.id ? 2480 : 140 + (launches[projectIndex].demoVotes ?? 0) * 6;
    const totals = [["view", projectViews], ["click", project.id === hamnevesht.id ? 384 : Math.round(projectViews * .11)]] as const;
    return totals.flatMap(([kind, total]) => {
      const weights = Array.from({ length: 30 }, (_, index) => 14 + index + (index * 13 + projectIndex * 7) % 19);
      const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
      let weightSoFar = 0;
      let eventsSoFar = 0;
      return weights.flatMap((weight, index) => {
        weightSoFar += weight;
        const cumulative = Math.floor(total * weightSoFar / weightTotal);
        const count = cumulative - eventsSoFar;
        eventsSoFar = cumulative;
        return Array.from({ length: count }, (_, viewer) => ({
          projectId: project.id,
          kind,
          day: shiftDay(today, index - 29),
          viewerHash: `demo-${viewer}`,
        }));
      });
    });
  });

  await database.$transaction([
    database.event.deleteMany({ where: { projectId: { in: projects.map(({ id }) => id) }, viewerHash: { startsWith: "demo-" } } }),
    database.event.createMany({ data: sampleEvents }),
  ]);

  const roleRecords = new Map<string, string>();
  for (const seedRole of SYSTEM_ROLES) {
    const role = await database.role.upsert({
      where: { key: seedRole.key },
      update: {
        name: seedRole.name,
        description: seedRole.description,
        color: seedRole.color,
        isSystem: true,
        permissions: seedRole.permissions as Prisma.InputJsonValue,
      },
      create: {
        key: seedRole.key,
        name: seedRole.name,
        description: seedRole.description,
        color: seedRole.color,
        isSystem: true,
        permissions: seedRole.permissions as Prisma.InputJsonValue,
      },
    });
    roleRecords.set(role.key, role.id);
  }

  const roleAssignments: Array<[string, string[]]> = [
    [ali.id, ["super_admin", "editor"]],
    [sara.id, ["editor", "moderator"]],
    [nima.id, ["member"]],
  ];
  for (const [userId, keys] of roleAssignments) {
    for (const key of keys) {
      const roleId = roleRecords.get(key);
      if (!roleId) continue;
      await database.userRole.upsert({
        where: { userId_roleId: { userId, roleId } },
        update: {},
        create: { userId, roleId, assignedById: ali.id },
      });
    }
  }

  await database.article.upsert({
    where: { slug: "vhouse-launch-notes" },
    update: {},
    create: {
      slug: "vhouse-launch-notes",
      title: "چطور اولین محصول خودمان را در وی‌هاوس منتشر کنیم؟",
      summary: "مروری بر نکات آماده کردن صفحه محصول، تصویرهای پیش‌نمایش و دریافت بازخورد سازنده در هفته اول انتشار.",
      body: "انتشار محصول مستقل فقط ساختن کد نیست؛ معرفی روشن مسئله، نمایش نمونه واقعی و گوش دادن به اولین تسترها بیشترین اثر را دارد.",
      kind: "blog",
      published: true,
      publishedAt: releaseDate(0),
      featured: true,
      premium: false,
      projectSlug: "hamnevesht",
      authorId: ali.id,
    },
  });
  await database.article.updateMany({
    where: { slug: "vhouse-launch-notes", published: true, publishedAt: null },
    data: { publishedAt: releaseDate(0) },
  });

  await database.article.upsert({
    where: { slug: "maker-playbook-draft" },
    update: {},
    create: {
      slug: "maker-playbook-draft",
      title: "راهنمای نگارش گزارش ساخت هفتگی",
      summary: "چارچوب کوتاه برای نوشتن گزارش‌های پیشرفت شفاف که هم تیم‌های کوچک و هم کاربران را در جریان می‌گذارد.",
      body: "این راهنما هنوز در حال تکمیل است و پیش‌نویس آن در پنل ادمین و از طریق MCP قابل ویرایش و انتشار خواهد بود.",
      kind: "guide",
      published: false,
      featured: false,
      premium: false,
      projectSlug: "kaargah",
      authorId: sara.id,
    },
  });
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => database.$disconnect());
