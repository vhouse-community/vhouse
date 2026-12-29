import { useState } from "react";
import dayjs from "dayjs";
import { Alert, Button, Card, Modal, Popconfirm, Select, Space, Switch, Tag, TimePicker, Typography } from "antd";
import { CalendarOutlined } from "@ant-design/icons";
import { S } from "../i18n/fa";
import { fromMoment, jalaliMonths, showMoment, toMoment, type CupMoment } from "../lib/cupDates";
import type { CupReview } from "../lib/cupReview";

const week = 7 * 86_400_000;
const number = (value: number) => value.toLocaleString("fa-IR", { useGrouping: false });
const days = Array.from({ length: 31 }, (_, index) => ({ value: index + 1, label: number(index + 1) }));
const months = jalaliMonths.map((label, index) => ({ value: index + 1, label }));

function MomentField({ label, value, onChange }: { label: string; value: CupMoment; onChange: (value: CupMoment) => void }) {
  const [thisYear] = useState(() => toMoment(new Date().toISOString()).year);
  const years = [...new Set([value.year, thisYear, thisYear + 1])].sort().map((year) => ({ value: year, label: number(year) }));
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
      <legend style={{ marginBottom: 6, fontSize: 14, fontWeight: 600 }}>{label}</legend>
      <Space wrap>
        <Select aria-label={`روز ${label}`} style={{ width: 72 }} value={value.day} options={days} onChange={(day) => onChange({ ...value, day })} />
        <Select aria-label={`ماه ${label}`} style={{ width: 120 }} value={value.month} options={months} onChange={(month) => onChange({ ...value, month })} />
        <Select aria-label={`سال ${label}`} style={{ width: 92 }} value={value.year} options={years} onChange={(year) => onChange({ ...value, year })} />
        <TimePicker aria-label={`ساعت ${label}`} format="HH:mm" allowClear={false} needConfirm={false} style={{ width: 110 }}
          value={dayjs(`2000-01-01T${value.time}`)} onChange={(time) => time && onChange({ ...value, time: time.format("HH:mm") })} />
      </Space>
    </fieldset>
  );
}

type Draft = { action: "dates" | "next"; start: CupMoment; end: CupMoment };

/** Dates of the round and whether the public site shows it. */
export function CupCampaignCard({ review, canChange, saving, onSave }: {
  review: CupReview; canChange: boolean; saving: boolean;
  /** Resolves to true once saved. */
  onSave: (values: Record<string, unknown>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Draft>();
  const { round, enabled, startsAt, endsAt, result } = review;
  const now = Date.parse(review.now);
  const [color, state] = !enabled ? ["default", "غیرفعال"] : now < Date.parse(startsAt) ? ["blue", "هنوز شروع نشده"]
    : now < Date.parse(endsAt) ? ["green", "در حال اجرا"] : ["orange", "تمام شده"];
  const settled = !!result && (!result.entryId || !!result.paidAt);
  const start = draft && fromMoment(draft.start);
  const end = draft && fromMoment(draft.end, true);
  const length = start && end ? Date.parse(end) - Date.parse(start) : 0;
  const problem = !draft ? "" : !start ? "تاریخ یا ساعت شروع درست نیست." : !end ? "تاریخ یا ساعت پایان درست نیست."
    : length < 3_600_000 ? "پایان باید حداقل یک ساعت بعد از شروع باشد." : "";
  const lasts = [[Math.floor(length / 86_400_000), "روز"], [Math.floor(length / 3_600_000) % 24, "ساعت"], [Math.floor(length / 60_000) % 60, "دقیقه"]]
    .filter(([value]) => value).map(([value, unit]) => `${number(value as number)} ${unit}`).join(" و ");

  function openNext() {
    const from = Math.max(now, Date.parse(endsAt));
    // The next midnight in Tehran, then one week.
    const midnight = fromMoment({ ...toMoment(new Date(from + 86_400_000).toISOString()), time: "00:00" })!;
    setDraft({ action: "next", start: toMoment(midnight), end: toMoment(new Date(Date.parse(midnight) + week).toISOString(), true) });
  }

  return (
    <Card title="کمپین" style={{ marginBottom: 16 }} extra={<Tag color={color}>{state}</Tag>}>
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        <Space wrap>
          <Popconfirm
            title={enabled ? "جام از سایت برداشته شود؟" : "جام در سایت دیده شود؟"}
            description={enabled ? "صفحهٔ جام، بنر و لینک‌هایش پنهان می‌شوند. پروژه‌ها و رأی‌ها پاک نمی‌شوند." : "صفحهٔ جام، بنر و لینک‌هایش برای همه نمایش داده می‌شوند."}
            okText={enabled ? "غیرفعال کن" : "فعال کن"}
            okButtonProps={{ danger: enabled }}
            cancelText={S.common.cancel}
            disabled={!canChange || saving}
            onConfirm={() => void onSave({ action: "show", round, enabled: !enabled })}
          >
            <Switch checked={enabled} disabled={!canChange} loading={saving} aria-label="نمایش جام در سایت" />
          </Popconfirm>
          <Typography.Text strong>{enabled ? "جام در سایت دیده می‌شود" : "جام از سایت برداشته شده"}</Typography.Text>
        </Space>
        <Typography.Text>از <strong>{showMoment(startsAt)}</strong> تا <strong>{showMoment(endsAt, true)}</strong> به وقت تهران</Typography.Text>
        {canChange && (
          <Space wrap>
            {!result && (
              <Button icon={<CalendarOutlined />} disabled={saving}
                onClick={() => setDraft({ action: "dates", start: toMoment(startsAt), end: toMoment(endsAt, true) })}>تغییر زمان</Button>
            )}
            {settled && <Button type="primary" icon={<CalendarOutlined />} disabled={saving} onClick={openNext}>شروع دور تازه</Button>}
            {result && !settled && <Typography.Text type="secondary">بعد از ثبت پرداخت جایزه می‌توانی دور تازه بسازی.</Typography.Text>}
          </Space>
        )}
      </Space>
      <Modal
        open={!!draft}
        title={draft?.action === "next" ? "شروع دور تازه" : "تغییر زمان جام"}
        okText={draft?.action === "next" ? "ساخت دور تازه" : S.common.save}
        cancelText={S.common.cancel}
        okButtonProps={{ disabled: !!problem, loading: saving }}
        onCancel={() => setDraft(undefined)}
        onOk={async () => { if (draft && await onSave({ action: draft.action, round, startsAt: start, endsAt: end })) setDraft(undefined); }}
      >
        {draft && (
          <Space direction="vertical" size="middle" style={{ width: "100%" }}>
            {draft.action === "next" && <Typography.Text>جدول از صفر شروع می‌شود و برندهٔ این دور دیگر در صفحهٔ جام دیده نمی‌شود. خروجی نتایج را قبلش بگیر.</Typography.Text>}
            <MomentField label="شروع" value={draft.start} onChange={(value) => setDraft({ ...draft, start: value })} />
            <MomentField label="پایان" value={draft.end} onChange={(value) => setDraft({ ...draft, end: value })} />
            {problem ? <Alert type="error" showIcon message={problem} /> : (
              <Alert type="info" showIcon message={`${lasts}، به وقت تهران`} description={<>{showMoment(start!)}<br />تا {showMoment(end!, true)}</>} />
            )}
          </Space>
        )}
      </Modal>
    </Card>
  );
}
