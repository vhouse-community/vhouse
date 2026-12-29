import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Database, isConflict, makerSelect } from "./database";
import { articlePathFor, assertBlogWriteAllowed, blogVersion, saveArticleBySlug } from "./article-writes";
import { replaceArticleImageReferences } from "./blog-image-references";
import { reviewBlogSubmission } from "./blog-review";
import { articleInput, articlePatchInput } from "./hub";
import { formatProject, projectInclude } from "./projects";
import { planTranslations, projectText, translationWrites } from "./project-translations";
import { PERMISSION_CATALOG, RbacService, normalizePermissions, type UserAccess } from "./rbac";
import { setupInput } from "./setups";
import { currentCup } from "./vibe-campaign";
import { createTool, findDuplicateTool, toolCategory, toolPatchInput, toolStatus } from "./tools";
import { directorySources } from "./directory/sources";
import { directorySourceStatus, syncDirectorySource } from "./directory/sync";
import { getToolsSyncStatus, runToolsSync, taaftSyncEnabled } from "./tools-sync";
import { queueGroup, queuePost, queuePublishedArticle, queuePublishedTool, queueSetup } from "./integrations";
import { tehranDay } from "./time";
import { availability, category, postKind, read, registration, stage } from "./validation";
import type { Prisma } from "./generated/prisma/client";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().trim().max(40).optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

const adminUserUpdateSchema = z
  .object({
    name: registration.shape.name.optional(),
    handle: registration.shape.handle.optional(),
    bio: z.string().trim().max(500).optional(),
    skills: z.string().trim().max(200).optional(),
    lookingFor: z.string().trim().max(500).optional(),
    availability: availability.optional(),
    contactUrl: z.string().trim().max(2048).optional(),
    emailVerified: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش کاربر ارسال کنید.",
  });

const adminProjectUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    tagline: z.string().trim().min(5).max(160).optional(),
    description: z.string().trim().min(10).max(4000).optional(),
    category: category.optional(),
    kind: z.enum(["web", "mobile", "game"]).nullable().optional(),
    stage: stage.optional(),
    website: z.string().trim().max(2048).optional(),
    repositoryUrl: z.string().trim().max(2048).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
    businessModel: z
      .enum(["free", "advertising", "affiliate", "transactional", "subscription"])
      .optional(),
    businessCategory: z.string().trim().min(1).max(40).optional(),
    demoVotes: z.number().int().min(0).max(100000).optional(),
  })
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش پروژه ارسال کنید.",
  });

const adminPostCreateSchema = z.object({
  kind: postKind,
  topic: z.string().trim().max(40).nullable().optional(),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(12000),
  projectSlug: z.string().trim().max(120).optional(),
  groupSlug: z.string().trim().max(100).optional(),
  featured: z.boolean().default(false),
  hidden: z.boolean().default(false),
});

const adminPostPatchSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    body: z.string().trim().min(2).max(12000).optional(),
    kind: postKind.optional(),
    topic: z.string().trim().max(40).nullable().optional(),
    featured: z.boolean().optional(),
    hidden: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش پست ارسال کنید.",
  });

const adminGroupCreateSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,100}$/),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().min(8).max(1000),
  kind: z.enum(["topic", "peer"]).default("topic"),
  capacity: z.number().int().min(2).max(500).default(50),
  ownerHandle: z.string().trim().min(3).max(32).optional(),
});

const adminGroupPatchSchema = adminGroupCreateSchema
  .omit({ ownerHandle: true })
  .partial()
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش گروه ارسال کنید.",
  });

const adminSetupPatchSchema = setupInput
  .partial()
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش ستاپ ارسال کنید.",
  });

const adminToolPatchSchema = z.object({
  status: toolStatus,
});

const adminToolSyncSchema = z.object({
  maxRequests: z.coerce.number().int().min(1).max(100).default(20),
  detailLimit: z.coerce.number().int().min(0).max(50).default(0),
  featureSlug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,89}$/).optional(),
  waitForMinuteQuota: z.boolean().default(false),
});

const adminDirectorySyncSchema = z.object({
  source: z.enum(directorySources.map((source) => source.id) as [string, ...string[]]).optional(),
  force: z.boolean().default(false),
});

const adminToolCreateStatus = z.object({ status: toolStatus.default("approved") });

const adminReportPatchSchema = z.object({
  resolved: z.boolean().default(true),
  hidePost: z.boolean().optional(),
});

const newsletterCreateSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("digest") }),
  z.object({
    mode: z.literal("custom").default("custom"),
    subject: z.string().trim().min(2).max(160),
    body: z.string().trim().min(2).max(12000),
  }),
]);

const newsletterPatchSchema = z.object({
  subject: z.string().trim().min(2).max(160).optional(),
  body: z.string().trim().min(2).max(12000).optional(),
});

const newsletterScheduleSchema = z.object({
  enabled: z.boolean(),
  nextRunAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
});

const adStatusSchema = z.object({
  status: z.enum(["new", "contacted", "accepted", "declined"]),
});

const subscriptionUpsertSchema = z
  .object({
    userId: z.string().trim().min(1).max(64).optional(),
    handle: z.string().trim().min(3).max(32).optional(),
    status: z.enum(["trial", "active", "cancelled", "expired"]).default("active"),
    expiresAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)).optional(),
    days: z.number().int().min(1).max(3650).optional(),
  })
  .refine((v) => Boolean(v.userId || v.handle), {
    error: "شناسه یا نام کاربری عضو را مشخص کنید.",
  });

const subscriptionPatchSchema = z
  .object({
    status: z.enum(["trial", "active", "cancelled", "expired"]).optional(),
    expiresAt: z.iso.datetime({ offset: true }).transform((v) => new Date(v)).optional(),
    days: z.number().int().min(1).max(3650).optional(),
  })
  .refine((v) => Object.values(v).some((item) => item !== undefined), {
    error: "حداقل یک فیلد برای ویرایش اشتراک ارسال کنید.",
  });

function parseBool(value?: string): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function paginate(query: Record<string, string | undefined>) {
  return read(listQuerySchema, query);
}

function listResult<T>(data: T[], total: number, page: number, limit: number) {
  return { data, meta: { total, page, limit } };
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  async overview() {
    await this.rbac.ensureSystemRoles();
    const { round } = await currentCup(this.db);
    const [
      usersCount,
      projectsCount,
      articlesTotal,
      articlesPublished,
      postsCount,
      hiddenPostsCount,
      repliesCount,
      setupsCount,
      groupsCount,
      openReportsCount,
      cupEntriesCount,
      cupHeldCount,
      activeSubscribersCount,
      newsletterIssuesCount,
      pendingAdsCount,
      activeSubscriptionsCount,
      roles,
      recentUsers,
      recentProjects,
      recentArticles,
      recentReports,
    ] = await Promise.all([
      this.db.user.count(),
      this.db.project.count(),
      this.db.article.count(),
      this.db.article.count({ where: { published: true } }),
      this.db.post.count(),
      this.db.post.count({ where: { hidden: true } }),
      this.db.reply.count(),
      this.db.setup.count(),
      this.db.communityGroup.count(),
      this.db.report.count({ where: { resolved: false } }),
      this.db.vibeEntry.count({ where: { round } }),
      this.db.vibeVote.count({ where: { status: "held", entry: { round, disqualifiedAt: null } } }),
      this.db.newsletterSubscriber.count({ where: { active: true } }),
      this.db.newsletterIssue.count(),
      this.db.advertisingRequest.count({ where: { status: "new" } }),
      this.db.subscription.count({
        where: { status: { in: ["trial", "active"] }, expiresAt: { gt: new Date() } },
      }),
      this.db.role.findMany({
        include: { _count: { select: { users: true } } },
        orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
      }),
      this.db.user.findMany({
        select: {
          id: true,
          name: true,
          handle: true,
          email: true,
          createdAt: true,
          userRoles: { include: { role: { select: { key: true, name: true, color: true } } } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      this.db.project.findMany({
        select: {
          id: true,
          slug: true,
          name: true,
          stage: true,
          category: true,
          createdAt: true,
          maker: { select: { name: true, handle: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      this.db.article.findMany({
        select: {
          id: true,
          slug: true,
          title: true,
          kind: true,
          published: true,
          featured: true,
          updatedAt: true,
          author: { select: { name: true, handle: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 6,
      }),
      this.db.report.findMany({
        where: { resolved: false },
        include: { user: { select: { name: true, handle: true } } },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
    ]);

    return {
      counts: {
        users: usersCount,
        projects: projectsCount,
        articles: articlesTotal,
        articlesPublished,
        articlesDraft: articlesTotal - articlesPublished,
        posts: postsCount,
        hiddenPosts: hiddenPostsCount,
        replies: repliesCount,
        setups: setupsCount,
        groups: groupsCount,
        openReports: openReportsCount,
        cupEntries: cupEntriesCount,
        cupHeld: cupHeldCount,
        activeSubscribers: activeSubscribersCount,
        newsletterIssues: newsletterIssuesCount,
        pendingAds: pendingAdsCount,
        activeSubscriptions: activeSubscriptionsCount,
        roles: roles.length,
      },
      roleBreakdown: roles.map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        color: role.color,
        isSystem: role.isSystem,
        userCount: role._count.users,
      })),
      recent: {
        users: recentUsers.map((u) => ({
          id: u.id,
          name: u.name,
          handle: u.handle,
          email: u.email,
          createdAt: u.createdAt,
          roles: u.userRoles.map((ur) => ur.role),
        })),
        projects: recentProjects,
        articles: recentArticles,
        reports: recentReports,
      },
    };
  }

  async listUsers(query: Record<string, string | undefined>) {
    await this.rbac.ensureSystemRoles();
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const roleFilter = query.role?.trim();
    const availabilityFilter = query.availability?.trim();

    const where: Prisma.UserWhereInput = {
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { handle: { contains: search } },
              { email: { contains: search } },
            ],
          }
        : {}),
      ...(roleFilter ? { userRoles: { some: { role: { key: roleFilter } } } } : {}),
      ...(availabilityFilter ? { availability: availabilityFilter } : {}),
    };

    const allowedSort = new Set(["createdAt", "name", "handle", "email"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "createdAt";

    const [total, users] = await Promise.all([
      this.db.user.count({ where }),
      this.db.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          emailVerifiedAt: true,
          createdAt: true,
          ...makerSelect,
          userRoles: {
            include: { role: true },
            orderBy: [{ role: { isSystem: "desc" } }, { role: { key: "asc" } }],
          },
          subscription: true,
          _count: {
            select: { projects: true, coOwnedProjects: true, posts: true, setups: true },
          },
        },
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const rows = users.map(({ userRoles, _count, ...user }) => {
      const roles = userRoles.map((ur) => ({
        id: ur.role.id,
        key: ur.role.key,
        name: ur.role.name,
        color: ur.role.color,
        isSystem: ur.role.isSystem,
        permissions: normalizePermissions(ur.role.permissions),
      }));
      const permissionSet = new Set<string>();
      for (const r of roles) {
        for (const p of r.permissions) permissionSet.add(p);
      }
      const roleKeys = roles.map((r) => r.key);
      const isSuperAdmin = roleKeys.includes("super_admin");
      const isAdmin = isSuperAdmin || permissionSet.has("admin.access");
      const canUseAdminMcp = isAdmin && (isSuperAdmin || permissionSet.has("mcp.admin"));
      return {
        ...user,
        roles,
        roleKeys,
        permissions: [...permissionSet],
        isSuperAdmin,
        isAdmin,
        canUseAdminMcp,
        projectCount: _count.projects + _count.coOwnedProjects,
        postCount: _count.posts,
        setupCount: _count.setups,
      };
    });

    return listResult(rows, total, page, limit);
  }

  async getUser(id: string) {
    const user = await this.db.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        createdAt: true,
        ...makerSelect,
        subscription: true,
        _count: {
          select: {
            projects: true,
            coOwnedProjects: true,
            posts: true,
            replies: true,
            setups: true,
            articles: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException("کاربر مورد نظر پیدا نشد.");
    const access = await this.rbac.getUserAccess(user.id, user.handle);
    return {
      ...user,
      roles: access.roles,
      roleKeys: access.roleKeys,
      permissions: access.permissions,
      isSuperAdmin: access.isSuperAdmin,
      isAdmin: access.isAdmin,
      canUseAdminMcp: access.canUseAdminMcp,
    };
  }

  async updateUser(id: string, rawInput: unknown) {
    const existing = await this.db.user.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("کاربر مورد نظر پیدا نشد.");

    const { emailVerified, ...fields } = read(adminUserUpdateSchema, rawInput);
    try {
      await this.db.user.update({
        where: { id },
        data: {
          ...fields,
          ...(emailVerified !== undefined
            ? { emailVerifiedAt: emailVerified ? new Date() : null }
            : {}),
        },
      });
      return this.getUser(id);
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("این نام کاربری قبلاً استفاده شده است.");
      throw error;
    }
  }

  async deleteUser(actorId: string, id: string) {
    if (actorId === id) {
      throw new BadRequestException("نمی‌توانید حساب کاربری خودتان را حذف کنید.");
    }
    await this.db.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        include: {
          userRoles: { include: { role: { select: { key: true } } } },
        },
      });
      if (!target) throw new NotFoundException("کاربر مورد نظر پیدا نشد.");

      const isTargetSuperAdmin = target.userRoles.some((item) => item.role.key === "super_admin");
      if (isTargetSuperAdmin) {
        const superAdminCount = await tx.userRole.count({
          where: { role: { key: "super_admin" } },
        });
        if (superAdminCount <= 1) {
          throw new BadRequestException("امکان حذف آخرین سوپر ادمین وجود ندارد.");
        }
      }

      const setupVotes = await tx.setupVote.findMany({
        where: { userId: id },
        select: { setupId: true },
      });
      for (const vote of setupVotes) {
        await tx.setup.updateMany({
          where: { id: vote.setupId, voteCount: { gt: 0 } },
          data: { voteCount: { decrement: 1 } },
        });
      }
      await tx.setupVote.deleteMany({ where: { userId: id } });

      const toolVotes = await tx.toolVote.findMany({
        where: { userId: id },
        select: { toolId: true },
      });
      for (const vote of toolVotes) {
        await tx.tool.updateMany({
          where: { id: vote.toolId, voteCount: { gt: 0 } },
          data: { voteCount: { decrement: 1 } },
        });
      }
      await tx.toolVote.deleteMany({ where: { userId: id } });

      const toolSaves = await tx.toolSave.findMany({
        where: { userId: id },
        select: { toolId: true },
      });
      for (const save of toolSaves) {
        await tx.tool.updateMany({
          where: { id: save.toolId, saveCount: { gt: 0 } },
          data: { saveCount: { decrement: 1 } },
        });
      }
      await tx.toolSave.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });

    return { id, deleted: true };
  }

  async listProjects(query: Record<string, string | undefined>) {
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const where: Prisma.ProjectWhereInput = {
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { slug: { contains: search } },
              { tagline: { contains: search } },
            ],
          }
        : {}),
      ...(query.category ? { category: read(category, query.category) } : {}),
      ...(query.stage
        ? {
            stage:
              query.stage === "open-source"
                ? "open_source"
                : (read(stage, query.stage) as Prisma.EnumStageFilter["equals"]),
          }
        : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    };

    const allowedSort = new Set(["createdAt", "updatedAt", "name", "demoVotes"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "createdAt";

    const [total, items] = await Promise.all([
      this.db.project.count({ where }),
      this.db.project.findMany({
        where,
        include: projectInclude(undefined),
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      items.map((project) => ({
        id: project.id,
        demoVotes: project.demoVotes,
        ...formatProject(project),
      })),
      total,
      page,
      limit,
    );
  }

  async getProject(idOrSlug: string) {
    const project = await this.db.project.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: projectInclude(undefined),
    });
    if (!project) throw new NotFoundException("پروژه مورد نظر پیدا نشد.");
    return {
      id: project.id,
      demoVotes: project.demoVotes,
      ...formatProject(project),
    };
  }

  async updateProject(idOrSlug: string, rawInput: unknown) {
    const existing = await this.db.project.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      select: { id: true, name: true, tagline: true, description: true, tags: true, links: true, aiStack: true, language: true, translations: true },
    });
    if (!existing) throw new NotFoundException("پروژه مورد نظر پیدا نشد.");

    const { stage: nextStage, ...rest } = read(adminProjectUpdateSchema, rawInput);
    const current = projectText(existing);
    const text = planTranslations(existing, {
      name: rest.name ?? current.name, tagline: rest.tagline ?? current.tagline, description: rest.description ?? current.description,
      tags: rest.tags ?? current.tags, links: current.links, skills: current.skills,
    });
    const updated = await this.db.project.update({
      where: { id: existing.id },
      data: {
        ...rest,
        language: text.language,
        translations: translationWrites(existing.id, text),
        ...(nextStage !== undefined
          ? { stage: nextStage === "open-source" ? "open_source" : nextStage }
          : {}),
      },
      include: projectInclude(undefined),
    });

    return {
      id: updated.id,
      demoVotes: updated.demoVotes,
      ...formatProject(updated),
    };
  }

  async deleteProject(idOrSlug: string) {
    const existing = await this.db.project.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      select: { id: true, slug: true },
    });
    if (!existing) throw new NotFoundException("پروژه مورد نظر پیدا نشد.");
    await this.db.project.delete({ where: { id: existing.id } });
    return { id: existing.id, slug: existing.slug, deleted: true };
  }

  async listBlogSubmissions(query: Record<string, string | undefined>) {
    const { page, limit } = paginate(query);
    const status = query.status
      ? read(z.enum(["pending", "approved", "rejected"]), query.status)
      : "pending";
    const where = { status };
    const orderBy = status === "pending"
      ? [{ submittedAt: "asc" as const }, { id: "asc" as const }]
      : [{ decidedAt: "desc" as const }, { id: "desc" as const }];
    // A withdrawal between reads must not change the total for this page.
    const [rows, total] = await this.db.$transaction([
      this.db.blogSubmission.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true, revision: true, status: true, submittedAt: true, decidedAt: true, title: true, summary: true,
          author: { select: { id: true, name: true, handle: true } },
          reviewer: { select: { id: true, name: true, handle: true } },
          article: { select: { slug: true, kind: true, published: true, authorId: true } },
        },
      }),
      this.db.blogSubmission.count({ where }),
    ], { isolationLevel: "Serializable" });
    const data = rows.map(({ article, ...row }) => ({
      ...row,
      liveSlug: article?.published && article.kind === "blog" && article.authorId === row.author.id ? article.slug : null,
    }));
    return listResult(data, total, page, limit);
  }

  async getBlogSubmission(id: string) {
    const draft = await this.db.blogSubmission.findUnique({
      where: { id, status: { in: ["pending", "approved", "rejected"] } },
      select: {
        id: true, revision: true, status: true, submittedAt: true, decidedAt: true, decisionReason: true, baseVersion: true,
        title: true, summary: true, body: true, projectSlug: true, proposedSlug: true,
        author: { select: { id: true, name: true, handle: true } },
        reviewer: { select: { id: true, name: true, handle: true } },
        article: { select: {
          id: true, authorId: true, kind: true, contentVersion: true, published: true,
          slug: true, title: true, summary: true, body: true, projectSlug: true,
        } },
      },
    });
    if (!draft) throw new NotFoundException();
    const { article } = draft;
    const sameBlog = article?.kind === "blog" && article.authorId === draft.author.id;
    if (draft.status === "pending" && article && !sameBlog) {
      throw new ConflictException("The original blog changed.");
    }
    return { ...draft, article: sameBlog && article.published ? article : null };
  }

  reviewBlogSubmission(id: string, input: unknown, access: UserAccess) {
    if (!this.rbac.hasPermission(access, "articles.moderate")) throw new ForbiddenException();
    return reviewBlogSubmission(this.db, id, access.userId, input);
  }

  async listArticles(query: Record<string, string | undefined>) {
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const published = parseBool(query.published);
    const featured = parseBool(query.featured);
    const premium = parseBool(query.premium);
    const kind = query.kind?.trim();

    const where: Prisma.ArticleWhereInput = {
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { slug: { contains: search } },
              { summary: { contains: search } },
            ],
          }
        : {}),
      ...(kind ? { kind } : {}),
      ...(published !== undefined ? { published } : {}),
      ...(featured !== undefined ? { featured } : {}),
      ...(premium !== undefined ? { premium } : {}),
    };

    const allowedSort = new Set(["updatedAt", "createdAt", "title"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "updatedAt";

    const [total, rows] = await Promise.all([
      this.db.article.count({ where }),
      this.db.article.findMany({
        where,
        include: { author: { select: makerSelect }, cover: { select: { id: true } } },
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(rows, total, page, limit);
  }

  async getArticle(idOrSlug: string) {
    const article = await this.db.article.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: { author: { select: makerSelect } },
    });
    if (!article) throw new NotFoundException("مقاله مورد نظر پیدا نشد.");
    return article;
  }

  async saveArticle(authorId: string, rawInput: unknown, intent: "save" | "self-publish" = "save") {
    const data = read(articleInput, rawInput);
    const access = await this.rbac.getUserAccess(authorId);
    const canUpdate = this.rbac.hasPermission(access, "articles.update");
    const selfPublish = intent === "self-publish" && data.kind === "blog" && data.published;
    if (selfPublish && !this.rbac.hasPermission(access, "articles.moderate")) throw new ForbiddenException();
    return saveArticleBySlug(this.db, authorId, data, { canUpdate, selfPublish });
  }

  async updateArticle(idOrSlug: string, rawInput: unknown, actorId: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        const previous = await tx.article.findFirst({
          where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
        });
        if (!previous) throw new NotFoundException("مقاله مورد نظر پیدا نشد.");

        const data = read(articlePatchInput(previous), rawInput);
        assertBlogWriteAllowed(previous, data, actorId, false);
        if (data.projectSlug) {
          const linked = await tx.project.findUnique({
            where: { slug: data.projectSlug },
            select: { id: true },
          });
          if (!linked) throw new BadRequestException("پروژه متصل‌شده پیدا نشد.");
        }
        const article = await tx.article.update({
          // Recheck the exact row snapshot used for validation and approval checks.
          where: {
            id: previous.id,
            authorId: previous.authorId,
            kind: previous.kind,
            published: previous.published,
            contentVersion: previous.contentVersion,
            ...(data.body !== undefined || data.kind !== undefined ? { body: previous.body } : {}),
          },
          data: { ...data, ...blogVersion(previous, data) },
          include: { author: { select: makerSelect } },
        });
        await replaceArticleImageReferences(tx, article);
        if (!previous.published) await queuePublishedArticle(tx, article);
        return article;
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2025") {
        throw new ConflictException("مقاله تغییر کرده است. صفحه را تازه کنید.");
      }
      if (isConflict(error)) throw new ConflictException("مقاله‌ای با این نشانی (slug) وجود دارد.");
      throw error;
    }
  }

  async deleteArticle(idOrSlug: string) {
    const existing = await this.db.article.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      select: { id: true, slug: true },
    });
    if (!existing) throw new NotFoundException("مقاله مورد نظر پیدا نشد.");
    await this.db.article.delete({ where: { id: existing.id } });
    return { id: existing.id, slug: existing.slug, deleted: true };
  }

  async listPosts(query: Record<string, string | undefined>) {
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const hidden = parseBool(query.hidden);
    const featured = parseBool(query.featured);

    const where: Prisma.PostWhereInput = {
      ...(search ? { OR: [{ title: { contains: search } }, { body: { contains: search } }] } : {}),
      ...(query.kind ? { kind: read(postKind, query.kind) } : {}),
      ...(hidden !== undefined ? { hidden } : {}),
      ...(featured !== undefined ? { featured } : {}),
    };

    const allowedSort = new Set(["createdAt", "title"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "createdAt";

    const [total, rows] = await Promise.all([
      this.db.post.count({ where }),
      this.db.post.findMany({
        where,
        include: {
          maker: { select: makerSelect },
          project: { select: { slug: true, name: true } },
          group: { select: { slug: true, name: true } },
          _count: { select: { votes: true, replies: true } },
        },
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map(({ _count, ...post }) => ({
        ...post,
        votes: _count.votes,
        replyCount: _count.replies,
      })),
      total,
      page,
      limit,
    );
  }

  async getPost(id: string) {
    const post = await this.db.post.findUnique({
      where: { id },
      include: {
        maker: { select: makerSelect },
        project: { select: { slug: true, name: true } },
        group: { select: { slug: true, name: true } },
        _count: { select: { votes: true, replies: true } },
      },
    });
    if (!post) throw new NotFoundException("پست مورد نظر پیدا نشد.");
    const { _count, ...rest } = post;
    return { ...rest, votes: _count.votes, replyCount: _count.replies };
  }

  async createPost(authorId: string, rawInput: unknown) {
    const data = read(adminPostCreateSchema, rawInput);
    let projectId: string | undefined;
    if (data.projectSlug) {
      const project = await this.db.project.findUnique({
        where: { slug: data.projectSlug },
        select: { id: true },
      });
      if (!project) throw new NotFoundException("پروژه مورد نظر پیدا نشد.");
      projectId = project.id;
    }
    let groupId: string | undefined;
    if (data.groupSlug) {
      const group = await this.db.communityGroup.findUnique({
        where: { slug: data.groupSlug },
        select: { id: true },
      });
      if (!group) throw new NotFoundException("گروه مورد نظر پیدا نشد.");
      groupId = group.id;
    }

    const created = await this.db.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: {
          kind: data.kind,
          topic: data.topic ?? null,
          title: data.title,
          body: data.body,
          featured: data.featured,
          hidden: data.hidden,
          makerId: authorId,
          projectId,
          groupId,
        },
      });
      await queuePost(tx, post);
      return post;
    });
    return this.getPost(created.id);
  }

  async updatePost(id: string, rawInput: unknown) {
    const existing = await this.db.post.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("پست مورد نظر پیدا نشد.");
    const data = read(adminPostPatchSchema, rawInput);
    await this.db.post.update({ where: { id }, data });
    return this.getPost(id);
  }

  async deletePost(id: string) {
    const existing = await this.db.post.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("پست مورد نظر پیدا نشد.");
    await this.db.post.delete({ where: { id } });
    return { id, deleted: true };
  }

  async listReplies(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.ReplyWhereInput = {
      ...(search ? { body: { contains: search } } : {}),
      ...(query.postId ? { postId: query.postId } : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.reply.count({ where }),
      this.db.reply.findMany({
        where,
        include: {
          maker: { select: makerSelect },
          post: { select: { id: true, title: true } },
          _count: { select: { votes: true, children: true } },
        },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map(({ _count, ...reply }) => ({
        ...reply,
        votes: _count.votes,
        childCount: _count.children,
      })),
      total,
      page,
      limit,
    );
  }

  async deleteReply(id: string) {
    const existing = await this.db.reply.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("پاسخ مورد نظر پیدا نشد.");
    await this.db.reply.delete({ where: { id } });
    return { id, deleted: true };
  }

  async listSetups(query: Record<string, string | undefined>) {
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const where: Prisma.SetupWhereInput = {
      ...(search
        ? {
            OR: [
              { title: { contains: search } },
              { summary: { contains: search } },
              { tools: { contains: search } },
            ],
          }
        : {}),
      ...(query.category
        ? {
            category: read(
              z.enum(["skills", "prompts", "research", "design", "recipes"]),
              query.category,
            ),
          }
        : {}),
    };

    const allowedSort = new Set(["createdAt", "voteCount", "title"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "createdAt";

    const [total, rows] = await Promise.all([
      this.db.setup.count({ where }),
      this.db.setup.findMany({
        where,
        include: { maker: { select: makerSelect } },
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(rows, total, page, limit);
  }

  async getSetup(id: string) {
    const setup = await this.db.setup.findUnique({
      where: { id },
      include: { maker: { select: makerSelect } },
    });
    if (!setup) throw new NotFoundException("ستاپ مورد نظر پیدا نشد.");
    return setup;
  }

  async createSetup(authorId: string, rawInput: unknown) {
    const data = read(setupInput, rawInput);
    return this.db.$transaction(async (tx) => {
      const setup = await tx.setup.create({
        data: { ...data, makerId: authorId },
        include: { maker: { select: makerSelect } },
      });
      await queueSetup(tx, setup);
      return setup;
    });
  }

  async updateSetup(id: string, rawInput: unknown) {
    const existing = await this.db.setup.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("ستاپ مورد نظر پیدا نشد.");
    const data = read(adminSetupPatchSchema, rawInput);
    return this.db.setup.update({
      where: { id },
      data,
      include: { maker: { select: makerSelect } },
    });
  }

  async deleteSetup(id: string) {
    const existing = await this.db.setup.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("ستاپ مورد نظر پیدا نشد.");
    await this.db.setup.delete({ where: { id } });
    return { id, deleted: true };
  }

  async listTools(query: Record<string, string | undefined>) {
    const { page, limit, search, sortBy, sortOrder } = paginate(query);
    const where: Prisma.ToolWhereInput = {
      status: read(toolStatus.default("pending"), query.status),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { tagline: { contains: search } },
              { slug: { contains: search } },
              { description: { contains: search } },
              { company: { contains: search } },
              { sourceSlug: { contains: search } },
              { task: { contains: search } },
            ],
          }
        : {}),
      ...(query.category ? { category: read(toolCategory, query.category) } : {}),
    };

    const allowedSort = new Set(["createdAt", "voteCount", "name", "ratingScore", "popularity", "viewCount", "saveCount"]);
    const orderField = sortBy && allowedSort.has(sortBy) ? sortBy : "createdAt";

    const [total, rows] = await Promise.all([
      this.db.tool.count({ where }),
      this.db.tool.findMany({
        where,
        include: {
          submitter: { select: makerSelect },
          cover: { select: { id: true } },
          features: {
            include: { feature: { select: { slug: true, name: true } } },
            orderBy: [{ feature: { sortOrder: "asc" } }, { featureId: "asc" }],
          },
        },
        orderBy: { [orderField]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(rows, total, page, limit);
  }

  async getTool(id: string) {
    const tool = await this.db.tool.findUnique({
      where: { id },
      include: {
        submitter: { select: makerSelect },
        cover: { select: { id: true } },
        features: {
          include: { feature: { select: { slug: true, name: true } } },
          orderBy: [{ feature: { sortOrder: "asc" } }, { featureId: "asc" }],
        },
      },
    });
    if (!tool) throw new NotFoundException("ابزار مورد نظر پیدا نشد.");
    return tool;
  }

  async getToolsSyncStatus() {
    return { ...await getToolsSyncStatus(this.db), enabled: taaftSyncEnabled() };
  }

  async directoryStatus() {
    return { sources: await directorySourceStatus(this.db) };
  }

  startDirectorySync(rawInput: unknown) {
    const { source, force } = read(adminDirectorySyncSchema, rawInput ?? {});
    const ids = source ? [source] : directorySources.map((item) => item.id);
    // Results, including failures, are stored per run and shown in the status table.
    void (async () => {
      for (const id of ids) await syncDirectorySource(this.db, id, { trigger: "admin", force });
    })().catch((error) => console.error("Directory sync failed:", error instanceof Error ? error.message : error));
    return { started: ids };
  }

  async triggerToolsSync(rawInput: unknown) {
    const options = read(adminToolSyncSchema, rawInput ?? {});
    if (!taaftSyncEnabled()) throw new ConflictException("منبع TAAFT خاموش است. برای روشن‌کردنش TAAFT_SYNC_ENABLED را تنظیم کنید.");
    const running = await this.db.toolSyncRun.findFirst({
      where: { source: "taaft", status: "running", startedAt: { gte: new Date(Date.now() - 15 * 60_000) } },
      select: { id: true },
    });
    if (running) {
      throw new ConflictException("یک همگام‌سازی ابزارها هم‌اکنون در حال اجراست.");
    }
    void runToolsSync(this.db, {
      trigger: "admin",
      maxRequests: options.maxRequests,
      detailLimit: options.detailLimit,
      featureSlug: options.featureSlug,
      waitForMinuteQuota: options.waitForMinuteQuota,
    }).catch((error) => {
      console.error("Admin tools sync failed:", error instanceof Error ? error.message : error);
    });
    return { started: true, options };
  }

  async runToolsSyncNow(rawInput: unknown, trigger = "admin") {
    const options = read(adminToolSyncSchema, rawInput ?? {});
    return runToolsSync(this.db, {
      trigger,
      maxRequests: options.maxRequests,
      detailLimit: options.detailLimit,
      featureSlug: options.featureSlug,
      waitForMinuteQuota: options.waitForMinuteQuota,
    });
  }

  // Admin-created tools skip the review queue unless a status is given.
  async createTool(authorId: string, rawInput: unknown) {
    const { status } = read(adminToolCreateStatus, { status: (rawInput as { status?: unknown } | null)?.status });
    const created = await createTool(this.db, authorId, rawInput, status);
    return this.getTool(created.id);
  }

  async updateTool(id: string, rawInput: unknown) {
    const existing = await this.db.tool.findUnique({ where: { id }, select: { id: true, name: true, website: true } });
    if (!existing) throw new NotFoundException("ابزار مورد نظر پیدا نشد.");
    const { catalogId, ...data } = read(toolPatchInput, rawInput);
    if (data.name !== undefined || data.website !== undefined) {
      const duplicate = await findDuplicateTool(this.db, data.name ?? existing.name, data.website ?? existing.website, id);
      if (duplicate) throw new ConflictException({ message: "This tool is already listed or waiting for review.", slug: duplicate.slug });
    }
    return this.db.tool.update({
      where: { id },
      data: { ...data, ...(catalogId === undefined ? {} : { catalogId: catalogId || null }) },
      include: { submitter: { select: makerSelect } },
    });
  }

  async moderateTool(id: string, rawInput: unknown) {
    const data = read(adminToolPatchSchema, rawInput);
    return this.db.$transaction(async (tx) => {
      const existing = await tx.tool.findUnique({ where: { id }, select: { status: true } });
      if (!existing) throw new NotFoundException("ابزار مورد نظر پیدا نشد.");
      const tool = await tx.tool.update({
        where: { id },
        data,
        include: { submitter: { select: makerSelect } },
      });
      if (existing.status !== "approved") await queuePublishedTool(tx, tool);
      return tool;
    });
  }

  async listGroups(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.CommunityGroupWhereInput = {
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { slug: { contains: search } },
              { description: { contains: search } },
            ],
          }
        : {}),
      ...(query.kind ? { kind: read(z.enum(["topic", "peer"]), query.kind) } : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.communityGroup.count({ where }),
      this.db.communityGroup.findMany({
        where,
        include: {
          owner: { select: makerSelect },
          _count: { select: { members: true, posts: true } },
        },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map(({ _count, ...group }) => ({
        ...group,
        memberCount: _count.members,
        postCount: _count.posts,
      })),
      total,
      page,
      limit,
    );
  }

  async getGroup(idOrSlug: string) {
    const group = await this.db.communityGroup.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: {
        owner: { select: makerSelect },
        members: { include: { user: { select: makerSelect } } },
        _count: { select: { members: true, posts: true } },
      },
    });
    if (!group) throw new NotFoundException("گروه مورد نظر پیدا نشد.");
    const { _count, members, ...rest } = group;
    return {
      ...rest,
      memberCount: _count.members,
      postCount: _count.posts,
      members: members.map((m) => m.user),
    };
  }

  async createGroup(actorId: string, rawInput: unknown) {
    const { ownerHandle, ...data } = read(adminGroupCreateSchema, rawInput);
    let ownerId = actorId;
    if (ownerHandle) {
      const owner = await this.db.user.findUnique({
        where: { handle: ownerHandle },
        select: { id: true },
      });
      if (!owner) throw new NotFoundException("مالک انتخاب‌شده برای گروه پیدا نشد.");
      ownerId = owner.id;
    }

    try {
      const created = await this.db.$transaction(async (tx) => {
        const group = await tx.communityGroup.create({
          data: {
            ...data,
            ownerId,
            members: { create: { userId: ownerId } },
          },
        });
        await queueGroup(tx, group);
        return group;
      });
      return this.getGroup(created.id);
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("گروهی با این نشانی (slug) قبلاً وجود دارد.");
      throw error;
    }
  }

  async updateGroup(idOrSlug: string, rawInput: unknown) {
    const existing = await this.db.communityGroup.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException("گروه مورد نظر پیدا نشد.");
    const data = read(adminGroupPatchSchema, rawInput);

    try {
      await this.db.communityGroup.update({ where: { id: existing.id }, data });
      return this.getGroup(existing.id);
    } catch (error) {
      if (isConflict(error)) throw new ConflictException("گروهی با این نشانی (slug) قبلاً وجود دارد.");
      throw error;
    }
  }

  async deleteGroup(idOrSlug: string) {
    const existing = await this.db.communityGroup.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      select: { id: true, slug: true },
    });
    if (!existing) throw new NotFoundException("گروه مورد نظر پیدا نشد.");
    await this.db.communityGroup.delete({ where: { id: existing.id } });
    return { id: existing.id, slug: existing.slug, deleted: true };
  }

  async listReports(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const resolved = parseBool(query.resolved);

    const where: Prisma.ReportWhereInput = {
      ...(search ? { reason: { contains: search } } : {}),
      ...(resolved !== undefined ? { resolved } : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.report.count({ where }),
      this.db.report.findMany({
        where,
        include: { user: { select: makerSelect } },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const postIds = [...new Set(rows.map((r) => r.postId))];
    const posts = postIds.length
      ? await this.db.post.findMany({
          where: { id: { in: postIds } },
          select: { id: true, title: true, hidden: true, kind: true },
        })
      : [];
    const postMap = new Map(posts.map((p) => [p.id, p]));

    return listResult(
      rows.map((report) => ({
        ...report,
        post: postMap.get(report.postId) ?? null,
      })),
      total,
      page,
      limit,
    );
  }

  async resolveReport(id: string, rawInput: unknown) {
    const existing = await this.db.report.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("گزارش مورد نظر پیدا نشد.");

    const data = read(adminReportPatchSchema, rawInput ?? {});
    return this.db.$transaction(async (tx) => {
      if (data.hidePost !== undefined) {
        await tx.post.updateMany({
          where: { id: existing.postId },
          data: { hidden: data.hidePost },
        });
      }
      return tx.report.update({
        where: { id },
        data: { resolved: data.resolved },
      });
    });
  }

  async deleteReport(id: string) {
    const existing = await this.db.report.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundException("گزارش مورد نظر پیدا نشد.");
    await this.db.report.delete({ where: { id } });
    return { id, deleted: true };
  }

  async getNewsletterOverview() {
    const [activeSubscribers, totalSubscribers, schedule, issues, outbox] = await Promise.all([
      this.db.newsletterSubscriber.count({ where: { active: true } }),
      this.db.newsletterSubscriber.count(),
      this.db.newsletterSchedule.findUnique({ where: { id: "weekly" } }),
      this.db.newsletterIssue.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      this.db.mailDelivery.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    ]);

    return {
      activeSubscribers,
      totalSubscribers,
      schedule,
      issues,
      outbox,
    };
  }

  async listSubscribers(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const active = parseBool(query.active);
    const where: Prisma.NewsletterSubscriberWhereInput = {
      ...(search ? { email: { contains: search } } : {}),
      ...(active !== undefined ? { active } : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.newsletterSubscriber.count({ where }),
      this.db.newsletterSubscriber.findMany({
        where,
        select: { email: true, active: true, createdAt: true },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map((row) => ({ id: row.email, ...row })),
      total,
      page,
      limit,
    );
  }

  async updateSubscriber(email: string, rawInput: unknown) {
    const { active } = read(z.object({ active: z.boolean() }), rawInput);
    const existing = await this.db.newsletterSubscriber.findUnique({ where: { email } });
    if (!existing) throw new NotFoundException("مشترک خبرنامه پیدا نشد.");
    return this.db.newsletterSubscriber.update({
      where: { email },
      data: { active },
      select: { email: true, active: true, createdAt: true },
    });
  }

  async deleteSubscriber(email: string) {
    const existing = await this.db.newsletterSubscriber.findUnique({ where: { email } });
    if (!existing) throw new NotFoundException("مشترک خبرنامه پیدا نشد.");
    await this.db.newsletterSubscriber.delete({ where: { email } });
    return { email, deleted: true };
  }

  async listNewsletterIssues(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.NewsletterIssueWhereInput = {
      ...(search
        ? { OR: [{ subject: { contains: search } }, { body: { contains: search } }] }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.newsletterIssue.count({ where }),
      this.db.newsletterIssue.findMany({
        where,
        include: { _count: { select: { deliveries: true } } },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map(({ _count, ...issue }) => ({
        ...issue,
        deliveryCount: _count.deliveries,
      })),
      total,
      page,
      limit,
    );
  }

  async createNewsletterIssue(rawInput: unknown) {
    const input = read(newsletterCreateSchema, rawInput ?? { mode: "digest" });
    if (input.mode === "custom") {
      return this.db.newsletterIssue.create({
        data: { subject: input.subject, body: input.body },
      });
    }

    const [posts, articles] = await Promise.all([
      this.db.post.findMany({
        where: { hidden: false, createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
        orderBy: { votes: { _count: "desc" } },
        take: 10,
      }),
      this.db.article.findMany({
        where: { published: true },
        select: { title: true, slug: true, kind: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);
    const origin = process.env.PUBLIC_WEB_ORIGIN ?? "http://localhost:3100";
    const body =
      [
        ...posts.map((p) => `${p.title}\n${origin}/community/posts/${p.id}`),
        ...articles.map((a) => `${a.title}\n${origin}${articlePathFor(a)}`),
      ].join("\n\n") || "No published content this week.";
    return this.db.newsletterIssue.create({
      data: { subject: `vhouse weekly · ${tehranDay(new Date())}`, body },
    });
  }

  async updateNewsletterIssue(id: string, rawInput: unknown) {
    const issue = await this.db.newsletterIssue.findUnique({ where: { id } });
    if (!issue) throw new NotFoundException("شماره خبرنامه پیدا نشد.");
    if (issue.sentAt) throw new BadRequestException("فقط پیش‌نویس‌های ارسال‌نشده قابل ویرایش هستند.");
    const data = read(newsletterPatchSchema, rawInput);
    return this.db.newsletterIssue.update({ where: { id }, data });
  }

  async sendNewsletterIssue(id: string) {
    if (process.env.NODE_ENV === "production") {
      throw new BadRequestException("برای ارسال در محیط تولید ابتدا سرویس ارسال ایمیل را پیکربندی کنید.");
    }
    const issue = await this.db.newsletterIssue.findUnique({ where: { id } });
    if (!issue) throw new NotFoundException("شماره خبرنامه پیدا نشد.");
    const subs = await this.db.newsletterSubscriber.findMany({ where: { active: true } });
    const origin = process.env.PUBLIC_WEB_ORIGIN ?? "http://localhost:3100";
    await this.db.$transaction([
      ...subs.map((s) =>
        this.db.mailDelivery.upsert({
          where: { issueId_email: { issueId: id, email: s.email } },
          create: {
            issueId: id,
            email: s.email,
            body: `${issue.body}\n\nUnsubscribe: ${origin}/newsletter?token=${s.token}`,
          },
          update: {},
        }),
      ),
      this.db.newsletterIssue.update({ where: { id }, data: { sentAt: new Date() } }),
    ]);
    return { id, mode: "local-outbox", deliveries: subs.length };
  }

  async deleteNewsletterIssue(id: string) {
    const issue = await this.db.newsletterIssue.findUnique({ where: { id } });
    if (!issue) throw new NotFoundException("شماره خبرنامه پیدا نشد.");
    await this.db.newsletterIssue.delete({ where: { id } });
    return { id, deleted: true };
  }

  async updateNewsletterSchedule(rawInput: unknown) {
    if (process.env.NODE_ENV === "production") {
      throw new BadRequestException("برای زمان‌بندی خودکار در محیط تولید ابتدا سرویس ایمیل را تنظیم کنید.");
    }
    const data = read(newsletterScheduleSchema, rawInput);
    return this.db.newsletterSchedule.upsert({
      where: { id: "weekly" },
      create: { id: "weekly", ...data },
      update: data,
    });
  }

  async listAdvertising(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.AdvertisingRequestWhereInput = {
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { email: { contains: search } },
              { website: { contains: search } },
              { message: { contains: search } },
            ],
          }
        : {}),
      ...(query.status
        ? { status: read(z.enum(["new", "contacted", "accepted", "declined"]), query.status) }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.advertisingRequest.count({ where }),
      this.db.advertisingRequest.findMany({
        where,
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return listResult(rows, total, page, limit);
  }

  async updateAdvertising(id: string, rawInput: unknown) {
    const existing = await this.db.advertisingRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("درخواست تبلیغات پیدا نشد.");
    const data = read(adStatusSchema, rawInput);
    return this.db.advertisingRequest.update({ where: { id }, data });
  }

  async deleteAdvertising(id: string) {
    const existing = await this.db.advertisingRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("درخواست تبلیغات پیدا نشد.");
    await this.db.advertisingRequest.delete({ where: { id } });
    return { id, deleted: true };
  }

  async listSubscriptions(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.SubscriptionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            user: {
              OR: [
                { name: { contains: search } },
                { handle: { contains: search } },
                { email: { contains: search } },
              ],
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.subscription.count({ where }),
      this.db.subscription.findMany({
        where,
        include: { user: { select: { id: true, email: true, ...makerSelect } } },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(
      rows.map((sub) => ({ id: sub.userId, ...sub })),
      total,
      page,
      limit,
    );
  }

  async upsertSubscription(rawInput: unknown) {
    const data = read(subscriptionUpsertSchema, rawInput);
    const user = data.userId
      ? await this.db.user.findUnique({ where: { id: data.userId }, select: { id: true } })
      : await this.db.user.findUnique({ where: { handle: data.handle! }, select: { id: true } });
    if (!user) throw new NotFoundException("کاربر مورد نظر پیدا نشد.");

    const expiresAt =
      data.expiresAt ?? new Date(Date.now() + (data.days ?? 30) * 86400000);

    const sub = await this.db.subscription.upsert({
      where: { userId: user.id },
      create: { userId: user.id, status: data.status, expiresAt },
      update: { status: data.status, expiresAt },
      include: { user: { select: { id: true, email: true, ...makerSelect } } },
    });
    return { id: sub.userId, ...sub };
  }

  async updateSubscription(userId: string, rawInput: unknown) {
    const existing = await this.db.subscription.findUnique({ where: { userId } });
    if (!existing) throw new NotFoundException("اشتراک مورد نظر پیدا نشد.");
    const data = read(subscriptionPatchSchema, rawInput);
    const expiresAt =
      data.expiresAt ??
      (data.days !== undefined ? new Date(Date.now() + data.days * 86400000) : undefined);

    const updated = await this.db.subscription.update({
      where: { userId },
      data: {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      },
      include: { user: { select: { id: true, email: true, ...makerSelect } } },
    });
    return { id: updated.userId, ...updated };
  }

  async deleteSubscription(userId: string) {
    const existing = await this.db.subscription.findUnique({ where: { userId } });
    if (!existing) throw new NotFoundException("اشتراک مورد نظر پیدا نشد.");
    await this.db.subscription.delete({ where: { userId } });
    return { id: userId, userId, deleted: true };
  }

  async listAgentApiKeys(query: Record<string, string | undefined>) {
    const { page, limit, search, sortOrder } = paginate(query);
    const where: Prisma.AgentApiKeyWhereInput = {
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { prefix: { contains: search } },
              { user: { handle: { contains: search } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.agentApiKey.count({ where }),
      this.db.agentApiKey.findMany({
        where,
        select: {
          id: true,
          userId: true,
          name: true,
          prefix: true,
          scopes: true,
          createdAt: true,
          expiresAt: true,
          lastUsedAt: true,
          revokedAt: true,
          user: { select: { id: true, name: true, handle: true } },
        },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(rows, total, page, limit);
  }

  async revokeAgentApiKey(id: string) {
    const key = await this.db.agentApiKey.findUnique({ where: { id } });
    if (!key) throw new NotFoundException("کلید ایجنت پیدا نشد.");
    return this.db.agentApiKey.update({
      where: { id },
      data: { revokedAt: key.revokedAt ?? new Date() },
      select: { id: true, name: true, prefix: true, revokedAt: true },
    });
  }

  async listAgentDrafts(query: Record<string, string | undefined>) {
    const { page, limit, sortOrder } = paginate(query);
    const where: Prisma.AgentDraftWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.agentDraft.count({ where }),
      this.db.agentDraft.findMany({
        where,
        select: {
          id: true,
          userId: true,
          clientId: true,
          kind: true,
          status: true,
          revision: true,
          createdAt: true,
          expiresAt: true,
          result: true,
          user: { select: { id: true, name: true, handle: true } },
        },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return listResult(rows, total, page, limit);
  }
}

@Controller("admin")
export class AdminController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  @Get("me")
  async me(@Req() req: Request) {
    const { user, access } = await this.rbac.requireAdmin(req);
    return {
      id: user.id,
      name: user.name,
      handle: user.handle,
      bio: user.bio,
      avatarMimeType: user.avatarMimeType,
      roles: access.roles,
      roleKeys: access.roleKeys,
      permissions: access.permissions,
      isSuperAdmin: access.isSuperAdmin,
      isAdmin: access.isAdmin,
      canUseAdminMcp: access.canUseAdminMcp,
    };
  }

  @Get("overview")
  async overview(@Req() req: Request) {
    await this.rbac.requireAdmin(req, "dashboard.read");
    return this.admin.overview();
  }

  @Get("rbac/permissions")
  async permissions(@Req() req: Request) {
    await this.rbac.requireAnyPermission(req, ["rbac.manage", "users.read"]);
    return { data: PERMISSION_CATALOG };
  }

  @Get("rbac/roles")
  async roles(@Req() req: Request) {
    await this.rbac.requireAnyPermission(req, ["rbac.manage", "users.read"]);
    const rows = await this.rbac.listRoles();
    return { data: rows, meta: { total: rows.length, page: 1, limit: rows.length || 25 } };
  }

  @Post("rbac/roles")
  async createRole(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "rbac.manage");
    return this.rbac.createRole(body);
  }

  @Patch("rbac/roles/:id")
  async updateRole(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    const { access } = await this.rbac.requireAdmin(req, "rbac.manage");
    return this.rbac.updateRole(id, body, access);
  }

  @Delete("rbac/roles/:id")
  async deleteRole(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "rbac.manage");
    return this.rbac.deleteRole(id);
  }

  @Get("users")
  async users(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "users.read");
    return this.admin.listUsers(query);
  }

  @Get("users/:id")
  async user(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "users.read");
    return this.admin.getUser(id);
  }

  @Patch("users/:id")
  async updateUser(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "users.update");
    return this.admin.updateUser(id, body);
  }

  @Put("users/:id/roles")
  async setUserRoles(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    const { access } = await this.rbac.requireAdmin(req, "rbac.manage");
    const updatedAccess = await this.rbac.setUserRoles(access, id, body);
    return {
      userId: id,
      roles: updatedAccess.roles,
      roleKeys: updatedAccess.roleKeys,
      permissions: updatedAccess.permissions,
      isAdmin: updatedAccess.isAdmin,
      canUseAdminMcp: updatedAccess.canUseAdminMcp,
    };
  }

  @Delete("users/:id")
  async deleteUser(@Param("id") id: string, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "users.delete");
    return this.admin.deleteUser(user.id, id);
  }

  @Get("projects")
  async projects(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "projects.read");
    return this.admin.listProjects(query);
  }

  @Get("projects/:id")
  async project(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "projects.read");
    return this.admin.getProject(id);
  }

  @Patch("projects/:id")
  async updateProject(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "projects.update");
    return this.admin.updateProject(id, body);
  }

  @Delete("projects/:id")
  async deleteProject(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "projects.delete");
    return this.admin.deleteProject(id);
  }

  @Get("blog-submissions")
  async blogSubmissions(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "articles.moderate");
    return this.admin.listBlogSubmissions(query);
  }

  @Get("blog-submissions/:id")
  async blogSubmission(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "articles.moderate");
    return this.admin.getBlogSubmission(id);
  }

  @Post("blog-submissions/:id/review")
  @HttpCode(200)
  async reviewBlogSubmission(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    const { access } = await this.rbac.requireAdmin(req, "articles.moderate");
    return this.admin.reviewBlogSubmission(id, body, access);
  }

  @Get("articles")
  async articles(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "articles.read");
    return this.admin.listArticles(query);
  }

  @Get("articles/:id")
  async article(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "articles.read");
    return this.admin.getArticle(id);
  }

  @Post("articles")
  async createArticle(@Body() body: unknown, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "articles.create");
    return this.admin.saveArticle(user.id, body);
  }

  @Patch("articles/:id")
  async updateArticle(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "articles.update");
    return this.admin.updateArticle(id, body, user.id);
  }

  @Delete("articles/:id")
  async deleteArticle(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "articles.delete");
    return this.admin.deleteArticle(id);
  }

  @Get("posts")
  async posts(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "posts.read");
    return this.admin.listPosts(query);
  }

  @Get("posts/:id")
  async post(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "posts.read");
    return this.admin.getPost(id);
  }

  @Post("posts")
  async createPost(@Body() body: unknown, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "posts.create");
    return this.admin.createPost(user.id, body);
  }

  @Patch("posts/:id")
  async updatePost(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "posts.update");
    return this.admin.updatePost(id, body);
  }

  @Delete("posts/:id")
  async deletePost(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "posts.delete");
    return this.admin.deletePost(id);
  }

  @Get("replies")
  async replies(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "replies.read");
    return this.admin.listReplies(query);
  }

  @Delete("replies/:id")
  async deleteReply(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "replies.delete");
    return this.admin.deleteReply(id);
  }

  @Get("setups")
  async setups(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "setups.read");
    return this.admin.listSetups(query);
  }

  @Get("setups/:id")
  async setup(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "setups.read");
    return this.admin.getSetup(id);
  }

  @Post("setups")
  async createSetup(@Body() body: unknown, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "setups.create");
    return this.admin.createSetup(user.id, body);
  }

  @Patch("setups/:id")
  async updateSetup(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "setups.update");
    return this.admin.updateSetup(id, body);
  }

  @Delete("setups/:id")
  async deleteSetup(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "setups.delete");
    return this.admin.deleteSetup(id);
  }

  @Get("tools")
  async tools(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "tools.read");
    return this.admin.listTools(query);
  }

  @Get("tools/sync")
  async toolsSyncStatus(@Req() req: Request) {
    await this.rbac.requireAnyPermission(req, ["tools.read", "tools.sync"]);
    return this.admin.getToolsSyncStatus();
  }

  @Post("tools/sync")
  @HttpCode(202)
  async triggerToolsSync(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "tools.sync");
    return this.admin.triggerToolsSync(body);
  }

  @Get("directory")
  async directory(@Req() req: Request) {
    await this.rbac.requireAnyPermission(req, ["tools.read", "tools.sync"]);
    return this.admin.directoryStatus();
  }

  @Post("directory/sync")
  @HttpCode(202)
  async syncDirectory(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "tools.sync");
    return this.admin.startDirectorySync(body);
  }

  @Get("tools/:id")
  async tool(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "tools.read");
    return this.admin.getTool(id);
  }

  @Patch("tools/:id")
  async moderateTool(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "tools.moderate");
    return this.admin.moderateTool(id, body);
  }

  @Get("groups")
  async groups(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "groups.read");
    return this.admin.listGroups(query);
  }

  @Get("groups/:id")
  async group(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "groups.read");
    return this.admin.getGroup(id);
  }

  @Post("groups")
  async createGroup(@Body() body: unknown, @Req() req: Request) {
    const { user } = await this.rbac.requireAdmin(req, "groups.create");
    return this.admin.createGroup(user.id, body);
  }

  @Patch("groups/:id")
  async updateGroup(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "groups.update");
    return this.admin.updateGroup(id, body);
  }

  @Delete("groups/:id")
  async deleteGroup(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "groups.delete");
    return this.admin.deleteGroup(id);
  }

  @Get("reports")
  async reports(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "reports.read");
    return this.admin.listReports(query);
  }

  @Patch("reports/:id")
  async resolveReport(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "reports.update");
    return this.admin.resolveReport(id, body);
  }

  @Delete("reports/:id")
  async deleteReport(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "reports.delete");
    return this.admin.deleteReport(id);
  }

  @Get("newsletter/overview")
  async newsletterOverview(@Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.read");
    return this.admin.getNewsletterOverview();
  }

  @Get("newsletter/subscribers")
  async subscribers(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.read");
    return this.admin.listSubscribers(query);
  }

  @Patch("newsletter/subscribers/:email")
  async updateSubscriber(@Param("email") email: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.update");
    return this.admin.updateSubscriber(email, body);
  }

  @Delete("newsletter/subscribers/:email")
  async deleteSubscriber(@Param("email") email: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.delete");
    return this.admin.deleteSubscriber(email);
  }

  @Get("newsletter/issues")
  async newsletterIssues(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.read");
    return this.admin.listNewsletterIssues(query);
  }

  @Post("newsletter/issues")
  async createNewsletterIssue(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.create");
    return this.admin.createNewsletterIssue(body);
  }

  @Patch("newsletter/issues/:id")
  async updateNewsletterIssue(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.update");
    return this.admin.updateNewsletterIssue(id, body);
  }

  @Post("newsletter/issues/:id/send")
  async sendNewsletterIssue(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.manage");
    return this.admin.sendNewsletterIssue(id);
  }

  @Delete("newsletter/issues/:id")
  async deleteNewsletterIssue(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.delete");
    return this.admin.deleteNewsletterIssue(id);
  }

  @Put("newsletter/schedule")
  async updateNewsletterSchedule(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "newsletter.update");
    return this.admin.updateNewsletterSchedule(body);
  }

  @Get("advertising")
  async advertising(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "advertising.read");
    return this.admin.listAdvertising(query);
  }

  @Patch("advertising/:id")
  async updateAdvertising(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "advertising.update");
    return this.admin.updateAdvertising(id, body);
  }

  @Delete("advertising/:id")
  async deleteAdvertising(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "advertising.delete");
    return this.admin.deleteAdvertising(id);
  }

  @Get("subscriptions")
  async subscriptions(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "subscriptions.read");
    return this.admin.listSubscriptions(query);
  }

  @Post("subscriptions")
  async upsertSubscription(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "subscriptions.update");
    return this.admin.upsertSubscription(body);
  }

  @Patch("subscriptions/:userId")
  async updateSubscription(@Param("userId") userId: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "subscriptions.update");
    return this.admin.updateSubscription(userId, body);
  }

  @Delete("subscriptions/:userId")
  async deleteSubscription(@Param("userId") userId: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "subscriptions.delete");
    return this.admin.deleteSubscription(userId);
  }

  @Get("agents/api-keys")
  async agentApiKeys(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "agents.read");
    return this.admin.listAgentApiKeys(query);
  }

  @Delete("agents/api-keys/:id")
  async revokeAgentApiKey(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "agents.manage");
    return this.admin.revokeAgentApiKey(id);
  }

  @Get("agents/drafts")
  async agentDrafts(@Query() query: Record<string, string | undefined>, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "agents.read");
    return this.admin.listAgentDrafts(query);
  }
}
