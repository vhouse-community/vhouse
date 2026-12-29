import { describe, expect, it } from "vitest";
import { needsLook, standingsCsv, votesCsv, type CupEntry } from "../cupReview";

describe("needsLook", () => {
  it("puts held votes and votes with several hints first, until a person decides", () => {
    expect(needsLook({ status: "held", reviewed: false, signals: [] })).toBe(true);
    expect(needsLook({ status: "counted", reviewed: false, signals: ["new_account", "only_vote", "shared_network"] })).toBe(true);
    expect(needsLook({ status: "counted", reviewed: false, signals: ["new_account"] })).toBe(false);
    expect(needsLook({ status: "counted", reviewed: true, signals: ["a", "b", "c"] })).toBe(false);
  });
});

describe("CSV files", () => {
  const entry: CupEntry = {
    id: "e", enteredAt: "2026-12-27T08:00:00Z", disqualifiedAt: null, disqualifiedReason: null, eligible: true, counted: 1, held: 0, excluded: 0,
    project: { slug: "app", name: '=HYPERLINK("https://example.com")' }, owner: { name: "Ada", handle: "ada", createdAt: "" }, reviews: [],
    votes: [{ userId: "u", name: "رویا، \"مهر\"", handle: "roya", accountCreatedAt: "2026-12-27", createdAt: "2026-12-28", status: "held", reason: "same_device", reviewed: false, signals: ["new_account"] }],
  };
  it("never turns a member's text into a formula", () => {
    expect(standingsCsv({ entries: [entry] })).toContain(`"'=HYPERLINK(""https://example.com"")"`);
  });
  it("keeps commas and quotes inside one cell and opens as UTF-8", () => {
    const file = votesCsv({ entries: [entry] });
    expect(file.startsWith("\uFEFF")).toBe(true);
    expect(file).toContain('"رویا، ""مهر"""');
    expect(file).toContain('"مرورگر تکراری","حساب تازه"');
  });
  it("gives a removed project no rank", () => {
    expect(standingsCsv({ entries: [{ ...entry, disqualifiedAt: "2026-12-28", disqualifiedReason: "رأی خریده" }] }).split("\r\n")[1].startsWith('"",')).toBe(true);
  });
});
