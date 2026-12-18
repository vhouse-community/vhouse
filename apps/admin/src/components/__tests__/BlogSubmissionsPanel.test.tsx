import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App as AntdApp } from "antd";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockGet = vi.fn();
const mockMutateAsync = vi.fn();

vi.mock("../../providers/axios", () => ({
  API_URL: "/api",
  axiosInstance: {
    get: (...args: unknown[]) => mockGet(...args),
  },
}));

vi.mock("@refinedev/core", () => ({
  useApiUrl: () => "/api",
  useCustomMutation: () => ({
    mutateAsync: (...args: unknown[]) => mockMutateAsync(...args),
    isLoading: false,
  }),
}));

import { BlogSubmissionsPanel } from "../BlogSubmissionsPanel";

// jsdom polyfills required by Ant Design Table/Modal.
beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  Object.defineProperty(window, "getComputedStyle", {
    writable: true,
    value: (el: Element) => ({
      getPropertyValue: () => "",
      overflow: "auto",
      width: "0px",
      ...(el ? {} : {}),
    }),
  });
});

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

describe("BlogSubmissionsPanel", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    mockGet.mockReset();
    mockMutateAsync.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = "";
  });

  const pendingRow = {
    id: "sub-1",
    revision: 3,
    status: "pending" as const,
    submittedAt: "2026-03-01T10:00:00.000Z",
    decidedAt: null,
    title: "گزارش ساخت نسخه جدید",
    summary: "خلاصه تستی برای صف بررسی",
    author: { id: "u-writer", name: "سارا نویسنده", handle: "sara" },
    reviewer: null,
    liveSlug: "existing-live",
  };

  const pendingDetail = {
    ...pendingRow,
    baseVersion: 2,
    decisionReason: null,
    body: "## عنوان بخش\n\nمتن فارسی با [لینک](https://example.org) و `code`.",
    projectSlug: "hamnevesht",
    proposedSlug: "existing-live",
    article: {
      id: "art-1",
      authorId: "u-writer",
      kind: "blog",
      contentVersion: 2,
      published: true,
      slug: "existing-live",
      title: "نسخه فعلی",
      summary: "خلاصه قبلی",
      body: "متن قبلی",
      projectSlug: "",
    },
  };

  it("loads the pending queue, opens safe preview, approves exact revision, and rejects only with a private reason", async () => {
    const onApproved = vi.fn();
    const onPendingTotalChange = vi.fn();

    mockGet.mockImplementation((url: string) => {
      if (url === "/admin/blog-submissions") {
        return Promise.resolve({
          data: { data: [pendingRow], meta: { total: 1, page: 1, limit: 20 } },
        });
      }
      if (url === "/admin/blog-submissions/sub-1") {
        return Promise.resolve({ data: pendingDetail });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    mockMutateAsync.mockResolvedValue({ data: { status: "approved" } });

    await act(async () => {
      root.render(
        <AntdApp>
          <BlogSubmissionsPanel onApproved={onApproved} onPendingTotalChange={onPendingTotalChange} />
        </AntdApp>,
      );
    });
    await flush();

    expect(mockGet).toHaveBeenCalledWith("/admin/blog-submissions", {
      params: { status: "pending", page: 1, limit: 20 },
    });
    expect(onPendingTotalChange).toHaveBeenCalledWith(1);
    expect(container.textContent).toContain("گزارش ساخت نسخه جدید");
    expect(container.textContent).toContain("سارا نویسنده");
    expect(container.textContent).toContain("@sara");
    expect(container.textContent).toContain("نسخه 3");

    const openBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("بررسی و پیش‌نمایش"),
    );
    expect(openBtn).toBeTruthy();

    await act(async () => {
      openBtn!.click();
    });
    await flush();

    // Preview renders exact version safely without making any write request.
    expect(mockMutateAsync).not.toHaveBeenCalled();
    expect(document.body.querySelector(".vh-blog-preview h2")?.textContent).toBe("عنوان بخش");
    expect(document.body.querySelector(".vh-blog-preview a")?.getAttribute("href")).toBe(
      "https://example.org",
    );

    // Rejecting without a reason shows validation error and never posts.
    const rejectBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.trim() === "رد ارسال",
    );
    expect(rejectBtn).toBeTruthy();
    await act(async () => {
      rejectBtn!.click();
    });
    await flush();
    expect(mockMutateAsync).not.toHaveBeenCalled();
    const alerts = Array.from(document.body.querySelectorAll('[role="alert"]')).map(
      (el) => el.textContent ?? "",
    );
    expect(alerts.some((text) => text.includes("دلیل خصوصی"))).toBe(true);

    // Approving sends ONLY exact decision and revision.
    const approveBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("تأیید و انتشار همین نسخه"),
    );
    expect(approveBtn).toBeTruthy();
    await act(async () => {
      approveBtn!.click();
    });
    await flush();

    expect(mockMutateAsync).toHaveBeenCalledWith({
      url: "/api/admin/blog-submissions/sub-1/review",
      method: "post",
      values: { decision: "approve", revision: 3 },
      errorNotification: false,
      successNotification: false,
    });
    expect(onApproved).toHaveBeenCalledTimes(1);
  });

  it("handles 409 stale review conflicts by preserving typed rejection reason and disabling stale actions", async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === "/admin/blog-submissions") {
        return Promise.resolve({
          data: { data: [pendingRow], meta: { total: 1, page: 1, limit: 20 } },
        });
      }
      return Promise.resolve({ data: pendingDetail });
    });
    mockMutateAsync.mockRejectedValue({
      response: { status: 409, data: { message: "The submission changed." } },
    });

    await act(async () => {
      root.render(
        <AntdApp>
          <BlogSubmissionsPanel />
        </AntdApp>,
      );
    });
    await flush();

    const openBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("بررسی و پیش‌نمایش"),
    );
    await act(async () => {
      openBtn!.click();
    });
    await flush();

    const textarea = document.body.querySelector<HTMLTextAreaElement>("#blog-reject-reason");
    expect(textarea).toBeTruthy();
    const nativeValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      nativeValueSetter?.call(textarea, "لطفاً منبع را اضافه کنید.");
      textarea!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await flush();

    const rejectBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.trim() === "رد ارسال",
    );
    await act(async () => {
      rejectBtn!.click();
    });
    await flush();

    expect(mockMutateAsync).toHaveBeenCalledWith({
      url: "/api/admin/blog-submissions/sub-1/review",
      method: "post",
      values: { decision: "reject", revision: 3, reason: "لطفاً منبع را اضافه کنید." },
      errorNotification: false,
      successNotification: false,
    });

    // Typed reason is preserved, stale alert is displayed, and action buttons are disabled.
    expect(textarea!.value).toBe("لطفاً منبع را اضافه کنید.");
    expect(document.body.textContent).toContain("تغییر کرده");
    const approveBtn = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("تأیید و انتشار همین نسخه"),
    );
    expect(approveBtn?.disabled).toBe(true);
    expect(rejectBtn?.disabled).toBe(true);
  });

  it("renders read-only audit details for decided submissions without approve or reject actions", async () => {
    const rejectedRow = {
      ...pendingRow,
      id: "sub-2",
      status: "rejected" as const,
      decidedAt: "2026-03-02T12:00:00.000Z",
      reviewer: { id: "u-admin", name: "مدیر بررسی", handle: "reviewer" },
    };
    mockGet.mockImplementation((url: string) => {
      if (url === "/admin/blog-submissions") {
        return Promise.resolve({
          data: { data: [rejectedRow], meta: { total: 1, page: 1, limit: 20 } },
        });
      }
      return Promise.resolve({
        data: {
          ...pendingDetail,
          ...rejectedRow,
          decisionReason: "مثال کد را توضیح دهید.",
        },
      });
    });

    await act(async () => {
      root.render(
        <AntdApp>
          <BlogSubmissionsPanel />
        </AntdApp>,
      );
    });
    await flush();

    const viewBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("مشاهده"),
    );
    expect(viewBtn).toBeTruthy();
    await act(async () => {
      viewBtn!.click();
    });
    await flush();

    expect(document.body.textContent).toContain("مثال کد را توضیح دهید.");
    expect(document.body.textContent).toContain("مدیر بررسی");
    const modalButtons = Array.from(document.body.querySelectorAll("button")).map((b) =>
      b.textContent?.trim(),
    );
    expect(modalButtons).not.toContain("تأیید و انتشار همین نسخه");
    expect(modalButtons).not.toContain("رد ارسال");
  });
});
