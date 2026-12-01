import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

z.config(z.locales.fa());

export function read<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException(result.error.issues[0]?.message ?? "اطلاعات واردشده درست نیست.");
  }
  return result.data;
}

const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).trim().min(min, { error: message }).max(max, { error: message });

const email = z.string().trim().toLowerCase().pipe(z.email({ error: "نشانی ایمیل معتبر نیست." }).max(254));
const password = z.string().min(8, { error: "گذرواژه باید دست‌کم ۸ نویسه باشد." }).max(128);
const handle = z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{3,32}$/, {
  error: "نام کاربری باید ۳ تا ۳۲ حرف لاتین، عدد، خط تیره یا زیرخط داشته باشد.",
});

export const registration = z.object({
  name: text(2, 80, "نام باید ۲ تا ۸۰ نویسه داشته باشد."),
  handle,
  email,
  password,
});

export const credentials = z.object({ email, password });
export const category = z.enum(["dev", "productivity", "design", "ai", "other"]);
export const stage = z.enum(["idea", "building", "beta", "live", "growing", "open-source"]);

const website = text(1, 2048, "نشانی محصول را وارد کنید.").refine((value) => {
  try {
    const url = new URL(value);
    return /^(https?):\/\//i.test(value) && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}, { error: "نشانی محصول باید با https:// یا http:// آغاز شود." });

export function isGitHubRepository(value: string) {
  try {
    const url = new URL(value);
    return url.origin === "https://github.com" && !url.username && !url.password && !url.search && !url.hash
      && /^\/[a-z\d-]+\/[a-z\d_.-]+\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function projectRepository(repositoryUrl: string | null, website: string) {
  return repositoryUrl ?? (isGitHubRepository(website) ? website : null);
}

export const projectInput = z.object({
  name: text(2, 80, "نام محصول باید ۲ تا ۸۰ نویسه داشته باشد."),
  tagline: text(5, 160, "معرفی کوتاه باید ۵ تا ۱۶۰ نویسه داشته باشد."),
  description: text(10, 4000, "توضیحات باید ۱۰ تا ۴۰۰۰ نویسه داشته باشد."),
  category,
  kind: z.enum(["web", "mobile", "game"]).nullish(),
  stage,
  website,
  repositoryUrl: z.string().trim().max(2048).refine(isGitHubRepository, { error: "لینک کامل مخزن GitHub رو وارد کن." }).nullish(),
  tags: z.array(text(1, 32, "طول هر برچسب باید ۱ تا ۳۲ نویسه باشد.")).max(8)
    .transform((items) => [...new Set(items)]),
});

export const voteInput = z.object({ voted: z.boolean() });
export const eventInput = z.object({ kind: z.enum(["view", "click"]) });
export const postKind = z.enum(["discussion", "help", "update"]);

export const postInput = z.object({
  kind: postKind,
  title: text(4, 140, "عنوان باید ۴ تا ۱۴۰ نویسه داشته باشد."),
  body: text(8, 4000, "متن باید ۸ تا ۴۰۰۰ نویسه داشته باشد."),
  projectSlug: z.string().trim().min(1).max(120).optional(),
}).refine((value) => value.kind !== "update" || Boolean(value.projectSlug), {
  error: "برای ثبت پیشرفت یک محصول انتخاب کنید.",
});

export const replyInput = z.object({
  body: text(2, 2000, "پاسخ باید ۲ تا ۲۰۰۰ نویسه داشته باشد."),
});

export const replyCursor = z.string().min(1).max(64);
