import { useState } from "react";
import { useApiUrl, useCustom, useCustomMutation, useGetIdentity } from "@refinedev/core";
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import {
  ApiOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { extractErrorMessage, formatJalali, S } from "../i18n/fa";
import { hasPermission, type AdminIdentity } from "../lib/adminAccess";

interface DeliveryRow {
  id: string;
  event: string;
  entityId: string;
  projectName: string;
  status: "queued" | "sending" | "sent" | "failed";
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface IntegrationRow {
  id: string;
  provider: string;
  name: string;
  target: string;
  enabled: boolean;
  hasToken: boolean;
  events: string[];
  topics: Record<string, number>;
  backfilledEvents: string[];
  counts: { queued: number; sending: number; sent: number; failed: number };
  deliveries: DeliveryRow[];
}

interface IntegrationFormValues {
  name: string;
  target: string;
  botToken: string;
  content: Record<string, { enabled?: boolean; topic?: number | null }>;
}

const eventLabels: Record<string, string> = {
  "project.created": "پروژه‌ها",
  "article.published": "بلاگ",
  "story.published": "داستان‌ها و راهنماها",
  "tool.published": "ابزارها",
  "setup.created": "ستاپ‌ها",
  "post.discussion": "گفتگوها",
  "post.help": "درخواست کمک",
  "post.update": "پیشرفت پروژه‌ها",
  "group.created": "گروه‌ها",
  "release.deployed": "آپدیت‌های وی‌هاوس",
};
const allEvents = Object.keys(eventLabels);

function contentValues(events: string[], topics: Record<string, number>): IntegrationFormValues["content"] {
  return Object.fromEntries(allEvents.map((event) => [event, { enabled: events.includes(event), topic: topics[event] ?? null }]));
}

const statusLabel: Record<DeliveryRow["status"], { text: string; color: string }> = {
  queued: { text: "در صف", color: "blue" },
  sending: { text: "در حال ارسال", color: "processing" },
  sent: { text: "ارسال شد", color: "green" },
  failed: { text: "ناموفق", color: "red" },
};

export const IntegrationsPage = () => {
  const { message } = App.useApp();
  const apiUrl = useApiUrl();
  const { data: identity } = useGetIdentity<AdminIdentity>();
  const canManage = hasPermission(identity, "integrations.manage");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<IntegrationRow | null>(null);
  const [form] = Form.useForm<IntegrationFormValues>();
  const { mutateAsync: customMutate, isLoading: isMutating } = useCustomMutation();
  const integrationsQuery = useCustom<{ data: IntegrationRow[] }>({
    url: `${apiUrl}/admin/integrations`,
    method: "get",
  });
  const integrations = integrationsQuery.data?.data?.data ?? [];

  const refresh = () => void integrationsQuery.refetch();
  const endpoint = (path: string) => `${apiUrl}/admin/integrations${path}`;

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ content: contentValues(allEvents, {}) });
    setModalOpen(true);
  };

  const openEdit = (row: IntegrationRow) => {
    setEditing(row);
    form.resetFields();
    form.setFieldsValue({ name: row.name, target: row.target, botToken: "", content: contentValues(row.events, row.topics) });
    setModalOpen(true);
  };

  const saveIntegration = async () => {
    let values: IntegrationFormValues;
    try {
      values = await form.validateFields();
    } catch {
      // Form.Item displays validation errors next to the affected input.
      return;
    }
    const events = allEvents.filter((event) => values.content[event]?.enabled);
    if (!events.length) {
      message.error("حداقل یک نوع محتوا را روشن کنید.");
      return;
    }
    const topics = Object.fromEntries(allEvents.flatMap((event) => {
      const topic = values.content[event]?.topic;
      // Topic IDs belong to one group, so IDs left over from the previous group are dropped.
      const stale = editing && values.target.trim() !== editing.target && topic === editing.topics[event];
      return topic && !stale ? [[event, topic]] : [];
    }));
    const botToken = values.botToken?.trim();
    const payload = { name: values.name.trim(), target: values.target.trim(), events, topics, ...(botToken ? { botToken } : {}) };
    try {
      await customMutate(editing
        ? { url: endpoint(`/telegram/${editing.id}`), method: "patch", values: payload }
        : { url: endpoint("/telegram"), method: "post", values: payload });
      message.success(editing ? "تنظیمات گروه ذخیره شد." : "گروه ثبت شد. حالا ارسال خودکار را روشن کنید.");
      form.resetFields(["botToken"]);
      setModalOpen(false);
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
    refresh();
  };

  const toggleIntegration = async (row: IntegrationRow, enabled: boolean) => {
    try {
      await customMutate({
        url: endpoint(`/telegram/${row.id}`),
        method: "patch",
        values: { enabled },
      });
      message.success(enabled ? "ارسال به گروه فعال شد. از این به بعد محتوای جدید ارسال می‌شود." : "ارسال خودکار به این گروه متوقف شد.");
      refresh();
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
  };

  const verifyIntegration = async (row: IntegrationRow) => {
    try {
      const response = await customMutate({
        url: endpoint(`/telegram/${row.id}/verify`),
        method: "post",
        values: {},
      });
      message.success(`اتصال تایید شد: ${response.data?.chat ?? row.target}`);
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
  };

  const createTopics = async (row: IntegrationRow) => {
    try {
      const response = await customMutate({ url: endpoint(`/telegram/${row.id}/topics`), method: "post", values: {} });
      message.success(`${response.data?.created ?? 0} تاپیک در گروه ساخته شد.`);
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
    refresh();
  };

  const backfill = async (row: IntegrationRow) => {
    try {
      const response = await customMutate({ url: endpoint(`/telegram/${row.id}/backfill`), method: "post", values: {} });
      message.success(`${response.data?.queued ?? 0} مورد قبلی به صف ارسال اضافه شد.`);
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
    refresh();
  };

  const refreshSent = async (row: IntegrationRow) => {
    try {
      const response = await customMutate({ url: endpoint(`/telegram/${row.id}/refresh-sent`), method: "post", values: {} });
      message.success(`${response.data?.queued ?? 0} پیام برای ویرایش در صف قرار گرفت.`);
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
    refresh();
  };

  const retryFailed = async (row: IntegrationRow) => {
    try {
      const response = await customMutate({
        url: endpoint(`/telegram/${row.id}/retry-failed`),
        method: "post",
        values: {},
      });
      message.success(`${response.data?.queued ?? 0} ارسال ناموفق دوباره در صف قرار گرفت.`);
      refresh();
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
  };

  const removeIntegration = async (row: IntegrationRow) => {
    try {
      await customMutate({ url: endpoint(`/telegram/${row.id}`), method: "delete", values: {} });
      message.success("اتصال گروه حذف شد.");
      refresh();
    } catch (error) {
      message.error(extractErrorMessage(error));
    }
  };

  return (
    <div className="vh-page">
      <AdminPageHeader
        title={S.nav.integrations}
        subtitle="ارسال خلاصهٔ محتوای جدید به تاپیک‌های گروه تلگرام"
        extra={(
          <Space>
            <Button icon={<ReloadOutlined />} onClick={refresh}>{S.common.refresh}</Button>
            {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>ثبت گروه تلگرام</Button>}
          </Space>
        )}
      />

      <Alert
        type="info"
        showIcon
        icon={<ApiOutlined />}
        message="قابلیت Topics گروه را روشن کنید و ربات را با اجازهٔ Manage Topics ادمین گروه کنید."
        description="هر نوع محتوا به تاپیک خودش می‌رود. شناسهٔ تاپیکی را که خالی بماند، ربات خودش می‌سازد. تاپیک‌ها برای اعضا بسته می‌شوند تا گفتگو در General بماند. توکن ربات رمزگذاری‌شده ذخیره می‌شود."
        style={{ marginBottom: 16 }}
      />

      {!integrations.length && !integrationsQuery.isLoading ? (
        <Card>
          <Typography.Paragraph>هنوز گروهی ثبت نشده است. گروه را ثبت کنید و ارسال خودکار را روشن کنید. محتوای قبلی فقط وقتی ارسال می‌شود که خودتان دکمه‌اش را بزنید.</Typography.Paragraph>
          {canManage && <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>ثبت گروه تلگرام</Button>}
        </Card>
      ) : (
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          {integrations.map((row) => (
            <Card
              key={row.id}
              loading={integrationsQuery.isLoading}
              title={(
                <Space wrap>
                  <Typography.Text strong>{row.name}</Typography.Text>
                  <Tag color={row.enabled ? "green" : "default"}>{row.enabled ? "فعال" : "خاموش"}</Tag>
                  <Tag>{row.provider === "telegram" ? "Telegram" : row.provider}</Tag>
                </Space>
              )}
              extra={canManage ? (
                <Space wrap>
                  <Typography.Text>{row.enabled ? "ارسال خودکار" : "ارسال متوقف است"}</Typography.Text>
                  <Switch checked={row.enabled} loading={isMutating} onChange={(value) => void toggleIntegration(row, value)} />
                </Space>
              ) : null}
            >
              <Descriptions size="small" column={{ xs: 1, sm: 2, md: 3 }}>
                <Descriptions.Item label="مقصد"><span dir="ltr">{row.target}</span></Descriptions.Item>
                <Descriptions.Item label="توکن">{row.hasToken ? "ثبت شده و رمزگذاری‌شده" : "ثبت نشده"}</Descriptions.Item>
              </Descriptions>
              <Space wrap style={{ marginTop: 8 }}>
                {row.events.map((event) => (
                  <Tag key={event} color={row.topics[event] ? "blue" : "orange"}>
                    {eventLabels[event] ?? event}: {row.topics[event] ? <span dir="ltr">#{row.topics[event]}</span> : "بدون تاپیک"}
                  </Tag>
                ))}
              </Space>

              <Row gutter={[12, 12]} style={{ marginBlock: 12 }}>
                <Col xs={12} sm={6}><Statistic title="در صف" value={row.counts.queued} /></Col>
                <Col xs={12} sm={6}><Statistic title="در حال ارسال" value={row.counts.sending} /></Col>
                <Col xs={12} sm={6}><Statistic title="ارسال‌شده" value={row.counts.sent} /></Col>
                <Col xs={12} sm={6}><Statistic title="ناموفق" value={row.counts.failed} valueStyle={row.counts.failed ? { color: "#cf1322" } : undefined} /></Col>
              </Row>

              <Space wrap style={{ marginBottom: 12 }}>
                <Button icon={<CheckCircleOutlined />} loading={isMutating} onClick={() => void verifyIntegration(row)}>بررسی دسترسی ربات</Button>
                {canManage && <Button icon={<EditOutlined />} onClick={() => openEdit(row)}>ویرایش تنظیمات</Button>}
                {canManage && row.events.some((event) => !row.topics[event]) && (
                  <Button icon={<PlusOutlined />} loading={isMutating} onClick={() => void createTopics(row)}>ساخت تاپیک‌های خالی</Button>
                )}
                {canManage && row.enabled && row.events.some((event) => !row.backfilledEvents.includes(event)) && (
                  <Popconfirm
                    title="محتوای قبلی یک بار به گروه ارسال شود؟"
                    description={`شامل: ${row.events.filter((event) => !row.backfilledEvents.includes(event)).map((event) => eventLabels[event] ?? event).join("، ")}. بعد از آن فقط محتوای جدید ارسال می‌شود.`}
                    onConfirm={() => void backfill(row)}
                  >
                    <Button icon={<HistoryOutlined />} loading={isMutating}>ارسال محتوای قبلی (فقط یک‌بار)</Button>
                  </Popconfirm>
                )}
                {canManage && row.enabled && row.counts.sent > 0 && (
                  <Popconfirm
                    title="پیام‌های ارسال‌شده ویرایش شوند؟"
                    description="متن و عکس هر پیام با وضعیت فعلی سایت یکی می‌شود. پیام تازه‌ای ارسال نمی‌شود."
                    onConfirm={() => void refreshSent(row)}
                  >
                    <Button icon={<ReloadOutlined />} loading={isMutating}>به‌روزرسانی پیام‌های قبلی</Button>
                  </Popconfirm>
                )}
                {canManage && row.counts.failed > 0 && <Button onClick={() => void retryFailed(row)}>تلاش دوباره ناموفق‌ها</Button>}
                {canManage && (
                  <Popconfirm title="این اتصال و گزارش ارسال‌هایش حذف شود؟" onConfirm={() => void removeIntegration(row)}>
                    <Button danger icon={<DeleteOutlined />}>حذف گروه</Button>
                  </Popconfirm>
                )}
              </Space>

              <Table<DeliveryRow>
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={row.deliveries}
                locale={{ emptyText: "هنوز ارسالی ثبت نشده است." }}
                columns={[
                  { title: "محتوا", dataIndex: "projectName", ellipsis: true },
                  { title: "رویداد", dataIndex: "event", render: (event: string) => eventLabels[event] ?? event },
                  {
                    title: "وضعیت",
                    dataIndex: "status",
                    width: 130,
                    render: (status: DeliveryRow["status"]) => <Tag color={statusLabel[status]?.color}>{statusLabel[status]?.text ?? status}</Tag>,
                  },
                  { title: "تلاش", dataIndex: "attempts", width: 80 },
                  { title: "آخرین خطا", dataIndex: "lastError", ellipsis: true, render: (value: string | null) => value || "—" },
                  { title: "زمان", dataIndex: "sentAt", width: 150, render: (value: string | null, item: DeliveryRow) => formatJalali(value ?? item.createdAt, true) },
                ]}
              />
            </Card>
          ))}
        </Space>
      )}

      <Modal
        title={editing ? "ویرایش گروه تلگرام" : "ثبت گروه تلگرام"}
        open={modalOpen}
        onCancel={() => {
          form.resetFields(["botToken"]);
          setModalOpen(false);
        }}
        onOk={() => void saveIntegration()}
        okText={editing ? "ذخیره" : "ثبت گروه"}
        cancelText={S.common.cancel}
        confirmLoading={isMutating}
        forceRender
      >
        <Form<IntegrationFormValues> form={form} layout="vertical">
          <Form.Item name="name" label="نام داخلی اتصال" rules={[{ required: true, whitespace: true, min: 2, max: 80 }]}>
            <Input placeholder="گروه وی‌هاوس" />
          </Form.Item>
          <Form.Item name="target" label="شناسه گروه" rules={[{ required: true }, { pattern: /^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/, message: "شناسه عددی یا @username وارد کنید." }]}>
            <Input dir="ltr" placeholder="-1001234567890 یا @vhousegroup" />
          </Form.Item>
          <Form.Item label="محتوا و شناسهٔ تاپیک" extra="شناسهٔ خالی یعنی ربات خودش تاپیک را بسازد. با تغییر گروه، شناسه‌های قبلی کنار گذاشته می‌شوند." style={{ marginBottom: 16 }}>
            {allEvents.map((event) => (
              <Row key={event} align="middle" gutter={12} style={{ marginBottom: 8 }}>
                <Col flex="56px">
                  <Form.Item name={["content", event, "enabled"]} valuePropName="checked" noStyle>
                    <Switch size="small" aria-label={eventLabels[event]} />
                  </Form.Item>
                </Col>
                <Col flex="auto">{eventLabels[event]}</Col>
                <Col flex="170px">
                  <Form.Item name={["content", event, "topic"]} noStyle>
                    <InputNumber
                      min={1} max={2147483647} precision={0} controls={false} dir="ltr" style={{ width: "100%" }}
                      placeholder="خودکار" aria-label={`شناسهٔ تاپیک ${eventLabels[event]}`}
                    />
                  </Form.Item>
                </Col>
              </Row>
            ))}
          </Form.Item>
          <Form.Item
            name="botToken"
            label="توکن تازه ربات"
            rules={editing ? [{ min: 20, message: "توکن واردشده کوتاه است." }] : [{ required: true, min: 20, message: "توکن ربات را وارد کنید." }]}
            extra={editing ? "برای نگه‌داشتن توکن فعلی این قسمت را خالی بگذارید." : "توکن ربات را از BotFather دریافت کنید."}
          >
            <Input.Password dir="ltr" autoComplete="new-password" placeholder={editing ? "توکن فعلی تغییر نمی‌کند" : "توکن BotFather"} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
