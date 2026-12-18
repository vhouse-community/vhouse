import { useCallback, useEffect, useRef, useState } from "react";
import { useApiUrl, useCustomMutation } from "@refinedev/core";
import {
  Alert,
  App,
  Button,
  Collapse,
  Descriptions,
  Divider,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  CheckOutlined,
  CloseOutlined,
  EyeOutlined,
  LinkOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { formatJalali, S } from "../i18n/fa";
import {
  buildApprovePayload,
  buildRejectPayload,
  classifyReviewError,
  publicBlogUrl,
  type BlogSubmissionDetail,
  type BlogSubmissionStatus,
  type BlogSubmissionSummary,
  type ReviewErrorInfo,
} from "../lib/blogReview";
import { axiosInstance } from "../providers/axios";
import { BlogMarkdownPreview } from "./BlogMarkdownPreview";

const STATUS_LABELS: Record<BlogSubmissionStatus, string> = {
  pending: "در انتظار بررسی",
  approved: "تأییدشده",
  rejected: "ردشده",
};

const STATUS_COLORS: Record<BlogSubmissionStatus, string> = {
  pending: "gold",
  approved: "green",
  rejected: "red",
};

const STATUS_OPTIONS = (Object.keys(STATUS_LABELS) as BlogSubmissionStatus[]).map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));

export interface BlogSubmissionsPanelProps {
  onApproved?: () => void;
  onPendingTotalChange?: (total: number) => void;
}

export const BlogSubmissionsPanel = ({
  onApproved,
  onPendingTotalChange,
}: BlogSubmissionsPanelProps) => {
  const { message } = App.useApp();
  const apiUrl = useApiUrl();
  const { mutateAsync: customMutate } = useCustomMutation();

  const [status, setStatus] = useState<BlogSubmissionStatus>("pending");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<BlogSubmissionSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<ReviewErrorInfo | null>(null);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BlogSubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<ReviewErrorInfo | null>(null);
  const [reviewError, setReviewError] = useState<ReviewErrorInfo | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reasonValidation, setReasonValidation] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | null>(null);

  const listRequestId = useRef(0);
  const detailRequestId = useRef(0);
  const submittingRef = useRef(false);

  const fetchList = useCallback(
    async (nextStatus = status, nextPage = page, nextLimit = pageSize) => {
      const reqId = ++listRequestId.current;
      setListLoading(true);
      setListError(null);
      try {
        const { data } = await axiosInstance.get<{
          data: BlogSubmissionSummary[];
          meta: { total: number; page: number; limit: number };
        }>("/admin/blog-submissions", {
          params: { status: nextStatus, page: nextPage, limit: nextLimit },
        });
        if (reqId !== listRequestId.current) return;
        const nextRows = Array.isArray(data?.data) ? data.data : [];
        const nextTotal = typeof data?.meta?.total === "number" ? data.meta.total : nextRows.length;
        if (nextRows.length === 0 && nextPage > 1 && nextTotal > 0) {
          setPage(Math.max(1, Math.ceil(nextTotal / nextLimit)));
          return;
        }
        setRows(nextRows);
        setTotal(nextTotal);
        if (nextStatus === "pending") {
          onPendingTotalChange?.(nextTotal);
        }
      } catch (err) {
        if (reqId !== listRequestId.current) return;
        setListError(classifyReviewError(err));
      } finally {
        if (reqId === listRequestId.current) setListLoading(false);
      }
    },
    [onPendingTotalChange, page, pageSize, status],
  );

  useEffect(() => {
    void fetchList(status, page, pageSize);
  }, [fetchList, status, page, pageSize]);

  const loadDetail = useCallback(async (id: string) => {
    const reqId = ++detailRequestId.current;
    setDetailLoading(true);
    setDetailError(null);
    setReviewError(null);
    try {
      const { data } = await axiosInstance.get<BlogSubmissionDetail>(
        `/admin/blog-submissions/${encodeURIComponent(id)}`,
      );
      if (reqId !== detailRequestId.current) return;
      setDetail(data);
    } catch (err) {
      if (reqId !== detailRequestId.current) return;
      const classified = classifyReviewError(err);
      setDetail(null);
      setDetailError(classified);
      if (classified.kind === "conflict" || classified.kind === "not_found") {
        void fetchList();
      }
    } finally {
      if (reqId === detailRequestId.current) setDetailLoading(false);
    }
  }, [fetchList]);

  const openReview = (id: string) => {
    setActiveId(id);
    setDetail(null);
    setDetailError(null);
    setReviewError(null);
    setRejectReason("");
    setReasonValidation(null);
    void loadDetail(id);
  };

  const closeReview = (force = false) => {
    if (!force && submittingRef.current) return;
    detailRequestId.current += 1;
    setActiveId(null);
    setDetail(null);
    setDetailError(null);
    setReviewError(null);
    setRejectReason("");
    setReasonValidation(null);
  };

  const handleApprove = async () => {
    if (!detail || detail.status !== "pending" || submittingRef.current) return;
    const reqId = detailRequestId.current;
    submittingRef.current = true;
    setPendingAction("approve");
    setReviewError(null);
    setReasonValidation(null);
    try {
      await customMutate({
        url: `${apiUrl}/admin/blog-submissions/${encodeURIComponent(detail.id)}/review`,
        method: "post",
        values: buildApprovePayload(detail.revision),
        errorNotification: false,
        successNotification: false,
      });
      if (reqId !== detailRequestId.current) return;
      message.success("نسخهٔ بررسی‌شده تأیید و منتشر شد.");
      closeReview(true);
      void fetchList();
      onApproved?.();
    } catch (err) {
      if (reqId !== detailRequestId.current) return;
      const classified = classifyReviewError(err);
      setReviewError(classified);
      if (classified.kind === "conflict" || classified.kind === "not_found") {
        void fetchList();
      }
    } finally {
      submittingRef.current = false;
      setPendingAction(null);
    }
  };

  const handleReject = async () => {
    if (!detail || detail.status !== "pending" || submittingRef.current) return;
    setReviewError(null);
    const checked = buildRejectPayload(detail.revision, rejectReason);
    if (!checked.ok) {
      setReasonValidation(checked.error);
      return;
    }
    const reqId = detailRequestId.current;
    submittingRef.current = true;
    setPendingAction("reject");
    setReasonValidation(null);
    try {
      await customMutate({
        url: `${apiUrl}/admin/blog-submissions/${encodeURIComponent(detail.id)}/review`,
        method: "post",
        values: checked.payload,
        errorNotification: false,
        successNotification: false,
      });
      if (reqId !== detailRequestId.current) return;
      message.success("ارسال رد شد و بازخورد خصوصی برای نویسنده ثبت شد.");
      closeReview(true);
      void fetchList();
    } catch (err) {
      if (reqId !== detailRequestId.current) return;
      const classified = classifyReviewError(err);
      setReviewError(classified);
      if (classified.kind === "conflict" || classified.kind === "not_found") {
        void fetchList();
      }
    } finally {
      submittingRef.current = false;
      setPendingAction(null);
    }
  };

  const isStale = reviewError?.kind === "conflict" || reviewError?.kind === "not_found";
  const isBusy = pendingAction !== null;
  const liveArticle =
    detail?.article?.published &&
    detail.article.kind === "blog" &&
    detail.article.authorId === detail.author.id
      ? detail.article
      : null;

  return (
    <div>
      <div className="vh-toolbar" style={{ justifyContent: "space-between" }}>
        <Space wrap>
          <Select
            value={status}
            onChange={(next: BlogSubmissionStatus) => {
              setStatus(next);
              setPage(1);
            }}
            style={{ width: 200, maxWidth: "100%" }}
            options={STATUS_OPTIONS}
            aria-label="وضعیت بررسی بلاگ"
          />
        </Space>
        <Button
          icon={<ReloadOutlined />}
          onClick={() => void fetchList(status, page, pageSize)}
          loading={listLoading}
        >
          {S.common.refresh}
        </Button>
      </div>

      {listError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={listError.message}
          action={
            <Button size="small" onClick={() => void fetchList(status, page, pageSize)}>
              تلاش دوباره
            </Button>
          }
        />
      )}

      <Table<BlogSubmissionSummary>
        rowKey="id"
        dataSource={rows}
        loading={listLoading}
        scroll={{ x: 860 }}
        locale={{ emptyText: S.common.noData }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: ["10", "20", "50"],
          onChange: (nextPage, nextSize) => {
            setPage(nextSize !== pageSize ? 1 : nextPage);
            setPageSize(nextSize);
          },
        }}
        columns={[
          {
            title: "عنوان و خلاصه",
            render: (_, row) => (
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong dir="auto">{row.title}</strong>
                  {row.liveSlug ? (
                    <Tag color="blue">
                      <a
                        href={publicBlogUrl(row.liveSlug)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "inherit" }}
                      >
                        <LinkOutlined /> ویرایش بلاگ منتشرشده
                      </a>
                    </Tag>
                  ) : (
                    <Tag>بلاگ جدید</Tag>
                  )}
                </div>
                <div
                  dir="auto"
                  style={{ fontSize: 12, color: "var(--vh-ink-muted)", marginTop: 4 }}
                >
                  {row.summary}
                </div>
              </div>
            ),
          },
          {
            title: "نویسنده",
            width: 170,
            render: (_, row) => (
              <div>
                <div dir="auto">{row.author.name}</div>
                <div dir="ltr" style={{ fontSize: 12, color: "var(--vh-ink-muted)" }}>
                  @{row.author.handle}
                </div>
              </div>
            ),
          },
          {
            title: "نسخه",
            width: 90,
            render: (_, row) => <Tag>نسخه {row.revision}</Tag>,
          },
          {
            title: S.common.status,
            width: 130,
            render: (_, row) => (
              <Tag color={STATUS_COLORS[row.status]}>{STATUS_LABELS[row.status]}</Tag>
            ),
          },
          {
            title: "زمان ارسال",
            width: 150,
            render: (_, row) => formatJalali(row.submittedAt, true),
          },
          ...(status !== "pending"
            ? [
                {
                  title: "بررسی‌کننده",
                  width: 160,
                  render: (_: unknown, row: BlogSubmissionSummary) => (
                    <div>
                      <div>{row.reviewer?.name ?? "—"}</div>
                      <div style={{ fontSize: 12, color: "var(--vh-ink-muted)" }}>
                        {formatJalali(row.decidedAt, true)}
                      </div>
                    </div>
                  ),
                },
              ]
            : []),
          {
            title: S.common.actions,
            width: 150,
            render: (_, row) => (
              <Button
                size="small"
                type={row.status === "pending" ? "primary" : "default"}
                icon={<EyeOutlined />}
                onClick={() => openReview(row.id)}
              >
                {row.status === "pending" ? "بررسی و پیش‌نمایش" : "مشاهده"}
              </Button>
            ),
          },
        ]}
      />

      <Modal
        open={activeId !== null}
        title={
          detail
            ? `${detail.status === "pending" ? "بررسی ارسال بلاگ" : "جزئیات بررسی بلاگ"} · نسخه ${detail.revision}`
            : "بررسی ارسال بلاگ"
        }
        onCancel={() => closeReview()}
        closable={!isBusy}
        maskClosable={!isBusy}
        keyboard={!isBusy}
        footer={null}
        width="min(860px, calc(100vw - 24px))"
      >
        {detailLoading && (
          <div style={{ padding: "36px 0", textAlign: "center" }}>
            <Spin tip={S.common.loading} />
          </div>
        )}

        {!detailLoading && detailError && (
          <Alert
            type={detailError.kind === "conflict" ? "warning" : "error"}
            showIcon
            message={detailError.message}
            action={
              <Space>
                {detailError.kind === "other" && activeId && (
                  <Button size="small" onClick={() => void loadDetail(activeId)}>
                    تلاش دوباره
                  </Button>
                )}
                <Button
                  size="small"
                  onClick={() => {
                    closeReview();
                    void fetchList();
                  }}
                >
                  به‌روزرسانی صف
                </Button>
              </Space>
            }
          />
        )}

        {!detailLoading && detail && (
          <div className="vh-review-modal">
            <Alert
              type="info"
              showIcon
              message="محتوای ارسالی کاربر به‌عنوان دادهٔ غیرقابل‌اعتماد نمایش داده می‌شود و هیچ کدی اجرا نمی‌شود. تصمیم فقط روی همین نسخهٔ ذخیره‌شده اعمال خواهد شد."
            />

            <Descriptions
              size="small"
              bordered
              column={{ xs: 1, sm: 2 }}
              style={{ marginTop: 14 }}
            >
              <Descriptions.Item label="نویسنده">
                <span dir="auto">{detail.author.name}</span>{" "}
                <span dir="ltr" style={{ color: "var(--vh-ink-muted)" }}>
                  (@{detail.author.handle})
                </span>
              </Descriptions.Item>
              <Descriptions.Item label="نسخه و وضعیت">
                <Space size="small" wrap>
                  <Tag>نسخه {detail.revision}</Tag>
                  <Tag color={STATUS_COLORS[detail.status]}>{STATUS_LABELS[detail.status]}</Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="زمان ارسال">
                {formatJalali(detail.submittedAt, true)}
              </Descriptions.Item>
              <Descriptions.Item label="نشانی / وضعیت فعلی">
                {liveArticle ? (
                  <a
                    href={publicBlogUrl(liveArticle.slug)}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                  >
                    /blog/{liveArticle.slug}
                  </a>
                ) : detail.proposedSlug ? (
                  <span dir="ltr">/blog/{detail.proposedSlug} (پیشنهادی)</span>
                ) : (
                  "نشانی هنگام تأیید ساخته می‌شود"
                )}
              </Descriptions.Item>
              {detail.projectSlug && (
                <Descriptions.Item label="پروژهٔ مرتبط" span={2}>
                  <span dir="ltr">{detail.projectSlug}</span>
                </Descriptions.Item>
              )}
              {detail.status !== "pending" && (
                <>
                  <Descriptions.Item label="بررسی‌کننده">
                    {detail.reviewer ? (
                      <>
                        <span dir="auto">{detail.reviewer.name}</span>{" "}
                        <span dir="ltr" style={{ color: "var(--vh-ink-muted)" }}>
                          (@{detail.reviewer.handle})
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="زمان تصمیم">
                    {formatJalali(detail.decidedAt, true)}
                  </Descriptions.Item>
                </>
              )}
            </Descriptions>

            {detail.status === "rejected" && detail.decisionReason && (
              <Alert
                type="warning"
                showIcon
                style={{ marginTop: 14 }}
                message="دلیل خصوصی رد ارسال"
                description={<div dir="auto" style={{ whiteSpace: "pre-wrap" }}>{detail.decisionReason}</div>}
              />
            )}

            <div className="vh-review-preview-box">
              <Typography.Title level={4} style={{ marginTop: 0, marginBottom: 6 }} dir="auto">
                {detail.title}
              </Typography.Title>
              <Typography.Paragraph
                type="secondary"
                style={{ marginBottom: 16 }}
                dir="auto"
              >
                {detail.summary}
              </Typography.Paragraph>
              <Divider style={{ margin: "12px 0" }} />
              <BlogMarkdownPreview body={detail.body} />
            </div>

            {liveArticle && (
              <Collapse
                style={{ marginTop: 14 }}
                items={[
                  {
                    key: "live-version",
                    label: `مقایسه با نسخهٔ منتشرشدهٔ فعلی (نسخهٔ محتوا ${liveArticle.contentVersion})`,
                    children: (
                      <div>
                        <strong dir="auto">{liveArticle.title}</strong>
                        <p dir="auto" style={{ color: "var(--vh-ink-muted)", marginTop: 4 }}>
                          {liveArticle.summary}
                        </p>
                        <Divider style={{ margin: "10px 0" }} />
                        <BlogMarkdownPreview body={liveArticle.body} />
                      </div>
                    ),
                  },
                ]}
              />
            )}

            {detail.status === "pending" && (
              <div className="vh-review-actions">
                <Divider style={{ margin: "16px 0 12px" }} />

                {reviewError && (
                  <Alert
                    type={reviewError.kind === "conflict" ? "warning" : "error"}
                    showIcon
                    style={{ marginBottom: 12 }}
                    message={reviewError.message}
                    action={
                      isStale ? (
                        <Button
                          size="small"
                          onClick={() => {
                            closeReview();
                            void fetchList();
                          }}
                        >
                          به‌روزرسانی صف
                        </Button>
                      ) : undefined
                    }
                  />
                )}

                <label
                  htmlFor="blog-reject-reason"
                  style={{ display: "block", fontWeight: 600, marginBottom: 6 }}
                >
                  دلیل رد (خصوصی — فقط برای نویسنده و بررسی‌کنندگان نمایش داده می‌شود)
                </label>
                <Input.TextArea
                  id="blog-reject-reason"
                  rows={3}
                  maxLength={2000}
                  showCount
                  dir="auto"
                  placeholder="در صورت رد کردن، توضیح دهید نویسنده چه مواردی را اصلاح کند..."
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (reasonValidation) setReasonValidation(null);
                  }}
                  status={reasonValidation ? "error" : undefined}
                />
                {reasonValidation && (
                  <Typography.Text
                    type="danger"
                    role="alert"
                    style={{ display: "block", fontSize: 12, marginTop: 6 }}
                  >
                    {reasonValidation}
                  </Typography.Text>
                )}

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 10,
                    marginTop: 16,
                  }}
                >
                  <Space wrap>
                    <Button
                      type="primary"
                      icon={<CheckOutlined />}
                      loading={pendingAction === "approve"}
                      disabled={isStale || pendingAction === "reject"}
                      onClick={() => void handleApprove()}
                    >
                      تأیید و انتشار همین نسخه
                    </Button>
                    <Button
                      danger
                      icon={<CloseOutlined />}
                      loading={pendingAction === "reject"}
                      disabled={isStale || pendingAction === "approve"}
                      onClick={() => void handleReject()}
                    >
                      رد ارسال
                    </Button>
                  </Space>
                  <Button onClick={() => closeReview()} disabled={isBusy}>
                    {S.common.cancel}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
