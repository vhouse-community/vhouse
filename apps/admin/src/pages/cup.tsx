import { useState } from "react";
import { useApiUrl, useCustom, useCustomMutation, useGetIdentity } from "@refinedev/core";
import { Alert, App, Button, Card, Dropdown, Input, Modal, Popconfirm, Space, Table, Tag, Tooltip, Typography } from "antd";
import { CheckOutlined, DownloadOutlined, ReloadOutlined, StopOutlined, TrophyOutlined, UndoOutlined } from "@ant-design/icons";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { CupCampaignCard } from "../components/CupCampaignCard";
import { extractErrorMessage, S } from "../i18n/fa";
import { hasPermission, type AdminIdentity } from "../lib/adminAccess";
import { showMoment } from "../lib/cupDates";
import {
  needsLook, reasonLabels, signalLabels, standingsCsv, statusLabels, votesCsv,
  type CupEntry, type CupReview, type CupVote, type SnapshotKind,
} from "../lib/cupReview";
import { axiosInstance } from "../providers/axios";

const time = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });
const when = (value: string) => time.format(new Date(value));
const number = (value: number) => value.toLocaleString("fa-IR");
const actions: Record<string, string> = {
  vote_counted: "تأیید رأی", vote_excluded: "حذف رأی", entry_disqualified: "کنار گذاشتن پروژه", entry_restored: "برگرداندن پروژه",
  result_confirmed: "قطعی کردن نتیجه", result_reopened: "باز کردن نتیجه", prize_paid: "ثبت پرداخت", prize_unpaid: "لغو ثبت پرداخت",
  campaign_on: "فعال کردن جام", campaign_off: "غیرفعال کردن جام", dates_changed: "تغییر زمان", round_started: "شروع دور تازه",
};

const calendarDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const snapshots: Record<SnapshotKind, string> = { live: "همین لحظه", closed: "لحظهٔ پایان مهلت", confirmed: "نتیجهٔ قطعی" };

/** A decision that needs a written reason. */
type Pending = {
  title: string; help: string; ok: string; danger?: boolean;
  path: "votes" | "entries" | "result"; values: Record<string, unknown>; entryId?: string;
};

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CupPage = () => {
  const { message } = App.useApp();
  const apiUrl = useApiUrl();
  const { data: identity } = useGetIdentity<AdminIdentity>();
  const canDecide = hasPermission(identity, "reports.update");
  const { data, isLoading, isError, error, refetch, isFetching } = useCustom<CupReview>({ url: `${apiUrl}/admin/vibe`, method: "get" });
  const { mutateAsync } = useCustomMutation();
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState<Pending>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const review = data?.data;

  async function send(path: Pending["path"] | "campaign", values: object, entryId?: string) {
    setSaving(true);
    try {
      await mutateAsync({ url: `${apiUrl}/admin/vibe/${path}`, method: "post", values: { ...values, ...(entryId ? { entryId } : {}) } });
      message.success(S.common.savedSuccess);
      if (entryId) setSelected((current) => ({ ...current, [entryId]: [] }));
      setPending(undefined);
      setNote("");
      return true;
    } catch (err) {
      message.error(extractErrorMessage(err));
      return false;
    } finally {
      setSaving(false);
      // After a refusal the page is often out of date, so load it again either way.
      await refetch();
    }
  }

  async function save(kind: SnapshotKind, format: "standings" | "votes" | "json") {
    try {
      const { data: copy } = await axiosInstance.get<CupReview>(`/admin/vibe/export/${kind}`);
      const name = `vibe-cup-${copy.round}-${kind}`;
      if (format === "json") download(`${name}.json`, JSON.stringify(copy, null, 2), "application/json");
      else download(`${name}-${format}.csv`, format === "votes" ? votesCsv(copy) : standingsCsv(copy), "text/csv;charset=utf-8");
    } catch (err) {
      message.error(extractErrorMessage(err));
    }
  }

  const result = review?.result;
  const closed = !!review && Date.parse(review.now) >= Date.parse(review.endsAt);
  const leader = review?.entries.find((entry) => entry.id === review.leaderId);
  // Votes and entries are fixed once the result is confirmed.
  const canChange = canDecide && !result;
  const kinds: SnapshotKind[] = ["live", ...(review?.snapshots.map(({ kind }) => kind) ?? [])];

  const votes = (entry: CupEntry) => {
    const chosen = selected[entry.id] ?? [];
    return (
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {entry.reviews.length > 0 && (
          <div>
            <Typography.Text strong>تست‌هایی که سازنده انجام داده</Typography.Text>
            {entry.reviews.map((item) => (
              <Typography.Paragraph key={item.project} style={{ margin: "6px 0 0" }}>
                <Tag><bdi>{item.project}</bdi></Tag> <bdi>{item.body}</bdi>
              </Typography.Paragraph>
            ))}
          </div>
        )}
        {canChange && (
          <Space wrap>
            <Button size="small" icon={<CheckOutlined />} disabled={!chosen.length || saving}
              onClick={() => void send("votes", { userIds: chosen, status: "counted" }, entry.id)}>
              حساب شود
            </Button>
            <Button size="small" danger icon={<StopOutlined />} disabled={!chosen.length || saving}
              onClick={() => setPending({
                title: `حذف ${number(chosen.length)} رأی از شمارش`, ok: "حذف از شمارش", danger: true,
                help: "دلیل فقط در همین پنل می‌ماند و برای اعتراض به کار می‌آید.",
                path: "votes", values: { userIds: chosen, status: "excluded" }, entryId: entry.id,
              })}>
              حذف از شمارش
            </Button>
            {chosen.length > 0 && <Typography.Text type="secondary">{number(chosen.length)} رأی انتخاب شده</Typography.Text>}
          </Space>
        )}
        <Table<CupVote>
          size="small"
          rowKey="userId"
          dataSource={[...entry.votes].sort((a, b) => Number(needsLook(b)) - Number(needsLook(a)) || b.signals.length - a.signals.length)}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 720 }}
          locale={{ emptyText: "هنوز رأیی ثبت نشده" }}
          rowSelection={canChange ? {
            selectedRowKeys: chosen,
            onChange: (keys) => setSelected((current) => ({ ...current, [entry.id]: keys as string[] })),
          } : undefined}
          columns={[
            { title: "رأی‌دهنده", render: (_, row) => <><bdi>{row.name}</bdi> <Typography.Text type="secondary"><bdi>@{row.handle}</bdi></Typography.Text></> },
            { title: "وضعیت", width: 150, filters: Object.entries(statusLabels).map(([value, { text }]) => ({ value, text })),
              onFilter: (value, row) => row.status === value,
              render: (_, row) => <Space size={4}>
                <Tag color={statusLabels[row.status].color}>{statusLabels[row.status].text}</Tag>
                {row.reviewed && <Tooltip title="یک ادمین دربارهٔ این رأی تصمیم گرفته"><CheckOutlined /></Tooltip>}
              </Space> },
            { title: "نشانه‌ها", render: (_, row) => <Space size={4} wrap>
              {row.reason && <Tag color="volcano">{reasonLabels[row.reason] ?? row.reason}</Tag>}
              {row.signals.map((signal) => <Tag key={signal}>{signalLabels[signal] ?? signal}</Tag>)}
            </Space> },
            { title: "زمان رأی", width: 140, render: (_, row) => when(row.createdAt) },
            { title: "ساخت حساب", width: 140, render: (_, row) => when(row.accountCreatedAt) },
          ]}
        />
      </Space>
    );
  };

  return (
    <div className="vh-page">
      <AdminPageHeader
        title={S.nav.cup}
        subtitle="زمان و نمایش جام، بررسی رأی‌ها و اعلام برنده"
        extra={
          <Space wrap>
            <Dropdown
              disabled={!review?.entries.length}
              menu={{
                items: kinds.map((kind) => ({ key: kind, label: snapshots[kind], children: [
                  { key: `${kind}:standings`, label: "جدول (CSV)" },
                  { key: `${kind}:votes`, label: "رأی‌ها (CSV)" },
                  { key: `${kind}:json`, label: "نسخهٔ کامل (JSON)" },
                ] })),
                onClick: ({ key }) => {
                  const [kind, format] = key.split(":");
                  void save(kind as SnapshotKind, format as "standings" | "votes" | "json");
                },
              }}
            >
              <Button icon={<DownloadOutlined />}>خروجی نتایج</Button>
            </Dropdown>
            <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => void refetch()}>{S.common.refresh}</Button>
          </Space>
        }
      />
      {isError && <Alert type="error" showIcon message={extractErrorMessage(error)} style={{ marginBottom: 16 }} />}
      {review && <CupCampaignCard review={review} canChange={canDecide} saving={saving} onSave={(values) => send("campaign", values)} />}
      {review && (
        <div className="vh-stat-grid" style={{ marginBottom: 16 }}>
          {[
            ["پروژه‌ها", review.stats.entries, `${number(review.stats.qualified)} سازنده هر دو تست را انجام داده`],
            ["رأی معتبر", review.stats.votes, `از ${number(review.stats.voters)} رأی‌دهنده`],
            ["در انتظار تصمیم", review.stats.held, review.stats.held ? "تا تصمیم تو شمرده نمی‌شود" : "چیزی نمانده"],
            ["عضو تازه", review.stats.newPeople, `از ${number(review.stats.people)} شرکت‌کننده`],
          ].map(([label, value, hint]) => (
            <div className="vh-stat-card" key={label}>
              <div className="vh-stat-card__label"><span>{label}</span></div>
              <div className="vh-stat-card__value">{number(value as number)}</div>
              <div className="vh-stat-card__hint">{hint}</div>
            </div>
          ))}
        </div>
      )}
      {review && (
        <Card title="نتیجه" style={{ marginBottom: 16 }}>
          {result ? (
            <Space direction="vertical" size="middle">
              <Typography.Text strong style={{ fontSize: 18 }}>
                {result.name ? <><TrophyOutlined /> <bdi>{result.name}</bdi> · <bdi>@{result.handle}</bdi> · {number(result.votes)} رأی</> : "این دور برنده‌ای نداشت."}
              </Typography.Text>
              <Typography.Text type="secondary"><bdi>@{result.confirmedBy}</bdi> در {when(result.confirmedAt)} نتیجه را قطعی کرد.</Typography.Text>
              {result.email && <span>ایمیل برنده: <Typography.Text copyable>{result.email}</Typography.Text></span>}
              {result.paidAt && <Alert type="success" showIcon message={`جایزه در ${when(result.paidAt)} پرداخت شد.`} description={<bdi>{result.paidNote}</bdi>} />}
              {canDecide && (
                <Space wrap>
                  {result.entryId && !result.paidAt && (
                    <Button type="primary" disabled={saving} onClick={() => setPending({
                      title: "ثبت پرداخت جایزه", ok: "ثبت پرداخت", path: "result", values: { action: "paid" },
                      help: "روش پرداخت و شمارهٔ رسید را بنویس. شمارهٔ کارت، کیف پول یا مدرک شناسایی ننویس.",
                    })}>جایزه پرداخت شد</Button>
                  )}
                  {result.paidAt ? (
                    <Button disabled={saving} onClick={() => setPending({
                      title: "لغو ثبت پرداخت", ok: "لغو ثبت پرداخت", danger: true, path: "result", values: { action: "unpaid" },
                      help: "فقط اگر پرداخت را اشتباه ثبت کرده‌ای. دلیل در تصمیم‌ها می‌ماند.",
                    })}>لغو ثبت پرداخت</Button>
                  ) : (
                    <Button disabled={saving} onClick={() => setPending({
                      title: "باز کردن نتیجه", ok: "باز کردن نتیجه", danger: true, path: "result", values: { action: "reopen" },
                      help: "صفحهٔ جام دوباره «برندهٔ موقت» را نشان می‌دهد و می‌توانی رأی‌ها را عوض کنی.",
                    })}>باز کردن نتیجه</Button>
                  )}
                </Space>
              )}
            </Space>
          ) : !closed ? (
            <Typography.Text>مهلت تا {showMoment(review.endsAt, true)} است. بعد از آن می‌توانی برنده را قطعی کنی.</Typography.Text>
          ) : (
            <Space direction="vertical" size="middle">
              <Typography.Text strong style={{ fontSize: 18 }}>
                {leader ? <>برندهٔ موقت: <bdi>{leader.project.name}</bdi> · <bdi>@{leader.owner.handle}</bdi> · {number(leader.counted)} رأی</> : "هیچ پروژهٔ واجد شرایطی رأی ندارد."}
              </Typography.Text>
              {review.stats.held > 0 && <Alert type="warning" showIcon message={`اول تکلیف ${number(review.stats.held)} رأی در انتظار را روشن کن.`} />}
              {canDecide && (
                <Popconfirm
                  title={leader ? `${leader.project.name} برندهٔ قطعی شود؟` : "این دور بدون برنده تمام شود؟"}
                  description="نتیجه در صفحهٔ جام عمومی می‌شود."
                  okText="قطعی کن"
                  cancelText={S.common.cancel}
                  onConfirm={() => void send("result", { action: "confirm", entryId: review.leaderId })}
                >
                  <Button type="primary" icon={<TrophyOutlined />} disabled={saving || review.stats.held > 0}>
                    {leader ? "قطعی کردن برنده" : "پایان بدون برنده"}
                  </Button>
                </Popconfirm>
              )}
            </Space>
          )}
        </Card>
      )}
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="رأی «در انتظار بررسی» تا تصمیم تو شمرده نمی‌شود. نشانه‌های خاکستری فقط سرنخ‌اند؛ شبکهٔ مشترک در موبایل و VPN عادی است."
      />
      <Card>
        <Table<CupEntry>
          rowKey="id"
          loading={isLoading}
          dataSource={review?.entries}
          pagination={false}
          scroll={{ x: 860 }}
          locale={{ emptyText: "هنوز پروژه‌ای در این دور نیست" }}
          expandable={{ expandedRowRender: votes }}
          columns={[
            { title: "پروژه", render: (_, row, index) => <Space style={{ whiteSpace: "nowrap" }}>
              {index === 0 && row.id === (result ? result.entryId : review?.leaderId) && <Tooltip title={result ? "برنده" : "فعلاً برنده"}><TrophyOutlined /></Tooltip>}
              <span><bdi>{row.project.name}</bdi> <Typography.Text type="secondary"><bdi>@{row.owner.handle}</bdi></Typography.Text></span>
            </Space> },
            { title: "رأی معتبر", width: 90, render: (_, row) => <strong>{number(row.counted)}</strong> },
            { title: "در انتظار", width: 90, render: (_, row) => row.held ? <Tag color="orange">{number(row.held)}</Tag> : number(0) },
            { title: "حذف‌شده", width: 90, render: (_, row) => number(row.excluded) },
            { title: "شرط تست", width: 110, render: (_, row) => <Tag color={row.eligible ? "green" : undefined}>{number(row.reviews.length)} از ۲</Tag> },
            { title: "وضعیت", width: 130, render: (_, row) => row.disqualifiedAt
              ? <Tooltip title={row.disqualifiedReason}><Tag color="red">کنار گذاشته‌شده</Tag></Tooltip> : <Tag color="green">در رقابت</Tag> },
            ...(canChange ? [{ title: S.common.actions, width: 150, render: (_: unknown, row: CupEntry) => row.disqualifiedAt
              ? <Button size="small" icon={<UndoOutlined />} disabled={saving} onClick={() => void send("entries", { disqualified: false }, row.id)}>برگرداندن</Button>
              : <Button size="small" danger icon={<StopOutlined />} disabled={saving} onClick={() => setPending({
                title: `کنار گذاشتن ${row.project.name}`, ok: "کنار گذاشتن", danger: true,
                help: "پروژه از جدول جام پنهان می‌شود و سازنده همین دلیل را در صفحهٔ جام می‌بیند. صفحهٔ پروژه در سایت می‌ماند.",
                path: "entries", values: { disqualified: true }, entryId: row.id,
              })}>کنار گذاشتن</Button> }] : []),
          ]}
        />
      </Card>
      <Card title="روزبه‌روز" style={{ marginTop: 16 }}>
        <Table
          size="small"
          rowKey="day"
          dataSource={review?.stats.days}
          pagination={false}
          locale={{ emptyText: "هنوز فعالیتی ثبت نشده" }}
          columns={[
            { title: "روز", render: (_, row) => calendarDay.format(new Date(row.day)) },
            { title: "پروژهٔ تازه", render: (_, row) => number(row.entries) },
            { title: "رأی ثبت‌شده", render: (_, row) => number(row.votes) },
          ]}
        />
      </Card>
      <Card title="تصمیم‌ها" style={{ marginTop: 16 }}>
        <Table
          size="small"
          rowKey="id"
          dataSource={review?.decisions}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          scroll={{ x: 720 }}
          locale={{ emptyText: "هنوز تصمیمی ثبت نشده" }}
          columns={[
            { title: "تصمیم", width: 150, render: (_, row) => actions[row.action] ?? row.action },
            { title: "پروژه", render: (_, row) => <bdi>{row.project}</bdi> },
            { title: "رأی‌دهنده", render: (_, row) => row.voter ? <bdi>@{row.voter}</bdi> : "" },
            { title: "دلیل", render: (_, row) => <bdi>{row.note}</bdi> },
            { title: "ادمین", render: (_, row) => <bdi>@{row.admin}</bdi> },
            { title: "زمان", width: 140, render: (_, row) => when(row.createdAt) },
          ]}
        />
      </Card>
      <Modal
        open={!!pending}
        title={pending?.title}
        okText={pending?.ok}
        cancelText={S.common.cancel}
        okButtonProps={{ danger: pending?.danger, disabled: note.trim().length < 3, loading: saving }}
        onCancel={() => { setPending(undefined); setNote(""); }}
        onOk={() => pending && void send(pending.path, { ...pending.values, note }, pending.entryId)}
      >
        <Typography.Paragraph>{pending?.help}</Typography.Paragraph>
        <Input.TextArea aria-label="توضیح" placeholder="توضیح" value={note} maxLength={300} rows={3} onChange={(event) => setNote(event.target.value)} />
      </Modal>
    </div>
  );
};
