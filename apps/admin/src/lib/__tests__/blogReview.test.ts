import { describe, expect, it } from "vitest";
import {
  buildApprovePayload,
  buildArticleCreatePayload,
  buildArticleUpdatePayload,
  buildRejectPayload,
  canEditBlogContentInPanel,
  classifyReviewError,
} from "../blogReview";

describe("blogReview helpers", () => {
  it("builds minimal approve payloads with only revision and decision", () => {
    expect(buildApprovePayload(4)).toEqual({ decision: "approve", revision: 4 });
  });

  it("requires a non-empty private rejection reason without NUL characters", () => {
    expect(buildRejectPayload(2, "   ")).toEqual({
      ok: false,
      error: "برای رد ارسال، دلیل خصوصی برای نویسنده وارد کنید.",
    });
    expect(buildRejectPayload(2, "bad\0reason")).toEqual({
      ok: false,
      error: "متن دلیل رد معتبر نیست.",
    });
    expect(buildRejectPayload(2, "  لطفاً مثال کد را کامل‌تر کنید.  ")).toEqual({
      ok: true,
      payload: {
        decision: "reject",
        revision: 2,
        reason: "لطفاً مثال کد را کامل‌تر کنید.",
      },
    });
  });

  it("classifies 409 stale review conflicts and 403 permission revocations distinctly", () => {
    const conflict = classifyReviewError({ response: { status: 409, data: { message: "The submission changed." } } });
    expect(conflict.kind).toBe("conflict");
    expect(conflict.message).toContain("تغییر کرده");

    const forbidden = classifyReviewError({ response: { status: 403, data: { message: "Forbidden" } } });
    expect(forbidden.kind).toBe("forbidden");

    const notFound = classifyReviewError({ response: { status: 404 } });
    expect(notFound.kind).toBe("not_found");
  });

  it("keeps member and published blogs separate from generic editing and never sends inherited published: true", () => {
    const publishedBlog = {
      id: "a1",
      kind: "blog" as const,
      published: true,
      author: { name: "Writer", handle: "writer" },
    };
    const otherDraftBlog = {
      id: "a2",
      kind: "blog" as const,
      published: false,
      author: { name: "Writer", handle: "writer" },
    };
    const ownDraftBlog = {
      id: "a3",
      kind: "blog" as const,
      published: false,
      author: { name: "Admin", handle: "admin" },
    };
    const story = {
      id: "a4",
      kind: "story" as const,
      published: true,
      author: { name: "Writer", handle: "writer" },
    };

    expect(canEditBlogContentInPanel(publishedBlog, "admin")).toBe(false);
    expect(canEditBlogContentInPanel(publishedBlog, "writer")).toBe(false);
    expect(canEditBlogContentInPanel(otherDraftBlog, "admin")).toBe(false);
    expect(canEditBlogContentInPanel(ownDraftBlog, "admin")).toBe(true);
    expect(canEditBlogContentInPanel(story, "admin")).toBe(true);

    const formValues = {
      slug: "my-blog",
      title: "Edited title",
      summary: "Edited summary text",
      body: "Edited body",
      kind: "blog" as const,
      published: true,
      featured: true,
      premium: true,
      audioUrl: "https://example.org/a.mp3",
      projectSlug: "hamnevesht",
    };

    // Published blog or other author's blog sends ONLY staff-only controls, never published or content.
    expect(buildArticleUpdatePayload(publishedBlog, formValues, "admin")).toEqual({
      featured: true,
      premium: true,
      audioUrl: "https://example.org/a.mp3",
    });
    expect(buildArticleUpdatePayload(otherDraftBlog, formValues, "admin")).toEqual({
      featured: true,
      premium: true,
      audioUrl: "https://example.org/a.mp3",
    });

    // Own unpublished blog draft never sends published: true either.
    const ownDraftPatch = buildArticleUpdatePayload(ownDraftBlog, formValues, "admin");
    expect(ownDraftPatch.published).toBeUndefined();
    expect(ownDraftPatch.title).toBe("Edited title");

    // Creating a new blog always forces published: false; creating a story preserves published.
    expect(buildArticleCreatePayload(formValues).published).toBe(false);
    expect(buildArticleCreatePayload({ ...formValues, kind: "story" }).published).toBe(true);

    // Non-blog edit retains full fields including published, unless switching kind to blog.
    expect(buildArticleUpdatePayload(story, { ...formValues, kind: "story" }, "admin").published).toBe(true);
    expect(buildArticleUpdatePayload(story, { ...formValues, kind: "blog", published: true }, "admin").published).toBe(false);
  });
});
