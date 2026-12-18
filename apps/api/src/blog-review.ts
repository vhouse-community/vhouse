import { ConflictException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { validateSubmission } from './blog-drafts';
import { replaceArticleImageReferences, replaceSubmissionImageReferences } from './blog-image-references';
import type { Database } from './database';
import { Prisma, type Article, type BlogSubmission } from './generated/prisma/client';
import { queuePublishedArticle } from './integrations';
import { read } from './validation';

type Transaction = Prisma.TransactionClient;
const revision = z.int().positive();
const reviewInput = z.discriminatedUnion('decision', [
  z.strictObject({ revision, decision: z.literal('approve') }),
  z.strictObject({
    revision, decision: z.literal('reject'),
    reason: z.string().trim().min(1).max(2000).refine(value => !value.includes('\0')),
  }),
]);

function receipt(row: BlogSubmission) {
  const { id, articleId, revision, status, reviewerId, decidedAt, decisionReason } = row;
  return { id, articleId, revision, status, reviewerId, decidedAt, decisionReason };
}

function contentOf({ title, summary, body, projectSlug }: Article | BlogSubmission) {
  return { title, summary, body, projectSlug };
}

async function availableSlug(tx: Transaction, draft: BlogSubmission) {
  const title = draft.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = draft.proposedSlug || title.slice(0, 90);
  const suffix = draft.id.slice(-8);
  let slug = base.length >= 2 ? base : 'blog-' + suffix;
  // A proposal can only name a new row, never select an existing article.
  for (let n = 1; await tx.article.findUnique({ where: { slug }, select: { id: true } }); n++) {
    slug = (base.slice(0, 80) || 'blog') + '-' + suffix + (n === 1 ? '' : '-' + n);
  }
  return slug;
}

async function publish(tx: Transaction, draft: BlogSubmission, previous: Article | null, decidedAt: Date) {
  await validateSubmission(tx, draft);
  const data = {
    ...contentOf(draft), published: true,
    publishedAt: previous?.publishedAt ?? (previous?.published ? previous.createdAt : decidedAt),
  };
  const article = previous
    ? await tx.article.update({
        where: { id: previous.id, authorId: draft.authorId, kind: 'blog', contentVersion: draft.baseVersion },
        data: { ...data, contentVersion: { increment: 1 } },
      })
    : await tx.article.create({
        data: { ...data, authorId: draft.authorId, kind: 'blog', slug: await availableSlug(tx, draft), contentVersion: 1 },
      });
  await replaceArticleImageReferences(tx, article, draft);
  if (!previous?.published) await queuePublishedArticle(tx, article);
  return article.id;
}

async function decide(tx: Transaction, id: string, reviewerId: string, input: z.infer<typeof reviewInput>) {
  const draft = await tx.blogSubmission.findUnique({ where: { id } });
  if (!draft) throw new NotFoundException();
  if (draft.revision !== input.revision) throw new ConflictException('The submission changed.');
  const status = input.decision === 'approve' ? 'approved' : 'rejected';
  const decisionReason = input.decision === 'reject' ? input.reason : null;
  if (draft.status !== 'pending') {
    // A retry returns the original decision even if the article was later unpublished.
    if (draft.status === status && draft.reviewerId === reviewerId && draft.decisionReason === decisionReason) {
      return receipt(draft);
    }
    throw new ConflictException('This revision is no longer pending.');
  }

  const decidedAt = new Date();
  const claimed = await tx.blogSubmission.updateMany({
    where: { id, revision: input.revision, status: 'pending' },
    data: { status, reviewerId, decisionReason, decidedAt },
  });
  if (!claimed.count) throw new ConflictException('The submission changed.');

  const previous = draft.articleId ? await tx.article.findUnique({
    where: { id: draft.articleId, authorId: draft.authorId, kind: 'blog', contentVersion: draft.baseVersion },
  }) : null;
  if (draft.articleId && !previous) throw new ConflictException('The original blog changed.');
  const articleId = input.decision === 'approve' ? await publish(tx, draft, previous, decidedAt) : draft.articleId;
  if (articleId !== draft.articleId) await tx.blogSubmission.update({ where: { id }, data: { articleId } });
  return receipt({ ...draft, articleId, status, reviewerId, decisionReason, decidedAt });
}

export async function reviewBlogSubmission(db: Database, id: string, reviewerId: string, raw: unknown) {
  const input = read(reviewInput, raw);
  // Retry from a new snapshot after a competing decision or a concurrent slug allocation.
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(tx => decide(tx, id, reviewerId, input), { isolationLevel: 'Serializable' });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      if (error.code === 'P2034' || error.code === 'P2002') {
        if (attempt < 2) continue;
      } else if (error.code !== 'P2025') throw error;
      throw new ConflictException('The submission or article changed.');
    }
  }
}

export async function recordSelfApproval(tx: Transaction, article: Article, baseVersion: number) {
  const decidedAt = new Date();
  const snapshot = await tx.blogSubmission.create({ data: {
    ...contentOf(article), articleId: article.id, proposedSlug: article.slug, baseVersion,
    authorId: article.authorId, reviewerId: article.authorId, status: 'approved', submittedAt: decidedAt, decidedAt,
  } });
  await replaceSubmissionImageReferences(tx, snapshot.id, snapshot.revision, snapshot.authorId, snapshot.body);
}
