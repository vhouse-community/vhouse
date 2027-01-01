import {
  Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res, StreamableFile,
} from "@nestjs/common";
import type { Prisma } from "./generated/prisma/client";
import type { Request, Response } from "express";
import { Auth } from "./auth";
import { Database, makerSelect } from "./database";
import { formatProject, projectInclude, projectOwnedBy, requestedLocale } from "./projects";
import { mentionSelect, mentionText } from "./project-translations";
import { queuePost } from "./integrations";
import { notifyReply, recordNotification } from "./notifications";
import { projectRepository, postInput, postKind, read, replyCursor, replyInput, testRequestInput, testRequestUpdate, testResultInput, testReviewInput, type ProjectLocale } from "./validation";

@Controller("makers")
export class MakersController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
  ) {}

  @Get()
  async list() {
    const makers = await this.database.user.findMany({
      select: { ...makerSelect, _count: { select: { projects: true, coOwnedProjects: true, posts: true } } },
      orderBy: { name: "asc" },
    });
    return makers.map(({ _count, ...maker }) => ({
      ...maker,
      projectCount: _count.projects + _count.coOwnedProjects,
      postCount: _count.posts,
    })).sort((a, b) => b.projectCount - a.projectCount);
  }

  @Get(":handle/avatar")
  async avatar(@Param("handle") handle: string, @Res({ passthrough: true }) response: Response) {
    const user = await this.database.user.findUnique({
      where: { handle },
      select: { avatarData: true, avatarMimeType: true },
    });
    if (!user?.avatarData || !user.avatarMimeType) throw new NotFoundException("این تصویر پیدا نشد.");
    response.setHeader("Cache-Control", "private, max-age=0, must-revalidate");
    return new StreamableFile(Buffer.from(user.avatarData), { type: user.avatarMimeType });
  }

  @Get(":handle")
  async one(@Param("handle") handle: string, @Req() request: Request, @Query("locale") locale?: string) {
    const user = await this.auth.current(request);
    const maker = await this.database.user.findUnique({
      where: { handle },
      select: {
        ...makerSelect,
        id: true,
        posts: { where: { hidden: false }, include: postInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      },
    });
    if (!maker) throw new NotFoundException("این سازنده پیدا نشد.");
    const { id, posts, ...profile } = maker;
    const projects = await this.database.project.findMany({
      where: projectOwnedBy(id),
      include: projectInclude(user?.id),
      orderBy: { createdAt: "desc" },
    });
    return { ...profile, projects: projects.map((project) => formatProject(project, requestedLocale(locale))), posts: posts.map((post) => formatPost(post, requestedLocale(locale))) };
  }
}

const testRequestSelect = {
  openProjectId: true, audience: true, demoUrl: true, minutes: true, target: true,
  _count: { select: { results: true } },
} satisfies Prisma.TestRequestSelect;

const postInclude = {
  testRequest: { select: testRequestSelect },
  maker: { select: makerSelect },
  project: { select: { ...mentionSelect, slug: true, category: true, art: true, stage: true, website: true, repositoryUrl: true, maker: { select: { handle: true } }, coOwners: { select: { handle: true } } } },
  _count: { select: { replies: true } },
} satisfies Prisma.PostInclude;

const replySelect = {
  id: true,
  body: true,
  createdAt: true,
  maker: { select: makerSelect },
} satisfies Prisma.ReplySelect;

const replyPageSize = 30;

function formatPost(post: Prisma.PostGetPayload<{ include: typeof postInclude }>, locale?: ProjectLocale) {
  return {
    id: post.id,
    kind: post.kind,
    topic: post.topic,
    title: post.title,
    body: post.body,
    createdAt: post.createdAt,
    maker: post.maker,
    projectSlug: post.project?.slug,
    project: post.project && {
      slug: post.project.slug, name: mentionText(post.project, locale).name, category: post.project.category, art: post.project.art,
      openSource: post.project.stage === "open_source",
      githubUrl: projectRepository(post.project.repositoryUrl, post.project.website),
    },
    replyCount: post._count.replies,
    testRequest: post.project && post.testRequest ? {
      open: Boolean(post.testRequest.openProjectId), ownerHandles: [post.project.maker.handle, ...post.project.coOwners.map(owner => owner.handle)], audience: post.testRequest.audience,
      demoUrl: post.testRequest.demoUrl, minutes: post.testRequest.minutes,
      target: post.testRequest.target, count: post.testRequest._count.results,
    } : undefined,
  };
}

@Controller("posts")
export class PostsController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
  ) {}

  @Get()
  async list(@Query("kind") rawKind?: string, @Query("projectSlug") projectSlug?: string, @Query("locale") locale?: string) {
    const kind = rawKind === undefined ? undefined : read(postKind, rawKind);
    const posts = await this.database.post.findMany({
      where: {
        hidden: false,
        ...(kind === "help" ? { OR: [{ kind: "help" }, { kind: "discussion", topic: "help" }] } : { kind }),
        project: typeof projectSlug === "string" ? { slug: projectSlug } : undefined,
      },
      include: postInclude,
      orderBy: { createdAt: "desc" },
    });
    return posts.map((post) => formatPost(post, requestedLocale(locale)));
  }

  @Get("test-requests")
  async openTests(@Query("projectSlug") projectSlug?: string, @Query("locale") locale?: string) {
    const posts = await this.database.post.findMany({
      where: { hidden: false, project: { is: projectSlug ? { slug: projectSlug } : {} },
        testRequest: { is: { openProjectId: { not: null } } } },
      include: postInclude, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: projectSlug ? 1 : 12,
    });
    return posts.map((post) => formatPost(post, requestedLocale(locale)));
  }

  @Get("test-inbox")
  async testInbox(@Req() request: Request, @Query("before") before?: string) {
    const user = await this.auth.require(request);
    const scope = { request: { post: { hidden: false, project: projectOwnedBy(user.id) } } };
    const cursor = before ? await this.database.testResult.findFirst({ where: { ...scope, replyId: before },
      select: { reply: { select: { createdAt: true } } } }) : null;
    if (before && !cursor) throw new NotFoundException("Feedback not found.");
    const results = await this.database.testResult.findMany({
      where: { ...scope, OR: cursor ? [
        { reply: { createdAt: { lt: cursor.reply.createdAt } } },
        { reply: { createdAt: cursor.reply.createdAt }, replyId: { lt: before } },
      ] : undefined },
      select: { requestId: true, reviewed: true, helpful: true,
        request: { select: { post: { select: { title: true, project: { select: { slug: true, name: true } } } } } },
        reply: { select: replySelect } },
      orderBy: [{ reply: { createdAt: "desc" } }, { replyId: "desc" }], take: 21,
    });
    const items = results.slice(0, 20).map(({ request: { post }, ...result }) => ({ ...result, title: post.title, project: post.project }));
    return { items, nextCursor: results.length > 20 ? items.at(-1)?.reply.id ?? null : null };
  }

  @Post("test-requests")
  async createTest(@Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { projectSlug, title, body: task, ...test } = read(testRequestInput, body);
    try {
      return await this.publish(user, projectSlug, { kind: "discussion", topic: "feedback", title, body: task }, test);
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
        throw new ConflictException("This project already has an open test request.");
      }
      throw error;
    }
  }

  @Patch(":id/test-request")
  async updateTest(@Param("id") id: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { title, body: task, closed, ...details } = read(testRequestUpdate, body);
    return this.database.$transaction(async tx => {
      const row = await this.lockTest(tx, id);
      if (!row.owners.has(user.id)) throw new ForbiddenException();
      if (!row.open) throw new ConflictException("This test request is closed.");
      const saved = await tx.post.update({ where: { id }, data: { title, body: task,
        testRequest: { update: { ...details, openProjectId: closed ? null : undefined } } }, include: postInclude });
      return formatPost(saved);
    });
  }

  @Post(":id/test-results")
  async submitTest(@Param("id") id: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { edit, ...content } = read(testResultInput, body);
    return this.database.$transaction(async tx => {
      const row = await this.lockTest(tx, id);
      if (!row.open) throw new ConflictException("This test request is closed.");
      if (row.owners.has(user.id)) throw new ForbiddenException();
      const existing = await tx.testResult.findUnique({ where: { requestId_testerId: { requestId: id, testerId: user.id } } });
      if (existing) {
        if (edit) {
          await tx.reply.update({ where: { id: existing.replyId }, data: content });
          await tx.testResult.update({ where: { replyId: existing.replyId }, data: { reviewed: false, helpful: false } });
        }
        return { id: existing.replyId, created: false };
      }
      if (edit) throw new NotFoundException("Feedback not found.");
      const reply = await tx.reply.create({ data: { ...content, makerId: user.id, postId: id } });
      await tx.testResult.create({ data: { requestId: id, testerId: user.id, replyId: reply.id } });
      if (row.owners.has(row.author)) await notifyReply(tx, row.author, user, reply.id, id);
      return { id: reply.id, created: true };
    });
  }

  @Get(":id/my-test-result")
  async myTestResult(@Param("id") id: string, @Req() request: Request) {
    const user = await this.auth.require(request);
    const result = await this.database.testResult.findFirst({ where: { requestId: id, testerId: user.id,
      request: { post: { hidden: false, projectId: { not: null } } } }, select: { replyId: true, reply: { select: { body: true } } } });
    return { result };
  }

  @Patch(":id/test-results/:replyId")
  async reviewTest(@Param("id") id: string, @Param("replyId") replyId: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const data = read(testReviewInput, body);
    return this.database.$transaction(async tx => {
      const row = await this.lockTest(tx, id);
      if (!row.owners.has(user.id)) throw new ForbiddenException();
      const result = await tx.testResult.updateMany({ where: { requestId: id, replyId }, data });
      if (!result.count) throw new NotFoundException("Feedback not found.");
      return data;
    });
  }

  private async lockTest(tx: Prisma.TransactionClient, id: string) {
    if (/^postgres/.test(process.env.DATABASE_URL ?? "")) {
      await tx.$queryRaw`SELECT p.id FROM "Project" p JOIN "Post" ON p.id = "Post"."projectId" WHERE "Post".id = ${id} FOR UPDATE OF p`;
    }
    const visible = await tx.post.updateMany({ where: { id, hidden: false, projectId: { not: null },
      testRequest: { isNot: null } }, data: { hidden: false } });
    if (!visible.count) throw new NotFoundException("Test request not found.");
    const post = await tx.post.findUniqueOrThrow({ where: { id }, select: { makerId: true,
      testRequest: { select: { openProjectId: true } },
      project: { select: { makerId: true, coOwners: { select: { id: true } } } },
    } });
    const project = post.project!;
    return { author: post.makerId, open: Boolean(post.testRequest?.openProjectId),
      owners: new Set([project.makerId, ...project.coOwners.map(owner => owner.id)]) };
  }

  @Get(":id")
  async one(@Param("id") id: string, @Query("locale") locale?: string) {
    const post = await this.database.post.findUnique({ where: { id, hidden: false }, include: postInclude });
    if (!post) throw new NotFoundException("این نوشته پیدا نشد.");
    return formatPost(post, requestedLocale(locale));
  }

  @Post()
  async create(@Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { projectSlug, ...content } = read(postInput, body);
    return this.publish(user, projectSlug, content);
  }

  @Delete(":id/comment")
  @HttpCode(204)
  async deleteComment(@Param("id") id: string, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { count } = await this.database.post.deleteMany({
      where: {
        id, makerId: user.id, kind: "discussion", hidden: false, groupId: null,
        projectId: { not: null }, testRequest: { is: null },
        OR: [{ topic: null }, { topic: { not: "help" } }],
      },
    });
    if (!count) throw new NotFoundException();
  }

  private async publish(user: Awaited<ReturnType<Auth["require"]>>, projectSlug: string | undefined,
    content: Omit<ReturnType<typeof postInput.parse>, "projectSlug">,
    test?: Pick<Prisma.TestRequestCreateWithoutPostInput, "audience" | "demoUrl" | "minutes" | "target">) {
    const post = await this.database.$transaction(async tx => {
      // Resolve the exact current public project and its ownership inside the
      // same transaction as the post. The lock also serializes co-owner edits
      // made by the project controller on PostgreSQL.
      if (projectSlug && /^postgres/.test(process.env.DATABASE_URL ?? '')) await tx.$queryRaw`SELECT id FROM "Project" WHERE slug = ${projectSlug} FOR UPDATE`;
      const project = projectSlug ? await tx.project.findUnique({ where: { slug: projectSlug },
        select: { id: true, name: true, makerId: true, coOwners: { select: { id: true } } } }) : null;
      if (projectSlug && !project) throw new NotFoundException("این پروژه پیدا نشد.");
      const owners = new Set(project ? [project.makerId, ...project.coOwners.map(owner => owner.id)] : []);
      if (content.kind === 'update' && !owners.has(user.id)) throw new ForbiddenException("فقط مالکان پروژه می‌توانند پیشرفت آن را ثبت کنند.");
      if (test && (!project || !owners.has(user.id))) throw new ForbiddenException();
      if (test) {
        await tx.testRequest.updateMany({ where: { openProjectId: project!.id, post: { hidden: true } }, data: { openProjectId: null } });
      }
      const saved = await tx.post.create({ data: { ...content, makerId: user.id, projectId: project?.id,
        testRequest: test ? { create: { ...test, openProjectId: project!.id } } : undefined }, include: postInclude });
      await queuePost(tx, saved);
      const href = '/community/posts/' + encodeURIComponent(saved.id), key = 'post:' + saved.id;
      // External public discussions/help about a maker's project merit a
      // direct notice to its current owners. This replaces, never duplicates,
      // the ordinary publication notice if they also follow the author.
      const projectRecipients = project && !owners.has(user.id) ? owners : new Set<string>();
      if (project && projectRecipients.size) {
        await recordNotification(tx, [...projectRecipients], { kind: 'project_feedback', key, actor: user, title: project.name, href });
      }
      const followers = await tx.follow.findMany({ where: { followedId: user.id }, select: { followerId: true } });
      await recordNotification(tx, followers.map(f => f.followerId).filter(id => !projectRecipients.has(id)), { kind: 'post_published', key, actor: user, title: saved.title, href });
      return saved;
    });
    return formatPost(post);
  }

  @Get(":id/replies")
  async replies(@Param("id") postId: string, @Query("before") rawBefore?: string) {
    await this.requirePost(postId);
    const before = rawBefore === undefined ? undefined : read(replyCursor, rawBefore);
    const cursor = before && await this.database.reply.findUnique({
      where: { id: before, postId },
      select: { id: true, createdAt: true },
    });
    if (before && !cursor) throw new NotFoundException("این پاسخ پیدا نشد.");

    const replies = await this.database.reply.findMany({
      where: {
        postId,
        OR: cursor ? [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ] : undefined,
      },
      select: replySelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: replyPageSize + 1,
    });
    const items = replies.slice(0, replyPageSize);
    const nextCursor = replies.length > replyPageSize ? items.at(-1)?.id : undefined;
    return { items: items.reverse(), nextCursor: nextCursor ?? null };
  }

  @Post(":id/replies")
  async reply(@Param("id") postId: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const content = read(replyInput, body);
    return this.database.$transaction(async tx => {
      // Serialize with moderation so a hidden/deleted thread cannot emit a reply notice.
      const visible = await tx.post.updateMany({ where: { id: postId, hidden: false }, data: { hidden: false } });
      if (!visible.count) throw new NotFoundException("این نوشته پیدا نشد.");
      const post = await tx.post.findUniqueOrThrow({ where: { id: postId }, select: { makerId: true } });
      const reply = await tx.reply.create({ data: { ...content, makerId: user.id, postId }, select: replySelect });
      await notifyReply(tx, post.makerId, user, reply.id, postId);
      return reply;
    });
  }

  private async requirePost(id: string) {
    const post = await this.database.post.findUnique({ where: { id, hidden: false }, select: { id: true } });
    if (!post) throw new NotFoundException("این نوشته پیدا نشد.");
  }
}
