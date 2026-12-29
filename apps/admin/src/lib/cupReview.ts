export type VoteStatus = "counted" | "held" | "excluded";

export interface CupVote {
  userId: string;
  name: string;
  handle: string;
  accountCreatedAt: string;
  createdAt: string;
  status: VoteStatus;
  reason: string | null;
  reviewed: boolean;
  signals: string[];
}

export interface CupEntry {
  id: string;
  enteredAt: string;
  disqualifiedAt: string | null;
  disqualifiedReason: string | null;
  project: { slug: string; name: string };
  owner: { name: string; handle: string; createdAt: string };
  eligible: boolean;
  counted: number;
  held: number;
  excluded: number;
  reviews: { project: string; body: string }[];
  votes: CupVote[];
}

export interface CupResult {
  entryId: string | null;
  slug: string | null;
  name: string | null;
  handle: string | null;
  votes: number;
  confirmedAt: string;
  confirmedBy: string;
  paidAt: string | null;
  paidNote: string;
  /** Null when this admin may not see member emails. */
  email: string | null;
}

export type SnapshotKind = "live" | "closed" | "confirmed";

export interface CupReview {
  round: string;
  /** Whether the public site shows the cup. */
  enabled: boolean;
  startsAt: string;
  endsAt: string;
  now: string;
  leaderId: string | null;
  result: CupResult | null;
  snapshots: { kind: SnapshotKind; createdAt: string }[];
  stats: {
    entries: number; qualified: number; votes: number; held: number; voters: number; people: number; newPeople: number;
    days: { day: string; votes: number; entries: number }[];
  };
  entries: CupEntry[];
  decisions: { id: string; action: string; project: string; voter: string | null; note: string; admin: string; createdAt: string }[];
}

export const statusLabels: Record<VoteStatus, { text: string; color: string }> = {
  counted: { text: "معتبر", color: "green" },
  held: { text: "در انتظار بررسی", color: "orange" },
  excluded: { text: "حذف‌شده", color: "red" },
};

/** Strong evidence. These votes wait for a decision. */
export const reasonLabels: Record<string, string> = {
  owner_device: "مرورگر سازنده",
  same_device: "مرورگر تکراری",
  owner_email: "ایمیل سازنده",
  same_email: "ایمیل تکراری",
  disposable_email: "ایمیل یک‌بارمصرف",
};

/** Hints only. Honest voters can have any of them. */
export const signalLabels: Record<string, string> = {
  owner_network: "شبکهٔ سازنده",
  shared_network: "شبکهٔ مشترک",
  new_account: "حساب تازه",
  only_vote: "فقط همین رأی",
  burst: "رأی‌های پشت‌سرهم",
};

/** Held votes always need a person. Three hints together are worth a look too. */
export const needsLook = (vote: Pick<CupVote, "status" | "reviewed" | "signals">) =>
  !vote.reviewed && (vote.status === "held" || vote.signals.length >= 3);

/** Excel runs text that starts like a formula, and members choose their own names. */
const cell = (value: string | number) => {
  const text = typeof value === "number" ? String(value) : value.replace(/^(?=[\s]*[=+\-@])/, "'");
  return `"${text.replaceAll('"', '""')}"`;
};

const csv = (rows: (string | number)[][]) => "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");

type Exported = Pick<CupReview, "entries">;

export const standingsCsv = ({ entries }: Exported) => csv([
  ["رتبه", "پروژه", "نشانی", "سازنده", "رأی معتبر", "در انتظار", "حذف‌شده", "تست‌ها", "زمان ثبت", "دلیل کنار گذاشتن"],
  ...entries.map((entry, index) => [
    entry.disqualifiedAt ? "" : index + 1, entry.project.name, entry.project.slug, entry.owner.handle,
    entry.counted, entry.held, entry.excluded, entry.reviews.length, entry.enteredAt, entry.disqualifiedReason ?? "",
  ]),
]);

export const votesCsv = ({ entries }: Exported) => csv([
  ["پروژه", "رأی‌دهنده", "نام", "وضعیت", "دلیل", "نشانه‌ها", "زمان رأی", "ساخت حساب"],
  ...entries.flatMap((entry) => entry.votes.map((vote) => [
    entry.project.slug, vote.handle, vote.name, statusLabels[vote.status].text, vote.reason ? reasonLabels[vote.reason] ?? vote.reason : "",
    vote.signals.map((signal) => signalLabels[signal] ?? signal).join("، "), vote.createdAt, vote.accountCreatedAt,
  ])),
]);
