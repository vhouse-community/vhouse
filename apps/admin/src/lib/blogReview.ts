import { extractErrorMessage } from "../i18n/fa";

export type BlogSubmissionStatus = "pending" | "approved" | "rejected";

export interface BlogSubmissionActor {
  id: string;
  name: string;
  handle: string;
}

export interface BlogSubmissionSummary {
  id: string;
  revision: number;
  status: BlogSubmissionStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  title: string;
  summary: string;
  author: BlogSubmissionActor;
  reviewer: BlogSubmissionActor | null;
  liveSlug: string | null;
}

export interface BlogSubmissionLiveArticle {
  id: string;
  authorId: string;
  kind: string;
  contentVersion: number;
  published: boolean;
  slug: string;
  title: string;
  summary: string;
  body: string;
  projectSlug: string;
}

export interface BlogSubmissionDetail {
  id: string;
  revision: number;
  status: BlogSubmissionStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  baseVersion: number;
  title: string;
  summary: string;
  body: string;
  projectSlug: string;
  proposedSlug: string;
  author: BlogSubmissionActor;
  reviewer: BlogSubmissionActor | null;
  article: BlogSubmissionLiveArticle | null;
}

export type ReviewPayload =
  | { decision: "approve"; revision: number }
  | { decision: "reject"; revision: number; reason: string };

export function buildApprovePayload(revision: number): { decision: "approve"; revision: number } {
  return { decision: "approve", revision };
}

export function buildRejectPayload(
  revision: number,
  rawReason: string,
): { ok: true; payload: { decision: "reject"; revision: number; reason: string } } | { ok: false; error: string } {
  if (rawReason.includes("\0")) {
    return { ok: false, error: "متن دلیل رد معتبر نیست." };
  }
  const reason = rawReason.trim();
  if (!reason) {
    return { ok: false, error: "برای رد ارسال، دلیل خصوصی برای نویسنده وارد کنید." };
  }
  if (reason.length > 2000) {
    return { ok: false, error: "دلیل رد نباید بیشتر از ۲۰۰۰ نویسه باشد." };
  }
  return {
    ok: true,
    payload: { decision: "reject", revision, reason },
  };
}

export interface ReviewErrorInfo {
  kind: "conflict" | "forbidden" | "not_found" | "other";
  message: string;
}

export function classifyReviewError(error: unknown): ReviewErrorInfo {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 409) {
    return {
      kind: "conflict",
      message:
        "این ارسال تغییر کرده یا دیگر در انتظار بررسی نیست (ممکن است توسط نویسنده پس گرفته شده، ویرایش شده یا توسط بررسی‌کنندهٔ دیگری تصمیم‌گیری شده باشد). صف را تازه کنید.",
    };
  }
  if (status === 403) {
    return {
      kind: "forbidden",
      message: "دسترسی شما برای بررسی بلاگ‌ها معتبر نیست یا لغو شده است.",
    };
  }
  if (status === 404) {
    return {
      kind: "not_found",
      message: "این ارسال پیدا نشد یا دیگر در دسترس بررسی نیست.",
    };
  }
  return {
    kind: "other",
    message: extractErrorMessage(error),
  };
}

export interface EditableArticleContext {
  id: string;
  kind: "blog" | "story" | "idea" | "podcast" | "guide";
  published: boolean;
  author?: { name: string; handle: string };
}

export interface ArticleFormValues {
  slug: string;
  title: string;
  summary: string;
  body: string;
  kind: "blog" | "story" | "idea" | "podcast" | "guide";
  published?: boolean;
  featured?: boolean;
  premium?: boolean;
  audioUrl?: string;
  projectSlug?: string;
}

export function canEditBlogContentInPanel(
  article: EditableArticleContext | null,
  actorHandle?: string | null,
): boolean {
  if (!article || article.kind !== "blog") return true;
  if (article.published) return false;
  return Boolean(actorHandle && article.author?.handle === actorHandle);
}

export function buildArticleCreatePayload(values: ArticleFormValues): ArticleFormValues {
  if (values.kind === "blog") {
    return { ...values, published: false };
  }
  return values;
}

export function buildArticleUpdatePayload(
  editing: EditableArticleContext,
  values: ArticleFormValues,
  actorHandle?: string | null,
): Partial<ArticleFormValues> {
  if (editing.kind !== "blog") {
    return values.kind === "blog" ? { ...values, published: false } : values;
  }
  if (!canEditBlogContentInPanel(editing, actorHandle)) {
    return {
      featured: Boolean(values.featured),
      premium: Boolean(values.premium),
      audioUrl: values.audioUrl ?? "",
    };
  }
  // Even for an admin's own unpublished blog draft, never submit published: true from generic editing.
  const { published: _ignoredPublished, ...rest } = values;
  return rest;
}

export function publicBlogUrl(slug: string): string {
  const origin = (import.meta.env.VITE_WEB_ORIGIN || "").replace(/\/+$/, "");
  return `${origin}/blog/${encodeURIComponent(slug)}`;
}
