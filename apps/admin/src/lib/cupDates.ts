/** Persian calendar dates in Tehran time, for the cup dates form. Iran has had no summer time since 2022. */
export interface CupMoment {
  year: number;
  month: number;
  day: number;
  /** HH:mm */
  time: string;
}

export const jalaliMonths = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

const day = 86_400_000;
const offset = 3.5 * 3_600_000;
const calendar = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });
const readable = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Tehran",
});

function jalali(time: number) {
  const parts = calendar.formatToParts(time);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

const isMidnight = (time: number) => (time + offset) % day === 0;

/** A round that ends at midnight is shown as 23:59 of the day before, so nobody plans for the wrong day. */
const lastMinute = (time: number) => (isMidnight(time) ? time - 60_000 : time);

export function toMoment(iso: string, end = false): CupMoment {
  const time = Date.parse(iso);
  const local = (end ? lastMinute(time) : time) + offset;
  return { ...jalali(local), time: new Date(local).toISOString().slice(11, 16) };
}

/** The ISO time, or null when that day does not exist, such as 30 Esfand of a common year. */
export function fromMoment({ year, month, day: date, time }: CupMoment, end = false): string | null {
  const clock = /^(\d\d):(\d\d)$/.exec(time);
  if (!clock) return null;
  const passed = month <= 7 ? (month - 1) * 31 : 186 + (month - 7) * 30;
  // Nowruz falls on 20 to 22 March.
  const first = Date.UTC(year + 621, 2, 19) + (passed + date - 1) * day;
  for (let shift = 0; shift < 5; shift++) {
    const start = first + shift * day;
    const found = jalali(start);
    if (found.year !== year || found.month !== month || found.day !== date) continue;
    const at = start - offset + (Number(clock[1]) * 60 + Number(clock[2])) * 60_000;
    return new Date(end && time === "23:59" ? at + 60_000 : at).toISOString();
  }
  return null;
}

export const showMoment = (iso: string, end = false) => {
  const time = Date.parse(iso);
  const parts = Object.fromEntries(readable.formatToParts(end ? lastMinute(time) : time).map(({ type, value }) => [type, value]));
  return `${parts.weekday} ${parts.day} ${parts.month} ${parts.year}، ساعت ${parts.hour}:${parts.minute}`;
};
