import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  Inject, NotFoundException, Post, Req, Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { Auth } from "./auth";
import { Database, isConflict } from "./database";
import { read } from "./validation";
import { currentCup, publicCup, requireOpen, type CupRound } from "./vibe-campaign";
import { VibeGuard } from "./vibe-guard";

const input = z.object({ slug: z.string().trim().min(1).max(200) });

const currentEntry = z.object({ entryId: z.string().min(1).max(200) });
const changeInput = z.discriminatedUnion("action", [
  currentEntry.extend({ action: z.literal("withdraw") }).strict(),
  currentEntry.extend({ action: z.literal("replace"), slug: input.shape.slug }).strict(),
]);

// Credit follows the maker for this round, even if an entry changes or a tester
// reviews a project outside the cup. Never publish comment bodies in the board.
type Review = {
  body: string;
  project: { slug: string; makerId: string; coOwners: { id: string }[] } | null;
};

export function countedReviews<T extends Review>(ownerId: string, posts: T[]) {
  const counted: T[] = [];
  const projects = new Set<string>();
  const texts = new Set<string>();
  for (const post of posts) {
    const { body, project } = post;
    if (!project || project.makerId === ownerId || project.coOwners.some(o => o.id === ownerId)) continue;
    const text = body.normalize("NFKC").replace(/[\p{Cf}]/gu, "").trim().replace(/\s+/gu, " ").toLowerCase();
    if (Array.from(text).length < 40) continue;
    // A few words pasted over and over say nothing about a test.
    if (new Set(text.split(/[^\p{L}\p{M}\p{N}\u200c]+/u).filter(Boolean)).size < 5) continue;
    const key = text.replace(/[^\p{L}\p{N}]/gu, "");
    if (!key || texts.has(key)) continue;
    texts.add(key);
    if (projects.has(project.slug)) continue;
    projects.add(project.slug);
    counted.push(post);
  }
  return counted;
}

export const reviewedProjects = (ownerId: string, posts: Review[]) =>
  new Set(countedReviews(ownerId, posts).map(({ project }) => project!.slug));

/** A maker's public comments that may count as tests in this round. */
export const reviewPosts = ({ startsAt, endsAt }: CupRound) => ({
  where: {
    kind: "discussion" as const, hidden: false, groupId: null, projectId: { not: null },
    topic: null, createdAt: { gte: startsAt, lt: endsAt },
  },
  orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  select: { body: true, project: { select: {
    slug: true, makerId: true, coOwners: { select: { id: true } },
  } } },
});

@Controller("vibe")
export class VibeController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
    @Inject(VibeGuard) private readonly guard: VibeGuard,
  ) {}

  // Home and the menus only need the public clock, without looking up a session or loading votes.
  @Get("schedule")
  async schedule() {
    const { enabled, startsAt, endsAt } = await currentCup(this.database);
    return enabled ? { enabled, now: new Date(), startsAt, endsAt } : { enabled };
  }

  @Get()
  async list(@Req() request: Request) {
    const cup = await publicCup(this.database);
    return this.board(cup, (await this.auth.current(request))?.id);
  }

  private async board(cup: CupRound, userId?: string) {
    const { round, startsAt, endsAt } = cup;
    const viewer = { id: userId ?? "" };
    const [found, result, choices] = await Promise.all([
      this.database.vibeEntry.findMany({
        where: { round },
        orderBy: [{ enteredAt: "asc" }, { id: "asc" }],
        select: {
          id: true, ownerId: true, enteredAt: true, disqualifiedAt: true, disqualifiedReason: true,
          owner: { select: { name: true, handle: true, posts: reviewPosts(cup) } },
          _count: { select: { votes: { where: { status: "counted" } } } },
          votes: { where: { userId: viewer.id }, select: { status: true } },
          project: { select: {
            slug: true, name: true, tagline: true, art: true,
            coOwners: { select: { id: true } },
            posts: {
              where: {
                hidden: false, groupId: null, kind: "discussion",
                OR: [{ topic: null }, { topic: "feedback" }],
                createdAt: { gte: startsAt, lt: endsAt },
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              select: { makerId: true, topic: true, body: true },
            },
            images: { orderBy: [{ position: "asc" }, { id: "asc" }], take: 1, select: { id: true } },
          } },
        },
      }),
      this.database.vibeResult.findUnique({ where: { round }, select: { slug: true, name: true } }),
      userId ? this.database.project.findMany({
        where: { makerId: userId }, select: { slug: true, name: true }, orderBy: { name: "asc" },
      }) : [],
    ]);

    // Only the owner learns why an entry was removed. Everyone else no longer sees it.
    const removed = found.find(row => row.disqualifiedAt && row.ownerId === userId);
    const rows = found.filter(row => !row.disqualifiedAt);

    // Stable sort preserves entry order for ties. Never include demo or lifetime votes.
    const reviewed = new Set<string>();
    const entries = rows.map(({ id, project, owner, ownerId, enteredAt, votes, _count }) => {
      const { images, coOwners, posts: discussions, ...details } = project;
      const team = new Set([ownerId, ...coOwners.map(person => person.id)]);
      const request = discussions.find(post => post.topic === "feedback" && post.makerId === ownerId);
      const testers = new Set(discussions.filter(post => !post.topic && !team.has(post.makerId)).map(post => post.makerId));
      const mine = ownerId === userId;
      const { posts, ...maker } = owner;
      const feedback = reviewedProjects(ownerId, posts);
      if (mine) feedback.forEach(slug => reviewed.add(slug));
      return {
        testPrompt: request ? Array.from(request.body).slice(0, 180).join("") : null,
        testerCount: testers.size,
        ...details, enteredAt, maker, mine, feedbackCount: Math.min(feedback.size, 2),
        // A confirmed result stands even if a comment is removed later.
        eligible: feedback.size >= 2 || result?.slug === project.slug, entryId: mine ? id : undefined, votes: _count.votes, voted: votes.length > 0,
        checking: votes[0]?.status === "held",
        canVote: !team.has(viewer.id) && !votes.length,
        imageUrl: images.length ? `/api/projects/${encodeURIComponent(project.slug)}/images/${images[0].id}` : null,
      };
    }).sort((a, b) => b.votes - a.votes);
    const leader = entries.find(entry => entry.eligible && entry.votes > 0);
    return {
      now: new Date(), startsAt, endsAt, signedIn: !!userId, choices, leaderSlug: result ? result.slug : leader?.slug ?? null, result,
      removed: removed ? { name: removed.project.name, reason: removed.disqualifiedReason ?? "" } : null,
      entries: entries.map(entry => ({ ...entry, reviewed: reviewed.has(entry.slug) })),
    };
  }

  @Post("entries")
  async enter(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    const { id: ownerId } = await this.auth.require(request);
    const cup = await publicCup(this.database);
    const { slug } = read(input, body);
    const project = await this.database.project.findUnique({ where: { slug }, select: { makerId: true, id: true } });
    if (project?.makerId !== ownerId) throw new ForbiddenException("Only the primary owner can enter.");
    try {
      await this.database.vibeEntry.create({
        data: {
          round: cup.round, projectId: project.id, ownerId, enteredAt: requireOpen(cup),
          ...this.guard.evidence(request, response, cup.round),
        },
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("Only one entry per owner is allowed.");
      throw error;
    }
    return this.board(cup, ownerId);
  }

  @Post("entries/change")
  async change(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    const { id: ownerId } = await this.auth.require(request);
    const change = read(changeInput, body);
    const cup = await publicCup(this.database);
    const { round } = cup;
    requireOpen(cup);
    const evidence = this.guard.evidence(request, response, round);
    try {
      await this.database.$transaction(async tx => {
        // Match the exact entry confirmed by the owner, even after re-entry in another tab.
        // A removed entry stays in place, so its owner cannot come back with a clean one.
        const where = { id: change.entryId, ownerId, round, disqualifiedAt: null, project: { makerId: ownerId } };
        const before = await tx.vibeEntry.findFirst({ where, select: { projectId: true } });
        if (!before) throw new ConflictException("Your cup entry changed. Refresh and try again.");

        const next = change.action === "replace" ? await tx.project.findUnique({
          where: { slug: change.slug }, select: { makerId: true, id: true },
        }) : null;
        if (change.action === "replace" && next?.makerId !== ownerId) {
          throw new ForbiddenException("Only the primary owner can enter.");
        }
        if (next?.id === before.projectId) throw new BadRequestException("Choose a different project.");

        // Cascade removes only this entry's cup votes. A failed replacement rolls it all back.
        const removed = await tx.vibeEntry.deleteMany({ where });
        if (!removed.count) throw new ConflictException("Your cup entry changed. Refresh and try again.");
        if (next) {
          await tx.vibeEntry.create({
            data: { round, projectId: next.id, ownerId, enteredAt: requireOpen(cup), ...evidence },
          });
        }
        requireOpen(cup);
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("Your cup entry changed. Refresh and try again.");
      throw error;
    }
    return this.board(cup, ownerId);
  }

  @Post("votes")
  async vote(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() body: unknown) {
    const { id: userId } = await this.auth.require(request);
    const cup = await publicCup(this.database);
    const { slug } = read(input, body);
    const entry = await this.database.vibeEntry.findFirst({
      where: { round: cup.round, disqualifiedAt: null, project: { slug } },
      select: { id: true, ownerId: true, project: { select: {
        coOwners: { where: { id: userId }, select: { id: true } },
      } } },
    });
    if (!entry) throw new NotFoundException("This project is not in the cup.");
    if (entry.ownerId === userId || entry.project.coOwners.length) {
      throw new ForbiddenException("You cannot vote for your own project.");
    }
    try {
      await this.database.vibeVote.create({
        data: {
          userId, entryId: entry.id, createdAt: requireOpen(cup),
          ...this.guard.evidence(request, response, cup.round),
        },
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("You already voted for this entry.");
      throw error;
    }
    await this.guard.settle(entry.id);
    return this.board(cup, userId);
  }
}
