import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable, Logger,
  NotFoundException, OnApplicationBootstrap, OnModuleDestroy, Param, Post, Req,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Database, isConflict } from "./database";
import type { Prisma } from "./generated/prisma/client";
import { RbacService } from "./rbac";
import { tehranDay } from "./time";
import { read } from "./validation";
import { countedReviews, reviewPosts } from "./vibe";
import { currentCup } from "./vibe-campaign";
import { findSignals, VibeGuard } from "./vibe-guard";

const note = z.string().trim().max(300).default("");
const id = z.string().min(1).max(200);
const why = { error: "دلیل را بنویس." };
const voteDecision = z.object({
  entryId: id, userIds: z.array(id).min(1).max(200), status: z.enum(["counted", "excluded"]), note,
}).strict().refine(({ status, note }) => status === "counted" || note.length >= 3, why);
const entryDecision = z.object({ entryId: id, disqualified: z.boolean(), note }).strict()
  .refine(({ disqualified, note }) => !disqualified || note.length >= 3, why);
const resultDecision = z.discriminatedUnion("action", [
  // The admin confirms the winner they saw. Null means they saw that nobody qualified.
  z.object({ action: z.literal("confirm"), entryId: id.nullable() }).strict(),
  z.object({ action: z.literal("reopen"), note }).strict(),
  z.object({ action: z.literal("paid"), note }).strict(),
  z.object({ action: z.literal("unpaid"), note }).strict(),
]).refine(value => value.action === "confirm" || value.note.length >= 3, why);
const window = { startsAt: z.coerce.date(), endsAt: z.coerce.date() };
const campaignChange = z.discriminatedUnion("action", [
  z.object({ action: z.literal("show"), round: id, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("dates"), round: id, ...window }).strict(),
  z.object({ action: z.literal("next"), round: id, ...window }).strict(),
]);
const hour = 3_600_000;
const longest = 60 * 24 * hour;
const persianTime = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
const snapshotKind = z.enum(["live", "closed", "confirmed"]);

@Injectable()
export class VibeReview implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VibeReview.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(VibeGuard) private readonly guard: VibeGuard,
  ) {}

  async onApplicationBootstrap() {
    await this.keepClosing();
    this.timer = setInterval(() => void this.keepClosing(), 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Saves the standings once, right after the deadline, so nobody has to be awake at midnight. */
  async keepClosing(now = new Date()) {
    try {
      const { round, endsAt } = await currentCup(this.database);
      if (now < endsAt) return;
      const where = { round_kind: { round, kind: "closed" } };
      const saved = await this.database.vibeSnapshot.findUnique({ where, select: { createdAt: true } });
      // A copy from before the deadline was extended is out of date.
      if (saved && saved.createdAt >= endsAt) return;
      if (!await this.database.vibeEntry.count({ where: { round } })) return;
      const data = await this.snapshot();
      await this.database.vibeSnapshot.upsert({ where, create: { round, kind: "closed", data }, update: { data, createdAt: new Date() } });
    } catch (error) {
      if (!isConflict(error)) this.logger.error("Could not save the closing standings.", error instanceof Error ? error.stack : undefined);
    }
  }

  async snapshot(): Promise<Prisma.InputJsonObject> {
    const { round, startsAt, endsAt, stats, entries, decisions } = await this.load();
    return JSON.parse(JSON.stringify({ round, startsAt, endsAt, takenAt: new Date(), stats, entries, decisions }));
  }

  async load(contact = false) {
    const cup = await currentCup(this.database);
    const { round, startsAt, endsAt, enabled } = cup;
    const result = await this.database.vibeResult.findUnique({ where: { round } });
    // An owner may have used a second browser since the last vote. A confirmed result no longer changes.
    if (!result) {
      for (const entry of await this.database.vibeEntry.findMany({ where: { round }, select: { id: true } })) await this.guard.settle(entry.id);
    }
    const [rows, decisions, snapshots, winner] = await Promise.all([
      this.database.vibeEntry.findMany({
        where: { round }, orderBy: [{ enteredAt: "asc" }, { id: "asc" }],
        select: {
          id: true, ownerId: true, enteredAt: true, network: true, disqualifiedAt: true, disqualifiedReason: true,
          project: { select: { slug: true, name: true } },
          owner: { select: { name: true, handle: true, createdAt: true, posts: reviewPosts(cup) } },
          votes: { orderBy: [{ createdAt: "asc" }, { userId: "asc" }], select: {
            userId: true, createdAt: true, status: true, reason: true, reviewed: true, network: true,
            user: { select: { name: true, handle: true, createdAt: true,
              _count: { select: { vibeVotes: { where: { entry: { round } } }, projects: true, posts: true } } } },
          } },
        },
      }),
      this.database.vibeDecision.findMany({
        where: { round }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, action: true, project: true, voter: true, note: true, admin: true, createdAt: true },
      }),
      this.database.vibeSnapshot.findMany({ where: { round }, orderBy: { createdAt: "asc" }, select: { kind: true, createdAt: true } }),
      contact && result?.ownerId ? this.database.user.findUnique({ where: { id: result.ownerId }, select: { email: true } }) : null,
    ]);
    const entries = rows.map(({ votes, network, ownerId, owner: { posts, ...owner }, ...entry }) => {
      const reviews = countedReviews(ownerId, posts);
      const count = (status: string) => votes.filter(vote => vote.status === status).length;
      return {
        ...entry, owner, eligible: reviews.length >= 2,
        counted: count("counted"), held: count("held"), excluded: count("excluded"),
        reviews: reviews.map(({ body, project }) => ({ project: project!.slug, body: Array.from(body).slice(0, 600).join("") })),
        votes: votes.map(vote => ({
          userId: vote.userId, name: vote.user.name, handle: vote.user.handle, accountCreatedAt: vote.user.createdAt,
          createdAt: vote.createdAt, status: vote.status, reason: vote.reason, reviewed: vote.reviewed,
          signals: findSignals(vote, votes, { network, startsAt }),
        })),
      };
    }).sort((a, b) => Number(!!a.disqualifiedAt) - Number(!!b.disqualifiedAt) ||
      Number(b.eligible && b.counted > 0) - Number(a.eligible && a.counted > 0) || b.counted - a.counted);
    const first = entries[0];
    const leaderId = first && !first.disqualifiedAt && first.eligible && first.counted > 0 ? first.id : null;

    // Everyone who took part, once.
    const people = new Map<string, Date>();
    for (const { ownerId, owner, votes } of rows) {
      people.set(ownerId, owner.createdAt);
      for (const { userId, user } of votes) people.set(userId, user.createdAt);
    }
    const days = new Map<string, { votes: number; entries: number }>();
    const on = (date: Date) => {
      const day = tehranDay(date);
      if (!days.has(day)) days.set(day, { votes: 0, entries: 0 });
      return days.get(day)!;
    };
    for (const { enteredAt, votes } of rows) {
      on(enteredAt).entries++;
      for (const { createdAt } of votes) on(createdAt).votes++;
    }
    const stats = {
      entries: entries.length, qualified: entries.filter(entry => entry.eligible).length,
      votes: entries.reduce((sum, entry) => sum + entry.counted, 0),
      held: entries.reduce((sum, entry) => sum + (entry.disqualifiedAt ? 0 : entry.held), 0),
      voters: new Set(rows.flatMap(({ votes }) => votes.map(({ userId }) => userId))).size,
      people: people.size, newPeople: [...people.values()].filter(createdAt => createdAt >= startsAt && createdAt < endsAt).length,
      days: [...days].map(([day, counts]) => ({ day, ...counts })).sort((a, b) => a.day.localeCompare(b.day)),
    };
    const { ownerId: _owner, ...outcome } = result ?? { ownerId: null };
    return {
      round, startsAt, endsAt, enabled, now: new Date(), entries, decisions, stats, leaderId, snapshots,
      result: result ? { ...outcome, email: winner?.email ?? null } : null,
    };
  }
}

/** Running and closing the cup. It stays open after the deadline, until the next round is configured. */
@Controller("admin/vibe")
export class VibeReviewController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(RbacService) private readonly rbac: RbacService,
    @Inject(VibeReview) private readonly review: VibeReview,
  ) {}

  @Get()
  async list(@Req() request: Request) {
    const { access } = await this.rbac.requireAdmin(request, "reports.read");
    return this.review.load(this.rbac.hasPermission(access, "users.read"));
  }

  @Get("export/:kind")
  async export(@Req() request: Request, @Param("kind") value: string) {
    await this.rbac.requireAdmin(request, "reports.read");
    const kind = read(snapshotKind, value);
    if (kind === "live") return this.review.snapshot();
    const { round } = await currentCup(this.database);
    const saved = await this.database.vibeSnapshot.findUnique({ where: { round_kind: { round, kind } } });
    if (!saved) throw new NotFoundException("این نسخه هنوز ذخیره نشده.");
    return saved.data;
  }

  /** Someone competing for the prize judges nothing: removing a rival's votes would help them too. */
  private async judge(request: Request) {
    const { user, access } = await this.rbac.requireAdmin(request, "reports.update");
    const { round } = await currentCup(this.database);
    const own = await this.database.vibeEntry.count({
      where: { round, OR: [{ ownerId: user.id }, { project: { coOwners: { some: { id: user.id } } } }] },
    });
    if (own) throw new ForbiddenException("پروژهٔ خودت در این جام است، پس نمی‌توانی داوری کنی. از یک ادمین دیگر بخواه.");
    return { round, admin: user.handle, contact: this.rbac.hasPermission(access, "users.read") };
  }

  private async open(request: Request, entryId: string) {
    const { round, admin, contact } = await this.judge(request);
    if (await this.database.vibeResult.count({ where: { round } })) {
      throw new ConflictException("نتیجه قطعی شده. برای تغییر، اول نتیجه را باز کن.");
    }
    const entry = await this.database.vibeEntry.findFirst({
      where: { id: entryId, round }, select: { project: { select: { slug: true } } },
    });
    if (!entry) throw new NotFoundException("این پروژه در جام نیست.");
    return { contact, decision: { round, project: entry.project.slug, admin } };
  }

  @Post("votes")
  async votes(@Req() request: Request, @Body() body: unknown) {
    await this.rbac.requireAdmin(request, "reports.update");
    const { entryId, userIds, status, note } = read(voteDecision, body);
    const { contact, decision } = await this.open(request, entryId);
    await this.database.$transaction(async tx => {
      const votes = await tx.vibeVote.findMany({
        where: { entryId, userId: { in: userIds } }, select: { userId: true, user: { select: { handle: true } } },
      });
      if (!votes.length) throw new NotFoundException("این رأی پیدا نشد.");
      await tx.vibeVote.updateMany({ where: { entryId, userId: { in: votes.map(vote => vote.userId) } }, data: { status, reviewed: true } });
      await tx.vibeDecision.createMany({ data: votes.map(vote => ({
        ...decision, note, voter: vote.user.handle, action: status === "counted" ? "vote_counted" : "vote_excluded",
      })) });
    });
    return this.review.load(contact);
  }

  @Post("entries")
  async entry(@Req() request: Request, @Body() body: unknown) {
    await this.rbac.requireAdmin(request, "reports.update");
    const { entryId, disqualified, note } = read(entryDecision, body);
    const { contact, decision } = await this.open(request, entryId);
    await this.database.$transaction([
      this.database.vibeEntry.update({
        where: { id: entryId },
        data: { disqualifiedAt: disqualified ? new Date() : null, disqualifiedReason: disqualified ? note : null },
      }),
      this.database.vibeDecision.create({ data: { ...decision, note, action: disqualified ? "entry_disqualified" : "entry_restored" } }),
    ]);
    return this.review.load(contact);
  }

  @Post("campaign")
  async campaign(@Req() request: Request, @Body() body: unknown) {
    const { user, access } = await this.rbac.requireAdmin(request, "reports.update");
    const change = read(campaignChange, body);
    // Hiding the page changes nobody's votes, so any cup admin may do it. Dates decide who wins.
    if (change.action !== "show") await this.judge(request);
    const contact = this.rbac.hasPermission(access, "users.read");
    if (change.action !== "show") {
      const length = change.endsAt.getTime() - change.startsAt.getTime();
      if (length < hour) throw new BadRequestException("پایان باید حداقل یک ساعت بعد از شروع باشد.");
      if (length > longest) throw new BadRequestException("جام نمی‌تواند بیشتر از ۶۰ روز باشد.");
    }
    try {
      await this.database.$transaction(async tx => {
        const cup = await currentCup(tx);
        const { round } = cup;
        if (change.round !== round) throw new ConflictException("دور جام عوض شده. صفحه را به‌روز کن.");
        const log = (action: string, note = "", target = round) =>
          tx.vibeDecision.create({ data: { round: target, admin: user.handle, project: "", action, note } });
        const save = (values: { enabled?: boolean; startsAt?: Date; endsAt?: Date }) => {
          const { startsAt, endsAt, enabled } = { ...cup, ...values };
          return tx.vibeCampaign.upsert({
            where: { round }, create: { round, startsAt, endsAt, enabled }, update: { startsAt, endsAt, enabled },
          });
        };
        if (change.action === "show") {
          if (change.enabled === cup.enabled) return;
          await save({ enabled: change.enabled });
          await log(change.enabled ? "campaign_on" : "campaign_off");
          return;
        }
        const { startsAt, endsAt } = change;
        const result = await tx.vibeResult.findUnique({ where: { round }, select: { entryId: true, paidAt: true } });
        const moved = endsAt.getTime() !== cup.endsAt.getTime();
        if ((moved || change.action === "next") && endsAt <= new Date()) throw new BadRequestException("زمان پایان گذشته است.");
        const note = `${persianTime.format(startsAt)} تا ${persianTime.format(endsAt)}`;
        if (change.action === "dates") {
          if (result) throw new ConflictException("نتیجه قطعی شده. برای تغییر زمان، اول نتیجه را باز کن.");
          const first = await tx.vibeEntry.findFirst({ where: { round }, orderBy: { enteredAt: "asc" }, select: { enteredAt: true } });
          if (first && startsAt > first.enteredAt) throw new BadRequestException("شروع نمی‌تواند بعد از اولین پروژهٔ ثبت‌شده باشد.");
          if (!moved && startsAt.getTime() === cup.startsAt.getTime()) return;
          await save({ startsAt, endsAt });
          await log("dates_changed", note);
          return;
        }
        if (!result) throw new ConflictException("اول نتیجهٔ این دور را قطعی کن.");
        if (result.entryId && !result.paidAt) throw new ConflictException("اول پرداخت جایزهٔ این دور را ثبت کن.");
        if (startsAt < cup.endsAt) throw new BadRequestException("دور تازه باید بعد از پایان دور قبلی شروع شود.");
        await save({});
        const day = tehranDay(startsAt);
        const used = await tx.vibeCampaign.findMany({ where: { round: { startsWith: day } }, select: { round: true } });
        let next = day;
        for (let count = 2; used.some(row => row.round === next); count++) next = `${day}-${count}`;
        await tx.vibeCampaign.create({ data: { round: next, startsAt, endsAt, enabled: cup.enabled, createdAt: new Date(Date.now() + 1) } });
        await log("round_started", note, next);
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("تنظیمات هم‌زمان عوض شد. دوباره امتحان کن.");
      throw error;
    }
    return this.review.load(contact);
  }

  @Post("result")
  async result(@Req() request: Request, @Body() body: unknown) {
    await this.rbac.requireAdmin(request, "reports.update");
    const change = read(resultDecision, body);
    const { round, admin, contact } = await this.judge(request);
    if (change.action === "confirm") {
      await this.confirm(round, admin, change.entryId);
      return this.review.load(contact);
    }
    const { action, note } = change;
    await this.database.$transaction(async tx => {
      const current = await tx.vibeResult.findUnique({ where: { round } });
      if (!current) throw new NotFoundException("هنوز نتیجه‌ای قطعی نشده.");
      // Each change names the state it expects, so a second click does nothing twice.
      const paidAt = action === "unpaid" ? { not: null } : null;
      if (action === "paid" && !current.entryId) throw new BadRequestException("این دور برنده‌ای ندارد.");
      const { count } = action === "reopen" ? await tx.vibeResult.deleteMany({ where: { round, paidAt } }) :
        await tx.vibeResult.updateMany({ where: { round, paidAt }, data: action === "paid" ? { paidAt: new Date(), paidNote: note } : { paidAt: null, paidNote: "" } });
      if (!count) throw new ConflictException(action === "unpaid" ? "پرداختی ثبت نشده." : "جایزه پرداخت شده است.");
      const names = { reopen: "result_reopened", paid: "prize_paid", unpaid: "prize_unpaid" };
      await tx.vibeDecision.create({ data: { round, admin, note, project: current.slug ?? "", action: names[action] } });
    });
    return this.review.load(contact);
  }

  private async confirm(round: string, admin: string, expected: string | null) {
    if (new Date() < (await currentCup(this.database)).endsAt) throw new BadRequestException("تا پایان مهلت نمی‌توانی نتیجه را قطعی کنی.");
    await this.review.keepClosing();
    const { entries, leaderId, stats } = await this.review.load();
    if (stats.held) throw new ConflictException("اول تکلیف رأی‌های در انتظار را روشن کن.");
    if (leaderId !== expected) throw new ConflictException("نفر اول عوض شده. صفحه را به‌روز کن و دوباره ببین.");
    const winner = entries.find(({ id }) => id === leaderId);
    const owner = winner && await this.database.vibeEntry.findUniqueOrThrow({ where: { id: winner.id }, select: { ownerId: true } });
    try {
      await this.database.$transaction([
        this.database.vibeResult.create({ data: {
          round, confirmedBy: admin, entryId: winner?.id, ownerId: owner?.ownerId,
          slug: winner?.project.slug, name: winner?.project.name, handle: winner?.owner.handle, votes: winner?.counted ?? 0,
        } }),
        this.database.vibeDecision.create({ data: { round, admin, project: winner?.project.slug ?? "", action: "result_confirmed" } }),
      ]);
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("نتیجه قبلاً قطعی شده.");
      throw error;
    }
    // Taken last, so the file also contains the confirmation. Reopening and confirming again replaces it.
    const data = await this.review.snapshot();
    await this.database.vibeSnapshot.upsert({
      where: { round_kind: { round, kind: "confirmed" } }, create: { round, kind: "confirmed", data }, update: { data, createdAt: new Date() },
    });
  }
}
