import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Database, isConflict, makerSelect } from "./database";
import { readToken, sessionCookie, tokenHash } from "./identity";
import type { Prisma } from "./generated/prisma/client";
import { read } from "./validation";

export type PermissionDomain = "system" | "content" | "community" | "growth" | "platform";

export interface PermissionDefinition {
  key: string;
  resource: string;
  action: "access" | "read" | "create" | "update" | "delete" | "manage" | "admin" | "moderate";
  domain: PermissionDomain;
  label: string;
  description: string;
}

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    key: "admin.access",
    resource: "admin",
    action: "access",
    domain: "system",
    label: "ورود به پنل ادمین",
    description: "اجازه ورود و مشاهده محیط مدیریت وی‌هاوس",
  },
  {
    key: "dashboard.read",
    resource: "dashboard",
    action: "read",
    domain: "system",
    label: "داشبورد و آمار کلی",
    description: "مشاهده آمارهای کلان، فعالیت‌های اخیر و وضعیت سیستم",
  },
  {
    key: "rbac.manage",
    resource: "rbac",
    action: "manage",
    domain: "system",
    label: "مدیریت نقش‌ها و دسترسی‌ها",
    description: "تعریف، ویرایش و حذف نقش‌ها و تخصیص چند نقش به کاربران",
  },
  {
    key: "mcp.admin",
    resource: "mcp",
    action: "admin",
    domain: "platform",
    label: "دسترسی MCP ادمین",
    description: "فعال‌سازی ابزارهای ادمین در سرور MCP متناسب با مجوزهای نقش کاربر",
  },

  {
    key: "users.read",
    resource: "users",
    action: "read",
    domain: "community",
    label: "مشاهده کاربران",
    description: "مشاهده فهرست و جزئیات سازندگان و نقش‌های آن‌ها",
  },
  {
    key: "users.update",
    resource: "users",
    action: "update",
    domain: "community",
    label: "ویرایش کاربران",
    description: "ویرایش مشخصات پروفایل، وضعیت همکاری و مهارت‌های کاربران",
  },
  {
    key: "users.delete",
    resource: "users",
    action: "delete",
    domain: "community",
    label: "حذف کاربران",
    description: "حذف حساب‌های کاربری از پلتفرم",
  },
  {
    key: "users.manage",
    resource: "users",
    action: "manage",
    domain: "community",
    label: "مدیریت کامل کاربران",
    description: "تمامی دسترسی‌های مشاهده، ویرایش و حذف کاربران",
  },

  {
    key: "projects.read",
    resource: "projects",
    action: "read",
    domain: "content",
    label: "مشاهده پروژه‌ها",
    description: "مشاهده همه پروژه‌ها و آمار آن‌ها در پنل ادمین",
  },
  {
    key: "projects.create",
    resource: "projects",
    action: "create",
    domain: "content",
    label: "ایجاد پروژه",
    description: "ثبت پروژه جدید از مسیر ادمین",
  },
  {
    key: "projects.update",
    resource: "projects",
    action: "update",
    domain: "content",
    label: "ویرایش پروژه‌ها",
    description: "ویرایش اطلاعات، دسته‌بندی، مرحله و لینک‌های پروژه‌ها",
  },
  {
    key: "projects.delete",
    resource: "projects",
    action: "delete",
    domain: "content",
    label: "حذف پروژه‌ها",
    description: "حذف پروژه‌ها از وی‌هاوس",
  },
  {
    key: "projects.manage",
    resource: "projects",
    action: "manage",
    domain: "content",
    label: "مدیریت کامل پروژه‌ها",
    description: "تمامی دسترسی‌های مشاهده، ایجاد، ویرایش و حذف پروژه‌ها",
  },

  {
    key: "articles.read",
    resource: "articles",
    action: "read",
    domain: "content",
    label: "مشاهده بلاگ و مقالات",
    description: "مشاهده مقالات منتشرشده و پیش‌نویس‌های بلاگ، داستان و پادکست",
  },
  {
    key: "articles.create",
    resource: "articles",
    action: "create",
    domain: "content",
    label: "ایجاد مقاله و بلاگ",
    description: "نگارش و ذخیره پست بلاگ، داستان، گزارش ایده، راهنما و پادکست",
  },
  {
    key: "articles.update",
    resource: "articles",
    action: "update",
    domain: "content",
    label: "ویرایش بلاگ و مقالات",
    description: "ویرایش متن، وضعیت انتشار، ویژه و اشتراک پلاس مقالات",
  },
  {
    key: "articles.delete",
    resource: "articles",
    action: "delete",
    domain: "content",
    label: "حذف مقالات",
    description: "حذف مقالات بلاگ و مجله",
  },
  {
    key: "articles.manage",
    resource: "articles",
    action: "manage",
    domain: "content",
    label: "مدیریت بلاگ و مقالات",
    description: "مشاهده، ایجاد، ویرایش و حذف مقالات بدون مجوز بررسی بلاگ‌ها",
  },
  {
    key: "articles.moderate",
    resource: "articles",
    action: "moderate",
    domain: "content",
    label: "بررسی و تأیید بلاگ‌ها",
    description: "تأیید یا رد بلاگ‌هایی که اعضا برای انتشار ارسال کرده‌اند",
  },

  {
    key: "posts.read",
    resource: "posts",
    action: "read",
    domain: "community",
    label: "مشاهده پست‌های جامعه",
    description: "مشاهده گفت‌وگوها، درخواست‌های کمک و به‌روزرسانی‌ها (حتی پنهان‌شده)",
  },
  {
    key: "posts.create",
    resource: "posts",
    action: "create",
    domain: "community",
    label: "ایجاد پست جامعه",
    description: "انتشار پست جدید در جامعه از طریق ادمین",
  },
  {
    key: "posts.update",
    resource: "posts",
    action: "update",
    domain: "community",
    label: "ویرایش و پین/پنهان پست‌ها",
    description: "ویژه کردن، پنهان کردن یا ویرایش پست‌های جامعه",
  },
  {
    key: "posts.delete",
    resource: "posts",
    action: "delete",
    domain: "community",
    label: "حذف پست‌های جامعه",
    description: "حذف کامل پست‌های جامعه",
  },
  {
    key: "posts.manage",
    resource: "posts",
    action: "manage",
    domain: "community",
    label: "مدیریت کامل پست‌های جامعه",
    description: "تمامی دسترسی‌های ایجاد، ویرایش، مودریشن و حذف پست‌ها",
  },

  {
    key: "replies.read",
    resource: "replies",
    action: "read",
    domain: "community",
    label: "مشاهده پاسخ‌ها",
    description: "مشاهده تمام دیدگاه‌ها و پاسخ‌های ثبت‌شده در بحث‌ها",
  },
  {
    key: "replies.delete",
    resource: "replies",
    action: "delete",
    domain: "community",
    label: "حذف پاسخ‌ها",
    description: "حذف دیدگاه‌ها و پاسخ‌های نامناسب",
  },
  {
    key: "replies.manage",
    resource: "replies",
    action: "manage",
    domain: "community",
    label: "مدیریت کامل پاسخ‌ها",
    description: "مشاهده و حذف کامل پاسخ‌ها",
  },

  {
    key: "setups.read",
    resource: "setups",
    action: "read",
    domain: "content",
    label: "مشاهده ستاپ‌های هوش مصنوعی",
    description: "مشاهده دستورالعمل‌ها، مهارت‌ها و پرامپت‌های ثبت‌شده",
  },
  {
    key: "setups.create",
    resource: "setups",
    action: "create",
    domain: "content",
    label: "ایجاد ستاپ",
    description: "افزودن ستاپ و دستور کار جدید",
  },
  {
    key: "setups.update",
    resource: "setups",
    action: "update",
    domain: "content",
    label: "ویرایش ستاپ‌ها",
    description: "ویرایش ستاپ‌ها و ابزارهای هوش مصنوعی",
  },
  {
    key: "setups.delete",
    resource: "setups",
    action: "delete",
    domain: "content",
    label: "حذف ستاپ‌ها",
    description: "حذف ستاپ‌های ثبت‌شده",
  },
  {
    key: "setups.manage",
    resource: "setups",
    action: "manage",
    domain: "content",
    label: "مدیریت کامل ستاپ‌ها",
    description: "تمامی دسترسی‌های مشاهده، ایجاد، ویرایش و حذف ستاپ‌ها",
  },

  {
    key: "tools.read",
    resource: "tools",
    action: "read",
    domain: "content",
    label: "مشاهده ابزارهای هوش مصنوعی",
    description: "مشاهده ابزارهای ثبت‌شده، صف بررسی و وضعیت تأیید آن‌ها",
  },
  {
    key: "tools.create",
    resource: "tools",
    action: "create",
    domain: "content",
    label: "ایجاد ابزار",
    description: "افزودن ابزار جدید به فهرست ابزارهای جامعه",
  },
  {
    key: "tools.moderate",
    resource: "tools",
    action: "moderate",
    domain: "content",
    label: "بررسی و تأیید ابزارها",
    description: "تأیید یا رد ابزارهایی که اعضا برای فهرست ثبت کرده‌اند",
  },

  {
    key: "groups.read",
    resource: "groups",
    action: "read",
    domain: "community",
    label: "مشاهده گروه‌های جامعه",
    description: "مشاهده فهرست و اعضای گروه‌های تخصصی و همتا",
  },
  {
    key: "groups.create",
    resource: "groups",
    action: "create",
    domain: "community",
    label: "ایجاد گروه",
    description: "ایجاد گروه جدید در جامعه",
  },
  {
    key: "groups.update",
    resource: "groups",
    action: "update",
    domain: "community",
    label: "ویرایش گروه‌ها",
    description: "ویرایش ظرفیت، توضیحات و نوع گروه‌ها",
  },
  {
    key: "groups.delete",
    resource: "groups",
    action: "delete",
    domain: "community",
    label: "حذف گروه‌ها",
    description: "حذف گروه‌های جامعه",
  },
  {
    key: "groups.manage",
    resource: "groups",
    action: "manage",
    domain: "community",
    label: "مدیریت کامل گروه‌ها",
    description: "تمامی دسترسی‌های مشاهده، ایجاد، ویرایش و حذف گروه‌ها",
  },

  {
    key: "reports.read",
    resource: "reports",
    action: "read",
    domain: "community",
    label: "مشاهده گزارش‌های تخلف",
    description: "مشاهده گزارش‌های ارسال‌شده درباره پست‌ها",
  },
  {
    key: "reports.update",
    resource: "reports",
    action: "update",
    domain: "community",
    label: "رسیدگی به گزارش‌ها",
    description: "بستن گزارش‌ها و پنهان کردن پست‌های متخلف",
  },
  {
    key: "reports.delete",
    resource: "reports",
    action: "delete",
    domain: "community",
    label: "حذف گزارش‌ها",
    description: "حذف رکوردهای گزارش تخلف",
  },
  {
    key: "reports.manage",
    resource: "reports",
    action: "manage",
    domain: "community",
    label: "مدیریت کامل گزارش‌ها",
    description: "تمامی دسترسی‌های مشاهده، بررسی و حذف گزارش‌ها",
  },

  {
    key: "newsletter.read",
    resource: "newsletter",
    action: "read",
    domain: "growth",
    label: "مشاهده خبرنامه",
    description: "مشاهده مشترکین، پیش‌نویس‌ها، زمان‌بندی و خروجی خبرنامه",
  },
  {
    key: "newsletter.create",
    resource: "newsletter",
    action: "create",
    domain: "growth",
    label: "ایجاد شماره خبرنامه",
    description: "ساخت شماره جدید یا تولید خودکار خلاصه هفتگی",
  },
  {
    key: "newsletter.update",
    resource: "newsletter",
    action: "update",
    domain: "growth",
    label: "ویرایش و زمان‌بندی خبرنامه",
    description: "ویرایش پیش‌نویس‌های خبرنامه، تنظیم زمان‌بندی و وضعیت مشترکین",
  },
  {
    key: "newsletter.delete",
    resource: "newsletter",
    action: "delete",
    domain: "growth",
    label: "حذف شماره‌ها و مشترکین",
    description: "حذف پیش‌نویس‌ها یا مشترکین خبرنامه",
  },
  {
    key: "newsletter.manage",
    resource: "newsletter",
    action: "manage",
    domain: "growth",
    label: "مدیریت و ارسال کامل خبرنامه",
    description: "تمامی دسترسی‌های خبرنامه شامل ارسال شماره‌ها",
  },

  {
    key: "advertising.read",
    resource: "advertising",
    action: "read",
    domain: "growth",
    label: "مشاهده درخواست‌های تبلیغات",
    description: "مشاهده درخواست‌های اسپانسرشیپ و تبلیغات",
  },
  {
    key: "advertising.update",
    resource: "advertising",
    action: "update",
    domain: "growth",
    label: "تغییر وضعیت تبلیغات",
    description: "تغییر وضعیت درخواست‌های تبلیغاتی (تماس، پذیرش، رد)",
  },
  {
    key: "advertising.delete",
    resource: "advertising",
    action: "delete",
    domain: "growth",
    label: "حذف درخواست‌های تبلیغات",
    description: "حذف رکوردهای درخواست تبلیغات",
  },
  {
    key: "advertising.manage",
    resource: "advertising",
    action: "manage",
    domain: "growth",
    label: "مدیریت کامل تبلیغات",
    description: "تمامی دسترسی‌های درخواست‌های تبلیغاتی",
  },

  {
    key: "subscriptions.read",
    resource: "subscriptions",
    action: "read",
    domain: "growth",
    label: "مشاهده اشتراک‌های پلاس",
    description: "مشاهده وضعیت اشتراک و تاریخ انقضای کاربران",
  },
  {
    key: "subscriptions.update",
    resource: "subscriptions",
    action: "update",
    domain: "growth",
    label: "مدیریت اشتراک کاربران",
    description: "اعطا، تمدید یا لغو اشتراک پلاس کاربران",
  },
  {
    key: "subscriptions.delete",
    resource: "subscriptions",
    action: "delete",
    domain: "growth",
    label: "حذف اشتراک",
    description: "حذف رکورد اشتراک کاربر",
  },
  {
    key: "subscriptions.manage",
    resource: "subscriptions",
    action: "manage",
    domain: "growth",
    label: "مدیریت کامل اشتراک‌ها",
    description: "تمامی دسترسی‌های مشاهده، ویرایش و حذف اشتراک‌ها",
  },

  {
    key: "agents.read",
    resource: "agents",
    action: "read",
    domain: "platform",
    label: "مشاهده ایجنت‌ها و کلیدهای MCP",
    description: "مشاهده کلیدهای API ایجنت‌ها و پیش‌نویس‌های MCP کاربران",
  },
  {
    key: "agents.manage",
    resource: "agents",
    action: "manage",
    domain: "platform",
    label: "مدیریت ایجنت‌ها و کلیدهای MCP",
    description: "لغو کلیدهای API ایجنت‌ها و مدیریت دسترسی‌های عامل",
  },
  {
    key: "integrations.manage",
    resource: "integrations",
    action: "manage",
    domain: "platform",
    label: "مدیریت اتصال‌های بیرونی",
    description: "ثبت مقصدها، نگهداری امن کلیدها و کنترل ارسال خودکار محتوا به سرویس‌های بیرونی",
  },
];

export const ALL_PERMISSION_KEYS = PERMISSION_CATALOG.map((item) => item.key);
export const ALL_PERMISSION_SET = new Set(ALL_PERMISSION_KEYS);

const READ_ONLY_PERMISSIONS = [
  "admin.access",
  "dashboard.read",
  ...PERMISSION_CATALOG.filter((item) => item.action === "read").map((item) => item.key),
];

export interface SystemRoleSeed {
  key: string;
  name: string;
  description: string;
  color: string;
  permissions: string[];
}

export const SYSTEM_ROLES: readonly SystemRoleSeed[] = [
  {
    key: "super_admin",
    name: "سوپر ادمین",
    description: "دسترسی کامل و نامحدود به تمام بخش‌های پنل ادمین، مدیریت نقش‌ها و ابزارهای MCP ادمین",
    color: "volcano",
    permissions: [...ALL_PERMISSION_KEYS],
  },
  {
    key: "admin",
    name: "ادمین",
    description: "مدیریت کامل محتوا، جامعه، کاربران، بلاگ، خبرنامه و دسترسی کامل به MCP ادمین",
    color: "orange",
    permissions: [...ALL_PERMISSION_KEYS],
  },
  {
    key: "editor",
    name: "سردبیر محتوا",
    description: "مدیریت بلاگ، داستان‌ها، راهنماها، پادکست، خبرنامه و دسترسی MCP بخش محتوا",
    color: "purple",
    permissions: [
      "admin.access",
      "dashboard.read",
      "mcp.admin",
      "articles.manage",
      "newsletter.manage",
      "posts.read",
      "posts.update",
      "projects.read",
      "setups.read",
      "tools.read",
    ],
  },
  {
    key: "moderator",
    name: "ناظر جامعه",
    description: "بررسی گزارش‌ها، مدیریت پست‌ها، دیدگاه‌ها، گروه‌ها و مشاهده کاربران",
    color: "blue",
    permissions: [
      "admin.access",
      "dashboard.read",
      "posts.manage",
      "replies.manage",
      "reports.manage",
      "groups.manage",
      "users.read",
    ],
  },
  {
    key: "viewer",
    name: "ادمین فقط‌خواندنی",
    description: "مشاهده تمام بخش‌های پنل بدون امکان ایجاد یا تغییر",
    color: "cyan",
    permissions: READ_ONLY_PERMISSIONS,
  },
  {
    key: "member",
    name: "عضو",
    description: "کاربر استاندارد جامعه بدون دسترسی پنل مدیریت",
    color: "default",
    permissions: [],
  },
];

export interface RoleSummary {
  id: string;
  key: string;
  name: string;
  description: string;
  color: string;
  isSystem: boolean;
  permissions: string[];
}

export interface UserAccess {
  userId: string;
  roles: RoleSummary[];
  roleKeys: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canUseAdminMcp: boolean;
}

const roleKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{1,47}$/, {
    error: "کلید نقش باید ۲ تا ۴۸ نویسه لاتین کوچک، عدد، خط تیره یا زیرخط باشد.",
  });

const roleColorSchema = z
  .enum(["default", "volcano", "orange", "gold", "green", "cyan", "blue", "purple", "magenta"])
  .default("blue");

const permissionListSchema = z
  .array(z.string().trim().min(1).max(80))
  .max(ALL_PERMISSION_KEYS.length * 2)
  .transform((items) => [...new Set(items)])
  .refine(
    (items) => items.every((key) => ALL_PERMISSION_SET.has(key)),
    { error: "یک یا چند مجوز انتخاب‌شده معتبر نیست." },
  );

export const createRoleInput = z.object({
  key: roleKeySchema,
  name: z.string().trim().min(2, "نام نقش باید دست‌کم ۲ نویسه باشد.").max(64),
  description: z.string().trim().max(300).default(""),
  color: roleColorSchema,
  permissions: permissionListSchema.default(["admin.access", "dashboard.read"]),
});

export const updateRoleInput = z
  .object({
    key: roleKeySchema.optional(),
    name: z.string().trim().min(2, "نام نقش باید دست‌کم ۲ نویسه باشد.").max(64).optional(),
    description: z.string().trim().max(300).optional(),
    color: roleColorSchema.optional(),
    permissions: permissionListSchema.optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش نقش ارسال کنید.",
  });

export const assignUserRolesInput = z
  .object({
    roleIds: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
    roleKeys: z.array(roleKeySchema).max(32).optional(),
  })
  .refine((value) => value.roleIds !== undefined || value.roleKeys !== undefined, {
    error: "فهرست نقش‌ها را ارسال کنید.",
  });

export function normalizePermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((item): item is string => typeof item === "string" && ALL_PERMISSION_SET.has(item)))];
}

function toRoleSummary(role: {
  id: string;
  key: string;
  name: string;
  description: string;
  color: string;
  isSystem: boolean;
  permissions: unknown;
}): RoleSummary {
  return {
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    color: role.color,
    isSystem: role.isSystem,
    permissions: normalizePermissions(role.permissions),
  };
}

@Injectable()
export class RbacService implements OnModuleInit {
  private bootPromise?: Promise<void>;

  constructor(
    @Inject(Database) private readonly db: Database,
  ) {}

  private async requireSessionUser(request: Request) {
    const token = readToken(request.cookies?.[sessionCookie]);
    if (!token) throw new UnauthorizedException("برای ادامه وارد حساب شوید.");
    const session = await this.db.session.findUnique({
      where: { tokenHash: tokenHash(token) },
      select: {
        expiresAt: true,
        user: { select: { id: true, ...makerSelect } },
      },
    });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException("برای ادامه وارد حساب شوید.");
    }
    return session.user;
  }

  async onModuleInit() {
    await this.ensureSystemRoles();
  }

  async ensureSystemRoles() {
    if (!this.bootPromise) {
      this.bootPromise = (async () => {
        for (const seed of SYSTEM_ROLES) {
          const existing = await this.db.role.findUnique({
            where: { key: seed.key },
            select: { permissions: true },
          });
          const existingPermissions = Array.isArray(existing?.permissions)
            ? existing.permissions.filter((permission): permission is string => typeof permission === "string")
            : [];
          await this.db.role.upsert({
            where: { key: seed.key },
            create: {
              key: seed.key,
              name: seed.name,
              description: seed.description,
              color: seed.color,
              isSystem: true,
              permissions: seed.permissions as Prisma.InputJsonValue,
            },
            update: {
              isSystem: true,
              ...(seed.key === "admin"
                ? { permissions: [...new Set([...existingPermissions, "integrations.manage"])] as Prisma.InputJsonValue }
                : {}),
              ...(seed.key === "super_admin"
                ? { permissions: seed.permissions as Prisma.InputJsonValue }
                : {}),
            },
          });
        }
      })().catch((err) => {
        this.bootPromise = undefined;
        throw err;
      });
    }
    return this.bootPromise;
  }

  isLegacyAdminHandle(handle?: string | null): boolean {
    if (!handle) return false;
    const raw =
      process.env.COMMUNITY_ADMIN_HANDLES ??
      (process.env.NODE_ENV === "production" ? "" : "community-editor");
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .includes(handle);
  }

  async getUserAccess(userId: string, handle?: string): Promise<UserAccess> {
    await this.ensureSystemRoles();
    const resolvedHandle =
      handle ??
      (
        await this.db.user.findUnique({
          where: { id: userId },
          select: { handle: true },
        })
      )?.handle;

    const assignments = await this.db.userRole.findMany({
      where: { userId },
      include: { role: true },
      orderBy: [{ role: { isSystem: "desc" } }, { role: { key: "asc" } }],
    });

    const roles = assignments.map((item) => toRoleSummary(item.role));
    const roleKeys = roles.map((role) => role.key);
    const permissionSet = new Set<string>();
    for (const role of roles) {
      for (const perm of role.permissions) permissionSet.add(perm);
    }

    const legacyAdmin = this.isLegacyAdminHandle(resolvedHandle);
    if (legacyAdmin) {
      for (const perm of ALL_PERMISSION_KEYS) permissionSet.add(perm);
      if (!roleKeys.includes("admin")) roleKeys.push("admin");
    }

    const isSuperAdmin = roleKeys.includes("super_admin");
    if (isSuperAdmin) {
      for (const perm of ALL_PERMISSION_KEYS) permissionSet.add(perm);
    }

    const permissions = [...permissionSet];
    const isAdmin = isSuperAdmin || permissionSet.has("admin.access");
    const canUseAdminMcp = isAdmin && (isSuperAdmin || permissionSet.has("mcp.admin") || legacyAdmin);

    return {
      userId,
      roles,
      roleKeys,
      permissions,
      isSuperAdmin,
      isAdmin,
      canUseAdminMcp,
    };
  }

  hasPermission(access: UserAccess, permission?: string): boolean {
    if (!access.isAdmin) return false;
    if (!permission) return true;
    if (access.isSuperAdmin) return true;
    if (access.permissions.includes(permission)) return true;

    const dot = permission.lastIndexOf(".");
    if (dot > 0) {
      const resource = permission.slice(0, dot);
      const action = permission.slice(dot + 1);
      if (["read", "create", "update", "delete"].includes(action)) {
        return access.permissions.includes(`${resource}.manage`);
      }
    }
    return false;
  }

  async requireAdmin(request: Request, permission?: string) {
    const user = await this.requireSessionUser(request);
    const access = await this.getUserAccess(user.id, user.handle);
    if (!access.isAdmin) {
      throw new ForbiddenException("دسترسی به پنل مدیریت برای این حساب فعال نیست.");
    }
    if (permission && !this.hasPermission(access, permission)) {
      throw new ForbiddenException("مجوز لازم برای انجام این عملیات را ندارید.");
    }
    return { user, access };
  }

  async requireAnyPermission(request: Request, permissions: string[]) {
    const user = await this.requireSessionUser(request);
    const access = await this.getUserAccess(user.id, user.handle);
    if (!access.isAdmin) {
      throw new ForbiddenException("دسترسی به پنل مدیریت برای این حساب فعال نیست.");
    }
    if (!permissions.some((perm) => this.hasPermission(access, perm))) {
      throw new ForbiddenException("مجوز لازم برای انجام این عملیات را ندارید.");
    }
    return { user, access };
  }

  async listRoles() {
    await this.ensureSystemRoles();
    const roles = await this.db.role.findMany({
      include: { _count: { select: { users: true } } },
      orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
    });
    return roles.map(({ _count, ...role }) => ({
      ...toRoleSummary(role),
      userCount: _count.users,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    }));
  }

  async createRole(rawInput: unknown) {
    await this.ensureSystemRoles();
    const data = read(createRoleInput, rawInput);
    try {
      const created = await this.db.role.create({
        data: {
          key: data.key,
          name: data.name,
          description: data.description,
          color: data.color,
          isSystem: false,
          permissions: data.permissions as Prisma.InputJsonValue,
        },
      });
      return { ...toRoleSummary(created), userCount: 0, createdAt: created.createdAt, updatedAt: created.updatedAt };
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("نقشی با این کلید قبلاً ساخته شده است.");
      throw error;
    }
  }

  async updateRole(id: string, rawInput: unknown, actorAccess: UserAccess) {
    await this.ensureSystemRoles();
    const existing = await this.db.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) throw new NotFoundException("نقش مورد نظر پیدا نشد.");

    const data = read(updateRoleInput, rawInput);
    if (existing.isSystem && data.key && data.key !== existing.key) {
      throw new BadRequestException("کلید نقش‌های سیستمی قابل تغییر نیست.");
    }
    if (existing.key === "super_admin" && data.permissions !== undefined) {
      throw new ForbiddenException("مجوزهای نقش سوپر ادمین قابل محدود کردن نیست.");
    }
    if (existing.key === "admin" && !actorAccess.isSuperAdmin && data.permissions !== undefined) {
      throw new ForbiddenException("فقط سوپر ادمین می‌تواند مجوزهای نقش ادمین را تغییر دهد.");
    }

    try {
      const updated = await this.db.role.update({
        where: { id },
        data: {
          ...(data.key !== undefined ? { key: data.key } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.color !== undefined ? { color: data.color } : {}),
          ...(data.permissions !== undefined ? { permissions: data.permissions as Prisma.InputJsonValue } : {}),
        },
        include: { _count: { select: { users: true } } },
      });
      return {
        ...toRoleSummary(updated),
        userCount: updated._count.users,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("نقشی با این کلید قبلاً وجود دارد.");
      throw error;
    }
  }

  async deleteRole(id: string) {
    await this.ensureSystemRoles();
    const existing = await this.db.role.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("نقش مورد نظر پیدا نشد.");
    if (existing.isSystem) {
      throw new BadRequestException("نقش‌های پیش‌فرض سیستم قابل حذف نیستند.");
    }
    await this.db.role.delete({ where: { id } });
    return { id, deleted: true };
  }

  async setUserRoles(actorAccess: UserAccess, targetUserId: string, rawInput: unknown) {
    await this.ensureSystemRoles();
    const input = read(assignUserRolesInput, rawInput);
    const targetUser = await this.db.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, handle: true },
    });
    if (!targetUser) throw new NotFoundException("کاربر مورد نظر پیدا نشد.");

    const requestedRoles = input.roleIds !== undefined
      ? await this.db.role.findMany({ where: { id: { in: [...new Set(input.roleIds)] } } })
      : await this.db.role.findMany({ where: { key: { in: [...new Set(input.roleKeys ?? [])] } } });

    const expectedCount = input.roleIds !== undefined
      ? new Set(input.roleIds).size
      : new Set(input.roleKeys ?? []).size;

    if (requestedRoles.length !== expectedCount) {
      throw new BadRequestException("یک یا چند نقش انتخاب‌شده وجود ندارد.");
    }

    await this.db.$transaction(async (tx) => {
      const currentAssignments = await tx.userRole.findMany({
        where: { userId: targetUserId },
        include: { role: { select: { id: true, key: true } } },
      });
      const hadSuperAdmin = currentAssignments.some((item) => item.role.key === "super_admin");
      const willHaveSuperAdmin = requestedRoles.some((role) => role.key === "super_admin");

      if (hadSuperAdmin !== willHaveSuperAdmin && !actorAccess.isSuperAdmin) {
        throw new ForbiddenException("فقط سوپر ادمین می‌تواند نقش سوپر ادمین را اعطا یا لغو کند.");
      }

      if (hadSuperAdmin && !willHaveSuperAdmin) {
        const superAdminCount = await tx.userRole.count({
          where: { role: { key: "super_admin" } },
        });
        if (superAdminCount <= 1) {
          throw new BadRequestException("حداقل یک کاربر باید نقش سوپر ادمین را حفظ کند.");
        }
      }

      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      if (requestedRoles.length > 0) {
        await tx.userRole.createMany({
          data: requestedRoles.map((role) => ({
            userId: targetUserId,
            roleId: role.id,
            assignedById: actorAccess.userId,
          })),
        });
      }
    });

    return this.getUserAccess(targetUserId, targetUser.handle);
  }
}
