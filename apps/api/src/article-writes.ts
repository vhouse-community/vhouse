import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { z } from 'zod';
import { recordSelfApproval } from './blog-review';
import { replaceArticleImageReferences } from './blog-image-references';
import { Database, isConflict, makerSelect } from './database';
import { Prisma, type Article } from './generated/prisma/client';
import type { articleInput } from './hub';
import { queuePublishedArticle } from './integrations';

const blogContentFields = ['slug', 'title', 'summary', 'body', 'projectSlug', 'kind'] as const;

export function articlePathFor(article: Pick<Article, 'kind' | 'slug'>) {
  return `/${article.kind === 'blog' ? 'blog' : 'stories'}/${encodeURIComponent(article.slug)}`;
}

// Generic saves, PATCHes, kind switches and inherited publish flags cannot bypass blog approval.
export function assertBlogWriteAllowed(
  previous: Article | null,
  changes: Partial<z.infer<typeof articleInput>>,
  actorId: string,
  selfPublish = false,
) {
  const nextKind = changes.kind ?? previous?.kind;
  const nextPublished = changes.published ?? previous?.published ?? false;
  if (previous?.kind !== 'blog' && nextKind !== 'blog') return;

  if (nextKind === 'blog' && nextPublished) {
    if (selfPublish) {
      if (previous && (previous.authorId !== actorId || previous.kind !== 'blog')) {
        throw new ForbiddenException('Only your own blog can be self-published.');
      }
      return;
    }
    if (!previous || previous.kind !== 'blog' || !previous.published || changes.published === true) {
      throw new ForbiddenException('Blogs must be approved before publication.');
    }
    if (blogContentFields.some(key => changes[key] !== undefined && changes[key] !== previous[key])) {
      throw new ForbiddenException('Changes to a published blog must go through review.');
    }
    return;
  }

  if (previous) {
    const contentChanged = blogContentFields.some(key => changes[key] !== undefined && changes[key] !== previous[key]);
    if (contentChanged && previous.authorId !== actorId) {
      throw new ForbiddenException('You cannot modify another author’s blog content directly.');
    }
    if (previous.kind === 'blog' && previous.published && nextKind !== 'blog' && nextPublished) {
      throw new ForbiddenException('Unpublish a blog before changing its content type.');
    }
  }
}

// Staff-only display flags do not invalidate a review of the author's writing.
export function blogVersion(previous: Article, changes: Partial<Article>) {
  if (previous.kind !== 'blog' && changes.kind !== 'blog') return {};
  const keys = ['kind', 'slug', 'title', 'summary', 'body', 'projectSlug', 'published'] as const;
  if (!keys.some(key => changes[key] !== undefined && previous[key] !== changes[key])) return {};
  return {
    contentVersion: { increment: 1 },
    ...(!previous.publishedAt && changes.published && { publishedAt: previous.published ? previous.createdAt : new Date() }),
  };
}

async function versionForSave(
  tx: Prisma.TransactionClient, previous: Article, data: z.infer<typeof articleInput>, selfPublish: boolean,
) {
  const version = blogVersion(previous, data);
  if (!selfPublish || 'contentVersion' in version) return version;

  // An unchanged legacy blog might never have been explicitly approved.
  const recorded = await tx.blogSubmission.findFirst({
    where: {
      articleId: previous.id, reviewerId: previous.authorId, status: 'approved',
      baseVersion: previous.contentVersion - 1,
    },
    select: { id: true },
  });
  return recorded ? {} : {
    contentVersion: { increment: 1 }, publishedAt: previous.publishedAt ?? previous.createdAt,
  };
}

export async function saveArticleBySlug(
  db: Database, authorId: string, data: z.infer<typeof articleInput>,
  { canUpdate, selfPublish = false }: { canUpdate: boolean; selfPublish?: boolean },
) {
  try {
    return await db.$transaction(async tx => {
      const previous = canUpdate ? await tx.article.findUnique({ where: { slug: data.slug } }) : null;
      if (previous && (previous.kind === 'blog' || data.kind === 'blog') && previous.authorId !== authorId) {
        throw new ForbiddenException('You cannot overwrite another author’s blog by slug.');
      }
      assertBlogWriteAllowed(previous, data, authorId, selfPublish);
      if (data.projectSlug && !await tx.project.findUnique({ where: { slug: data.projectSlug }, select: { id: true } })) {
        throw new BadRequestException('Linked product not found.');
      }
      const include = { author: { select: makerSelect } };
      const publication = data.kind === 'blog' && data.published ? { publishedAt: new Date(), contentVersion: 1 } : {};
      // A concurrent insert must never turn a create into an overwrite.
      const article = previous
        ? await tx.article.update({
            where: {
              id: previous.id, authorId: previous.authorId, kind: previous.kind,
              published: previous.published, contentVersion: previous.contentVersion,
            },
            data: { ...data, ...await versionForSave(tx, previous, data, selfPublish) }, include,
          })
        : await tx.article.create({ data: { ...data, ...publication, authorId }, include });
      await replaceArticleImageReferences(tx, article);
      if (selfPublish && article.contentVersion !== previous?.contentVersion) {
        await recordSelfApproval(tx, article, previous?.contentVersion ?? 0);
      }
      if (!previous?.published) await queuePublishedArticle(tx, article);
      return article;
    });
  } catch (error) {
    if (!canUpdate && isConflict(error)) throw new ForbiddenException('مجوز لازم برای ویرایش مقاله موجود را ندارید.');
    if (isConflict(error) || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')) {
      throw new ConflictException('The article changed.');
    }
    throw error;
  }
}
