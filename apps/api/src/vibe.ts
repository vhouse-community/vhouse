import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  Inject, NotFoundException, Post, Req,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Auth } from "./auth";
import { Database, isConflict } from "./database";
import { shiftDay, tehranWeekStart } from "./time";
import { read } from "./validation";

const input = z.object({ slug: z.string().trim().min(1).max(200) });

const currentEntry = z.object({ entryId: z.string().min(1).max(200) });
const changeInput = z.discriminatedUnion("action", [
  currentEntry.extend({ action: z.literal("withdraw") }).strict(),
  currentEntry.extend({ action: z.literal("replace"), slug: input.shape.slug }).strict(),
]);

export function cupRound(day = process.env.VIBE_START_DATE ?? "2026-12-26") {
  const startsAt = new Date(`${day}T00:00:00+03:30`);
  if (!Number.isFinite(startsAt.getTime()) || tehranWeekStart(startsAt) !== day) {
    throw new Error("VIBE_START_DATE must be a Saturday (YYYY-MM-DD) in Tehran.");
  }
  return { round: day, startsAt, endsAt: new Date(`${shiftDay(day, 7)}T00:00:00+03:30`) };
}

export function requireOpen({ startsAt, endsAt }: ReturnType<typeof cupRound>, now = new Date()) {
  if (now < startsAt || now >= endsAt) throw new BadRequestException("The cup is closed.");
  return now;
}

// Credit follows the maker for this round, even if an entry changes or a tester
// reviews a project outside the cup. Never publish comment bodies in the board.
type Review = {
  body: string;
  project: { slug: string; makerId: string; coOwners: { id: string }[] } | null;
};

export function reviewedProjects(ownerId: string, posts: Review[]) {
  const projects = new Set<string>();
  const texts = new Set<string>();
  for (const { body, project } of posts) {
    if (!project || project.makerId === ownerId || project.coOwners.some(o => o.id === ownerId)) continue;
    const text = body.normalize("NFKC").replace(/[\p{Cf}]/gu, "").trim().replace(/\s+/gu, " ").toLowerCase();
    if (Array.from(text).length < 40) continue;
    const key = text.replace(/[^\p{L}\p{N}]/gu, "");
    if (!key || texts.has(key)) continue;
    texts.add(key);
    projects.add(project.slug);
  }
  return projects;
}

@Controller("vibe")
export class VibeController {
  private readonly cup = cupRound();

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
  ) {}

  // Home only needs the public clock, without looking up a session or loading votes.
  @Get("schedule")
  schedule() {
    const { startsAt, endsAt } = this.cup;
    return { now: new Date(), startsAt, endsAt };
  }

  @Get()
  async list(@Req() request: Request) {
    return this.board((await this.auth.current(request))?.id);
  }

  private async board(userId?: string) {
    const { round } = this.cup;
    const viewer = { id: userId ?? "" };
    const [rows, choices] = await Promise.all([
      this.database.vibeEntry.findMany({
        where: { round },
        orderBy: [{ enteredAt: "asc" }, { id: "asc" }],
        select: {
          id: true, ownerId: true, enteredAt: true,
          owner: { select: {
            name: true, handle: true,
            posts: {
              where: {
                kind: "discussion", hidden: false, groupId: null, projectId: { not: null },
                topic: null, createdAt: { gte: this.cup.startsAt, lt: this.cup.endsAt },
              },
              orderBy: [{ createdAt: "asc" }, { id: "asc" }],
              select: { body: true, project: { select: {
                slug: true, makerId: true, coOwners: { select: { id: true } },
              } } },
            },
          } },
          _count: { select: { votes: true } },
          votes: { where: { userId: viewer.id }, select: { userId: true } },
          project: { select: {
            slug: true, name: true, tagline: true, art: true,
            coOwners: { select: { id: true } },
            posts: {
              where: {
                hidden: false, groupId: null, kind: "discussion",
                OR: [{ topic: null }, { topic: "feedback" }],
                createdAt: { gte: this.cup.startsAt, lt: this.cup.endsAt },
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              select: { makerId: true, topic: true, body: true },
            },
            images: { orderBy: [{ position: "asc" }, { id: "asc" }], take: 1, select: { id: true } },
          } },
        },
      }),
      userId ? this.database.project.findMany({
        where: { makerId: userId }, select: { slug: true, name: true }, orderBy: { name: "asc" },
      }) : [],
    ]);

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
        eligible: feedback.size >= 2, entryId: mine ? id : undefined, votes: _count.votes, voted: votes.length > 0,
        canVote: !team.has(viewer.id) && !votes.length,
        imageUrl: images.length ? `/api/projects/${encodeURIComponent(project.slug)}/images/${images[0].id}` : null,
      };
    }).sort((a, b) => b.votes - a.votes);
    const leader = entries.find(entry => entry.eligible && entry.votes > 0);
    return {
      ...this.schedule(), signedIn: !!userId, choices, leaderSlug: leader?.slug ?? null,
      entries: entries.map(entry => ({ ...entry, reviewed: reviewed.has(entry.slug) })),
    };
  }

  @Post("entries")
  async enter(@Req() request: Request, @Body() body: unknown) {
    const { id: ownerId } = await this.auth.require(request);
    const { slug } = read(input, body);
    const project = await this.database.project.findUnique({ where: { slug }, select: { makerId: true, id: true } });
    if (project?.makerId !== ownerId) throw new ForbiddenException("Only the primary owner can enter.");
    try {
      await this.database.vibeEntry.create({
        data: { round: this.cup.round, projectId: project.id, ownerId, enteredAt: requireOpen(this.cup) },
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("Only one entry per owner is allowed.");
      throw error;
    }
    return this.board(ownerId);
  }

  @Post("entries/change")
  async change(@Req() request: Request, @Body() body: unknown) {
    const { id: ownerId } = await this.auth.require(request);
    const change = read(changeInput, body);
    const { round } = this.cup;
    requireOpen(this.cup);
    try {
      await this.database.$transaction(async tx => {
        // Match the exact entry confirmed by the owner, even after re-entry in another tab.
        const where = { id: change.entryId, ownerId, round, project: { makerId: ownerId } };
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
            data: { round, projectId: next.id, ownerId, enteredAt: requireOpen(this.cup) },
          });
        }
        requireOpen(this.cup);
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("Your cup entry changed. Refresh and try again.");
      throw error;
    }
    return this.board(ownerId);
  }

  @Post("votes")
  async vote(@Req() request: Request, @Body() body: unknown) {
    const { id: userId } = await this.auth.require(request);
    const { slug } = read(input, body);
    const entry = await this.database.vibeEntry.findFirst({
      where: { round: this.cup.round, project: { slug } },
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
        data: { userId, entryId: entry.id, createdAt: requireOpen(this.cup) },
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("You already voted for this entry.");
      throw error;
    }
    return this.board(userId);
  }
}
