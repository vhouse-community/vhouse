import { useEffect, useState } from "react";
import { useTable } from "@refinedev/antd";
import { useApiUrl, useCustomMutation, useGetIdentity } from "@refinedev/core";
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { BlogSubmissionsPanel } from "../components/BlogSubmissionsPanel";
import { ContentCoverButton } from "../components/ContentCoverButton";
import { enumLabel, extractErrorMessage, formatJalali, S } from "../i18n/fa";
import { hasPermission, type AdminIdentity } from "../lib/adminAccess";
import {
  buildArticleCreatePayload,
  buildArticleUpdatePayload,
  canEditBlogContentInPanel,
  type ArticleFormValues,
} from "../lib/blogReview";
import { axiosInstance } from "../providers/axios";

interface ArticleRow {
  id: string;
  cover?: { id: string } | null;
  slug: string;
  title: string;
  summary: string;
  body: string;
  kind: "blog" | "story" | "idea" | "podcast" | "guide";
  published: boolean;
  featured: boolean;
  premium: boolean;
  audioUrl: string;
  projectSlug: string;
  createdAt: string;
  updatedAt: string;
  author?: { name: string; handle: string };
}

export const ArticlesPage = () => {
  const { message } = App.useApp();
  const apiUrl = useApiUrl();
  const { data: identity } = useGetIdentity<AdminIdentity>();
  const canReadArticles = hasPermission(identity, "articles.read");
  const canCreate = hasPermission(identity, "articles.create");
  const canUpdate = hasPermission(identity, "articles.update");
  const canDelete = hasPermission(identity, "articles.delete");
  const canModerate = hasPermission(identity, "articles.moderate");

  const [activeTab, setActiveTab] = useState<"articles" | "submissions">("articles");
  const [pendingCount, setPendingCount] = useState(0);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<string | undefined>();
  const [publishedFilter, setPublishedFilter] = useState<string | undefined>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ArticleRow | null>(null);
  const [form] = Form.useForm<ArticleFormValues>();
  const selectedKind = Form.useWatch("kind", form);
  const { mutateAsync: customMutate, isLoading: isMutating } = useCustomMutation();

  const { tableProps, tableQuery } = useTable<ArticleRow>({
    resource: "articles",
    syncWithLocation: false,
    queryOptions: {
      enabled: canReadArticles,
    },
    filters: {
      permanent: [
        ...(search.trim() ? [{ field: "search", operator: "contains" as const, value: search.trim() }] : []),
        ...(kindFilter ? [{ field: "kind", operator: "eq" as const, value: kindFilter }] : []),
        ...(publishedFilter ? [{ field: "published", operator: "eq" as const, value: publishedFilter }] : []),
      ],
    },
  });

  useEffect(() => {
    if (!canModerate || !canReadArticles) {
      if (!canModerate) setPendingCount(0);
      return;
    }
    let cancelled = false;
    axiosInstance
      .get<{ meta?: { total?: number } }>("/admin/blog-submissions", {
        params: { status: "pending", page: 1, limit: 1 },
      })
      .then(({ data }) => {
        if (!cancelled && typeof data?.meta?.total === "number") {
          setPendingCount(data.meta.total);
        }
      })
      .catch(() => {
        // Queue panel itself handles and displays fetch errors when opened.
      });
    return () => {
      cancelled = true;
    };
  }, [canModerate, canReadArticles]);

  const effectiveTab = !canReadArticles && canModerate ? "submissions" : activeTab;

  const openCreate = () => {
    setEditing(null);
    form.setFieldsValue({
      slug: "",
      title: "",
      summary: "",
      body: "",
      kind: "blog",
      published: false,
      featured: false,
      premium: false,
      audioUrl: "",
      projectSlug: "",
    });
    setModalOpen(true);
  };

  const openEdit = (row: ArticleRow) => {
    setEditing(row);
    form.setFieldsValue({
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      body: row.body,
      kind: row.kind,
      published: row.published,
      featured: row.featured,
      premium: row.premium,
      audioUrl: row.audioUrl ?? "",
      projectSlug: row.projectSlug ?? "",
    });
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editing) {
        await customMutate({
          url: `${apiUrl}/admin/articles/${editing.id}`,
          method: "patch",
          values: buildArticleUpdatePayload(editing, values, identity?.handle),
        });
        message.success(S.common.savedSuccess);
      } else {
        await customMutate({
          url: `${apiUrl}/admin/articles`,
          method: "post",
          values: buildArticleCreatePayload(values),
        });
        message.success(S.common.createdSuccess);
      }
      setModalOpen(false);
      void tableQuery.refetch();
    } catch (err) {
      message.error(extractErrorMessage(err));
    }
  };

  const quickToggle = async (
    row: ArticleRow,
    patch: Partial<Pick<ArticleRow, "published" | "featured" | "premium">>,
  ) => {
    if (row.kind === "blog" && patch.published === true) return;
    try {
      await customMutate({
        url: `${apiUrl}/admin/articles/${row.id}`,
        method: "patch",
        values: patch,
      });
      message.success(S.common.savedSuccess);
      void tableQuery.refetch();
    } catch (err) {
      message.error(extractErrorMessage(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await customMutate({
        url: `${apiUrl}/admin/articles/${id}`,
        method: "delete",
        values: {},
      });
      message.success(S.common.deletedSuccess);
      void tableQuery.refetch();
    } catch (err) {
      message.error(extractErrorMessage(err));
    }
  };

  const contentEditable = canEditBlogContentInPanel(editing, identity?.handle);
  const isBlogForm = (selectedKind ?? editing?.kind) === "blog";

  const articlesTable = (
    <>
      <div className="vh-toolbar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="جستجو در عنوان، خلاصه یا slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 280, maxWidth: "100%" }}
        />
        <Select
          allowClear
          placeholder="نوع محتوا"
          value={kindFilter}
          onChange={setKindFilter}
          style={{ width: 170 }}
          options={[
            { value: "blog", label: enumLabel("blog") },
            { value: "story", label: enumLabel("story") },
            { value: "idea", label: enumLabel("idea") },
            { value: "guide", label: enumLabel("guide") },
            { value: "podcast", label: enumLabel("podcast") },
          ]}
        />
        <Select
          allowClear
          placeholder="وضعیت انتشار"
          value={publishedFilter}
          onChange={setPublishedFilter}
          style={{ width: 160 }}
          options={[
            { value: "true", label: "منتشرشده" },
            { value: "false", label: "پیش‌نویس" },
          ]}
        />
      </div>

      <Table
        {...tableProps}
        rowKey="id"
        scroll={{ x: 920 }}
        columns={[
          {
            title: "عنوان",
            render: (_, row) => (
              <div>
                <strong dir="auto">{row.title}</strong>
                <div style={{ fontSize: 12, color: "var(--vh-ink-muted)" }} dir="ltr">
                  /{row.kind === "blog" ? "blog" : "stories"}/{row.slug}
                </div>
              </div>
            ),
          },
          {
            title: "نوع",
            width: 120,
            render: (_, row) => <Tag color="purple">{enumLabel(row.kind)}</Tag>,
          },
          {
            title: "نویسنده",
            width: 140,
            render: (_, row) => row.author?.name ?? "—",
          },
          {
            title: "منتشرشده",
            width: 100,
            render: (_, row) => {
              if (row.kind === "blog") {
                return (
                  <Tooltip
                    title={
                      row.published
                        ? "لغو انتشار بلاگ (انتشار مجدد فقط از صف بررسی انجام می‌شود)"
                        : "انتشار بلاگ فقط از طریق صف بررسی بلاگ‌ها انجام می‌شود"
                    }
                  >
                    <Switch
                      size="small"
                      checked={row.published}
                      disabled={!canUpdate || !row.published}
                      onChange={(checked) => {
                        if (!checked) void quickToggle(row, { published: false });
                      }}
                    />
                  </Tooltip>
                );
              }
              return (
                <Switch
                  size="small"
                  checked={row.published}
                  disabled={!canUpdate}
                  onChange={(checked) => void quickToggle(row, { published: checked })}
                />
              );
            },
          },
          {
            title: "ویژه",
            width: 90,
            render: (_, row) => (
              <Switch
                size="small"
                checked={row.featured}
                disabled={!canUpdate}
                onChange={(checked) => void quickToggle(row, { featured: checked })}
              />
            ),
          },
          {
            title: "پلاس",
            width: 90,
            render: (_, row) => (
              <Switch
                size="small"
                checked={row.premium}
                disabled={!canUpdate}
                onChange={(checked) => void quickToggle(row, { premium: checked })}
              />
            ),
          },
          {
            title: S.common.updatedAt,
            width: 120,
            render: (_, row) => formatJalali(row.updatedAt),
          },
          {
            title: S.common.actions,
            width: 130,
            render: (_, row) => (
              <Space size="small" wrap>
                {canUpdate && (
                  <ContentCoverButton
                    kind="articles"
                    id={row.id}
                    hasCover={Boolean(row.cover)}
                    onChange={() => void tableQuery.refetch()}
                  />
                )}
                {canUpdate && (
                  <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)} />
                )}
                {canDelete && (
                  <Popconfirm title={S.common.confirmDelete} onConfirm={() => void handleDelete(row.id)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
    </>
  );

  return (
    <div className="vh-page">
      <AdminPageHeader
        title={S.nav.articles}
        subtitle="مدیریت پست‌های بلاگ، داستان‌ها، گزارش‌های ایده، راهنماها، پادکست‌ها و صف بررسی بلاگ‌های اعضا"
        extra={
          <Space>
            {canReadArticles && effectiveTab === "articles" && (
              <Button icon={<ReloadOutlined />} onClick={() => void tableQuery.refetch()}>
                {S.common.refresh}
              </Button>
            )}
            {canCreate && canReadArticles && (
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                مقاله یا پست بلاگ جدید
              </Button>
            )}
          </Space>
        }
      />

      <Card>
        {canReadArticles && canModerate ? (
          <Tabs
            activeKey={effectiveTab}
            onChange={(key) => setActiveTab(key as "articles" | "submissions")}
            items={[
              {
                key: "articles",
                label: "فهرست مقالات و بلاگ‌ها",
                children: articlesTable,
              },
              {
                key: "submissions",
                label: (
                  <Space size={6}>
                    <span>صف بررسی بلاگ‌ها</span>
                    <Badge count={pendingCount} size="small" />
                  </Space>
                ),
                children: (
                  <BlogSubmissionsPanel
                    onApproved={() => void tableQuery.refetch()}
                    onPendingTotalChange={setPendingCount}
                  />
                ),
              },
            ]}
          />
        ) : canModerate ? (
          <BlogSubmissionsPanel onPendingTotalChange={setPendingCount} />
        ) : (
          articlesTable
        )}
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? `ویرایش: ${editing.title}` : "ایجاد مقاله یا پست بلاگ جدید"}
        onCancel={() => setModalOpen(false)}
        onOk={() => void handleSubmit()}
        confirmLoading={isMutating}
        okText={S.common.save}
        cancelText={S.common.cancel}
        width="min(740px, calc(100vw - 24px))"
      >
        <Form form={form} layout="vertical">
          {editing && !contentEditable && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              message="محتوای بلاگ منتشرشده یا بلاگ سایر نویسندگان از این فرم ویرایش نمی‌شود؛ فقط تنظیمات مدیریتی (ویژه، پلاس و فایل صوتی) قابل تغییر است. انتشار نسخهٔ جدید فقط از طریق صف بررسی انجام می‌شود."
            />
          )}
          {isBlogForm && contentEditable && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              message="پیش‌نویس‌های بلاگ به‌صورت خصوصی ذخیره می‌شوند و انتشار آن‌ها از طریق صف بررسی بلاگ‌ها (یا انتشار مستقیم از MCP توسط ادمین مجاز) انجام می‌شود."
            />
          )}

          <Space style={{ display: "flex", width: "100%" }} align="start" wrap>
            <Form.Item
              name="title"
              label="عنوان"
              rules={contentEditable ? [{ required: true }] : undefined}
              style={{ flex: 2, minWidth: 200 }}
            >
              <Input disabled={!contentEditable} dir="auto" />
            </Form.Item>
            <Form.Item
              name="slug"
              label="نشانی (slug)"
              rules={
                contentEditable
                  ? [{ required: true, pattern: /^[a-z0-9-]{2,100}$/, message: "فقط حروف کوچک انگلیسی، عدد و خط تیره" }]
                  : undefined
              }
              style={{ flex: 1, minWidth: 160 }}
            >
              <Input dir="ltr" placeholder="my-blog-post" disabled={!contentEditable} />
            </Form.Item>
            <Form.Item
              name="kind"
              label="نوع"
              rules={contentEditable ? [{ required: true }] : undefined}
              style={{ width: 150 }}
            >
              <Select
                disabled={!contentEditable}
                options={[
                  { value: "blog", label: enumLabel("blog") },
                  { value: "story", label: enumLabel("story") },
                  { value: "idea", label: enumLabel("idea") },
                  { value: "guide", label: enumLabel("guide") },
                  { value: "podcast", label: enumLabel("podcast") },
                ]}
              />
            </Form.Item>
          </Space>

          <Form.Item
            name="summary"
            label="خلاصه"
            rules={contentEditable ? [{ required: true, min: 8 }] : undefined}
          >
            <Input.TextArea rows={2} disabled={!contentEditable} dir="auto" />
          </Form.Item>
          <Form.Item
            name="body"
            label="متن کامل"
            rules={contentEditable ? [{ required: true, min: 2 }] : undefined}
          >
            <Input.TextArea rows={7} disabled={!contentEditable} dir="auto" />
          </Form.Item>

          <Space style={{ display: "flex", width: "100%" }} wrap>
            <Form.Item name="projectSlug" label="slug پروژه مرتبط (اختیاری)" style={{ flex: 1, minWidth: 200 }}>
              <Input dir="ltr" placeholder="hamnevesht" disabled={!contentEditable} />
            </Form.Item>
            <Form.Item name="audioUrl" label="لینک فایل صوتی پادکست (اختیاری)" style={{ flex: 1, minWidth: 200 }}>
              <Input dir="ltr" placeholder="https://..." />
            </Form.Item>
          </Space>

          <Space size="large" wrap>
            {!isBlogForm && (
              <Form.Item name="published" label="منتشرشده" valuePropName="checked">
                <Switch />
              </Form.Item>
            )}
            <Form.Item name="featured" label="ویژه" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="premium" label="مخصوص پلاس" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
};
