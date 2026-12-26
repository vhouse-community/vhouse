import {
  Body, Controller, ForbiddenException, Get, Inject, NotFoundException, Param, Post, Query, Req, Res, StreamableFile,
} from "@nestjs/common";
import type { Prisma } from "./generated/prisma/client";
import type { Request, Response } from "express";
import { Auth } from "./auth";
import { Database, makerSelect } from "./database";
import { formatProject, projectInclude, projectOwnedBy, requestedLocale } from "./projects";
import { queuePost } from "./integrations";
import { notifyReply, recordNotification } from "./notifications";
import { projectRepository, postInput, postKind, read, replyCursor, replyInput } from "./validation";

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
    return { ...profile, projects: projects.map((project) => formatProject(project, requestedLocale(locale))), posts: posts.map(formatPost) };
  }
}

const postInclude = {
  maker: { select: makerSelect },
  project: { select: { slug: true, name: true, category: true, art: true, stage: true, website: true, repositoryUrl: true } },
  _count: { select: { replies: true } },
} satisfies Prisma.PostInclude;

const replySelect = {
  id: true,
  body: true,
  createdAt: true,
  maker: { select: makerSelect },
} satisfies Prisma.ReplySelect;

const replyPageSize = 30;

function formatPost(post: Prisma.PostGetPayload<{ include: typeof postInclude }>) {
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
      slug: post.project.slug, name: post.project.name, category: post.project.category, art: post.project.art,
      openSource: post.project.stage === "open_source",
      githubUrl: projectRepository(post.project.repositoryUrl, post.project.website),
    },
    replyCount: post._count.replies,
  };
}

@Controller("posts")
export class PostsController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
  ) {}

  @Get()
  async list(@Query("kind") rawKind?: string, @Query("projectSlug") projectSlug?: string) {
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
    return posts.map(formatPost);
  }

  @Get(":id")
  async one(@Param("id") id: string) {
    const post = await this.database.post.findUnique({ where: { id, hidden: false }, include: postInclude });
    if (!post) throw new NotFoundException("این نوشته پیدا نشد.");
    return formatPost(post);
  }

  @Post()
  async create(@Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { projectSlug, ...content } = read(postInput, body);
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
      const saved = await tx.post.create({ data: { ...content, makerId: user.id, projectId: project?.id }, include: postInclude });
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
