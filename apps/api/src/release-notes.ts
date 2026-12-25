import { z } from "zod";

const REPOSITORY = "https://github.com/vhouse-community/vhouse";
const MAX_CHANGES = 8;
const icons = { feature: "✨", fix: "🐞", improvement: "⚡" } as const;
type ChangeType = keyof typeof icons;

const changeSchema = z.object({
  commit: z.string(),
  type: z.enum(["feature", "fix", "improvement"]),
  title: z.string(),
  description: z.string(),
  people: z.array(z.string()),
});
export const releaseChanges = z.array(changeSchema);
export type ReleaseChange = z.infer<typeof changeSchema>;

const internalPrefix = /^(chore|ci|docs|test|tests|build|refactor|style)(\([^)]*\))?!?:/i;

function changeType(subject: string): ChangeType {
  if (/^fix/i.test(subject)) return "fix";
  return /^(feat|add)/i.test(subject) ? "feature" : "improvement";
}

/** The commit author and human co-authors. AI assistants and bots are left out. */
function people(author: string, body: string) {
  const coAuthors = [...body.matchAll(/^co-authored-by:\s*([^<\n]+?)\s*<([^>\n]*)>/gim)]
    .filter(([, name, email]) => !/@anthropic\.com$/i.test(email) && !/\[bot\]/i.test(name + email))
    .map(([, name]) => name);
  return [...new Set([author.trim(), ...coAuthors])];
}

/**
 * Read `git log --format=%H%x1f%an%x1f%B%x1e`.
 *
 * A commit describes itself with one or more lines such as
 * `Telegram: feature | عنوان | توضیح کوتاه`, or stays out with `Telegram: skip`.
 * Without a line, the commit subject is used unless its prefix marks internal work.
 */
export function parseReleaseLog(log: string): ReleaseChange[] {
  return log.split("\x1e").flatMap((record) => {
    const [commit, author, message] = record.trim().split("\x1f");
    if (!commit || !author || !message) return [];
    const subject = message.split("\n")[0].trim();
    const base = { commit, people: people(author, message) };
    const lines = [...message.matchAll(/^telegram:[ \t]*(.+)$/gim)].map(([, line]) => line.trim());
    if (lines.some((line) => /^skip$/i.test(line))) return [];
    if (lines.length) {
      return lines.map((line) => {
        const parts = line.split("|").map((part) => part.trim());
        const known = parts[0].toLowerCase() in icons;
        const type = known ? parts.shift()!.toLowerCase() as ChangeType : changeType(subject);
        return { ...base, type, title: parts[0] || subject, description: parts.slice(1).join(" ") };
      });
    }
    if (internalPrefix.test(subject)) return [];
    const title = subject.replace(/^\w+(\([^)]*\))?!?:\s*/, "").replace(/\s*\(#\d+\)$/, "");
    return [{ ...base, type: changeType(subject), title, description: "" }];
  });
}

interface MessageTools {
  clip(value: string, limit: number): string;
  escapeHtml(value: string): string;
}

export function formatReleaseMessage(
  release: { id: string; previousId: string | null; createdAt: Date }, changes: ReleaseChange[], { clip, escapeHtml }: MessageTools,
) {
  const persian = (value: number) => value.toLocaleString("fa-IR");
  const shown = changes.slice(0, MAX_CHANGES);
  const date = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran",
  }).formatToParts(release.createdAt);
  const part = (type: string) => date.find((item) => item.type === type)?.value ?? "";
  const commits = new Set(changes.map(({ commit }) => commit));
  const url = commits.size > 1 && release.previousId
    ? `${REPOSITORY}/compare/${release.previousId}...${release.id}`
    : `${REPOSITORY}/commit/${changes[0].commit}`;
  return [
    `🚀 <b>وی‌هاوس آپدیت شد</b>${changes.length > 1 ? ` · ${persian(changes.length)} تغییر` : ""}`,
    ...shown.map((change) => [
      `${icons[change.type]} <b>${escapeHtml(clip(change.title, 100))}</b>`,
      escapeHtml(clip(change.description, 140)),
      `👤 ${escapeHtml(clip(change.people.join("، "), 80))}`,
    ].filter(Boolean).join("\n")),
    changes.length > shown.length ? `و ${persian(changes.length - shown.length)} تغییر دیگر` : "",
    `🗓 ${part("day")} ${part("month")} ${part("year")} · 🔗 <a href="${url}">جزئیات</a>`,
  ].filter(Boolean).join("\n\n");
}
