import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isCurrentLaunchWeek } from "../apps/web/lib/launch-week";

test("Tehran's Saturday begins at 20:30 UTC on Friday", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  assert.equal(isCurrentLaunchWeek("2026-11-27T20:29:59Z", now), false);
  assert.equal(isCurrentLaunchWeek("2026-11-27T20:30:00Z", now), true);
});

test("future and invalid dates stay out of the launch feed", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  assert.equal(isCurrentLaunchWeek("2026-11-30T10:00:00Z", now), false);
  assert.equal(isCurrentLaunchWeek("not a date", now), false);
});
