import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import type { Request, Response } from "express";
import { Database } from "./database";
import { cookieOptions, newToken, readToken, visitorCookie, visitorDuration } from "./identity";
import { cupRound } from "./vibe-campaign";

/**
 * Cup votes are money, so they get more checks than ordinary votes.
 *
 * Strong evidence (one browser, one mailbox, a throwaway mailbox) holds a vote until a person
 * decides. Weak evidence (a shared network, a new account) is only shown to that person: in Iran
 * many honest voters share one mobile or VPN address.
 */
export type HoldReason = "owner_device" | "same_device" | "owner_email" | "same_email" | "disposable_email";
export type Signal = "owner_network" | "shared_network" | "new_account" | "only_vote" | "burst";

const day = 86_400_000;
const evidenceDays = 30;
const burstWindow = 5 * 60_000;
const burstSize = 6;
const networkSize = 3;

const disposable = new Set([
  "10minutemail.com", "dispostable.com", "emailondeck.com", "fakeinbox.com", "getnada.com", "grr.la",
  "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "maildrop.cc", "mailinator.com",
  "mailnesia.com", "mintemail.com", "mohmal.com", "sharklasers.com", "temp-mail.org", "tempmail.com",
  "tempmailo.com", "throwawaymail.com", "trashmail.com", "yopmail.com", "yopmail.fr", "yopmail.net",
]);

/** Aliases such as a.b+cup@gmail.com and ab@gmail.com reach one mailbox. */
export function mailbox(email: string) {
  const [local, host = ""] = email.trim().toLowerCase().split(/@(?=[^@]*$)/);
  const domain = host === "googlemail.com" ? "gmail.com" : host;
  const name = local.split("+")[0];
  return `${domain === "gmail.com" ? name.replaceAll(".", "") : name}@${domain}`;
}

export function isDisposable(email: string) {
  const parts = email.toLowerCase().split("@").pop()!.split(".");
  return parts.some((_, index) => disposable.has(parts.slice(index).join(".")));
}

/** A public address, or the /64 a home gets with IPv6. Private addresses say nothing about a voter. */
export function publicNetwork(ip: string | undefined) {
  const address = (ip ?? "").replace(/^::ffff:(?=\d+\.)/i, "").split("%")[0].toLowerCase();
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    const local = a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) ||
      (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
    return local ? null : address;
  }
  if (isIP(address) !== 6 || address === "::" || address === "::1" || /^f[cd]|^fe[89ab]/.test(address)) return null;
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map(group => Number.parseInt(group, 16).toString(16)).join(":") + "::/64";
}

/** Keyed and bound to one round, so stored values cannot be reversed or linked across cups. */
function fingerprint(kind: "device" | "network", round: string, value: string | null) {
  const secret = process.env.AUTH_CODE_PEPPER?.trim() || (process.env.NODE_ENV === "production" ? "" : "local-cup");
  return value && secret ? createHmac("sha256", secret).update(["cup", kind, round, value].join("\0")).digest("hex") : null;
}

type Ballot = { userId: string; device: string | null; user: { email: string } };

/** Votes must be oldest first: the first vote from a browser or mailbox stands, later ones wait. */
export function findHolds(team: { emails: string[]; devices: (string | null)[] }, votes: Ballot[]) {
  const holds = new Map<string, HoldReason>();
  const ownerDevices = new Set(team.devices.filter(Boolean));
  const ownerMail = new Set(team.emails.map(mailbox));
  const devices = new Set<string>();
  const mail = new Set<string>();
  for (const { userId, device, user } of votes) {
    const key = mailbox(user.email);
    const reason: HoldReason | undefined = device && ownerDevices.has(device) ? "owner_device" :
      ownerMail.has(key) ? "owner_email" :
      device && devices.has(device) ? "same_device" :
      mail.has(key) ? "same_email" :
      isDisposable(user.email) ? "disposable_email" : undefined;
    if (reason) holds.set(userId, reason);
    if (device) devices.add(device);
    mail.add(key);
  }
  return holds;
}

type Seen = {
  network: string | null; createdAt: Date;
  user: { createdAt: Date; _count: { vibeVotes: number; projects: number; posts: number } };
};

/** Hints for a person. None of these changes the count by itself. */
export function findSignals(vote: Seen, votes: Seen[], entry: { network: string | null; startsAt: Date }) {
  const signals: Signal[] = [];
  if (vote.network && vote.network === entry.network) signals.push("owner_network");
  if (vote.network && votes.filter(other => other.network === vote.network).length >= networkSize) signals.push("shared_network");
  if (vote.user.createdAt >= entry.startsAt) signals.push("new_account");
  const { vibeVotes, projects, posts } = vote.user._count;
  if (vibeVotes <= 1 && !projects && !posts) signals.push("only_vote");
  const at = vote.createdAt.getTime();
  if (votes.filter(other => Math.abs(other.createdAt.getTime() - at) <= burstWindow).length >= burstSize) signals.push("burst");
  return signals;
}

@Injectable()
export class VibeGuard implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VibeGuard.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(@Inject(Database) private readonly database: Database) {}

  async onApplicationBootstrap() {
    await this.forget();
    this.timer = setInterval(() => void this.forget(), day);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** What a request tells us about its sender. Reuses the visitor cookie from project views. */
  evidence(request: Request, response: Response, round: string) {
    let visitor = readToken(request.cookies?.[visitorCookie]);
    if (!visitor) {
      visitor = newToken();
      response.cookie(visitorCookie, visitor, { ...cookieOptions(), maxAge: visitorDuration });
    }
    return {
      device: fingerprint("device", round, visitor),
      network: fingerprint("network", round, publicNetwork(request.ip)),
    };
  }

  /**
   * Holds repeated votes on one entry. It runs after the vote is saved and looks at every vote,
   * so two votes sent at the same moment cannot both slip through.
   */
  async settle(entryId: string) {
    const entry = await this.database.vibeEntry.findUnique({
      where: { id: entryId },
      select: {
        round: true, ownerId: true, device: true, owner: { select: { email: true } },
        project: { select: { coOwners: { select: { id: true, email: true } } } },
        votes: {
          orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
          select: { userId: true, device: true, status: true, reviewed: true, user: { select: { email: true } } },
        },
      },
    });
    if (!entry) return;
    const { coOwners } = entry.project;
    const seen = await this.database.vibeVote.findMany({
      where: { userId: { in: [entry.ownerId, ...coOwners.map(({ id }) => id)] }, entry: { round: entry.round }, device: { not: null } },
      select: { device: true },
    });
    const holds = findHolds({
      emails: [entry.owner.email, ...coOwners.map(({ email }) => email)],
      devices: [entry.device, ...seen.map(({ device }) => device)],
    }, entry.votes);
    for (const { userId, status, reviewed } of entry.votes) {
      const reason = holds.get(userId);
      if (!reason || reviewed || status !== "counted") continue;
      await this.database.vibeVote.updateMany({
        where: { entryId, userId, reviewed: false, status: "counted" }, data: { status: "held", reason },
      });
    }
  }

  /** Browser and network codes are kept for appeals, then removed. */
  async forget(now = new Date()) {
    const cutoff = new Date(now.getTime() - evidenceDays * day);
    const data = { device: null, network: null };
    try {
      const saved = await this.database.vibeCampaign.findMany({ select: { round: true, endsAt: true } });
      // A round that never had saved dates follows the default ones.
      const first = cupRound();
      const rounds = saved.some(({ round }) => round === first.round) ? saved : [...saved, first];
      const round = { in: rounds.filter(({ endsAt }) => endsAt < cutoff).map(({ round }) => round) };
      await this.database.vibeVote.updateMany({ where: { entry: { round }, OR: [{ device: { not: null } }, { network: { not: null } }] }, data });
      await this.database.vibeEntry.updateMany({ where: { round, OR: [{ device: { not: null } }, { network: { not: null } }] }, data });
    } catch (error) {
      this.logger.error("Could not remove old cup evidence.", error instanceof Error ? error.stack : undefined);
    }
  }
}
