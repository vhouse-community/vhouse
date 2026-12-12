const tehranDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const oneDay = 86_400_000;

function startOfWeek(instant: Date) {
  const calendarDay = new Date(`${tehranDate.format(instant)}T00:00:00Z`);
  return calendarDay.getTime() - ((calendarDay.getUTCDay() + 1) % 7) * oneDay;
}

export function isCurrentLaunchWeek(value: string, now = new Date()): boolean {
  const launch = new Date(value);
  return Number.isFinite(launch.getTime()) && launch <= now && startOfWeek(launch) === startOfWeek(now);
}

// Iran has no daylight saving time, so Tehran weeks are exactly seven days apart.
export function isPreviousLaunchWeek(value: string, now = new Date()): boolean {
  const launch = new Date(value);
  return Number.isFinite(launch.getTime()) && startOfWeek(launch) === startOfWeek(now) - 7 * oneDay;
}
