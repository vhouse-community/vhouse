import {
  BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Inject, NotFoundException,
  Param, Patch, Post, Req, ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Auth } from './auth';
import { validBlogMarkdown } from './blog-markdown';
import { replaceSubmissionImageReferences } from './blog-image-references';
import { Database } from './database';
import { Prisma } from './generated/prisma/client';
import { read } from './validation';

// PostgreSQL text cannot store NUL. Reject it consistently on both providers.
const text = z.string().refine(value => !value.includes('\0'), 'Invalid text.');
const draftFields = z.strictObject({
  title: text.trim().max(160).refine(value => !value || value.length >= 2),
  summary: text.trim().max(600).refine(value => !value || value.length >= 8),
  body: text.trim().max(12000).refine(value => !value || (value.length >= 2 && validBlogMarkdown(value)),
    'Blog body must contain supported Markdown and safe links.'),
  proposedSlug: z.string().regex(/^(?:[a-z0-9-]{2,100})?$/),
  projectSlug: text.trim().max(120),
}, { error: 'Invalid draft fields.' });
const sourceId = text.min(1).max(100);
const clearProject = z.literal('').optional();
const createInput = z.union([
  draftFields.partial(),
  z.strictObject({ articleId: sourceId, projectSlug: clearProject, replaceLegacyVersion: z.int().positive().optional() }),
  z.strictObject({ rejectedSubmissionId: sourceId, projectSlug: clearProject }),
]);
const revisionInput = z.strictObject({ revision: z.int().positive() }, { error: 'Supply only the draft revision.' });
const saveInput = draftFields.partial().extend(revisionInput.shape)
  .refine(input => Object.keys(input).length > 1, 'Supply at least one draft field.');
const completeDraft = z.object(draftFields.shape)
  .refine(fields => fields.title && fields.summary && fields.body, 'A title, summary and body are required.');

const summarySelect = {
  id: true, articleId: true, status: true, revision: true, baseVersion: true,
  title: true, summary: true, proposedSlug: true, projectSlug: true,
  createdAt: true, updatedAt: true, submittedAt: true, decidedAt: true, decisionReason: true,
  article: { select: { authorId: true, kind: true, published: true, slug: true } },
} satisfies Prisma.BlogSubmissionSelect;
const detailSelect = {
  ...summarySelect, body: true, author: { select: { name: true } },
  article: { select: { ...summarySelect.article.select, audioUrl: true } },
} as const;
type Summary = Prisma.BlogSubmissionGetPayload<{ select: typeof summarySelect }>;
type Transaction = Prisma.TransactionClient;

function memberView<T extends Summary>({ article, ...draft }: T, authorId: string) {
  const live = article?.authorId === authorId && article.kind === 'blog' && article.published;
  const audioUrl = live && 'audioUrl' in article ? article.audioUrl : null;
  return { ...draft, liveSlug: live ? article.slug : null, ...('body' in draft && { audioUrl }) };
}

export async function validateSubmission(tx: Transaction, draft: z.infer<typeof completeDraft>) {
  read(completeDraft, draft);
  await checkProject(tx, draft.projectSlug);
}

async function checkProject(tx: Transaction, slug: string | undefined) {
  if (slug && !await tx.project.findUnique({ where: { slug }, select: { id: true } })) {
    throw new BadRequestException('Linked product not found.');
  }
}

function currentArticle({ articleId, baseVersion }: Pick<Summary, 'articleId' | 'baseVersion'>, authorId: string) {
  return {
    articleId, baseVersion,
    ...(articleId && { article: { authorId, kind: 'blog', contentVersion: baseVersion } }),
  };
}

async function updateRevision(
  tx: Transaction,
  where: Prisma.BlogSubmissionWhereInput & { id: string; authorId: string; revision: number; status: 'draft' | 'pending' },
  data: Prisma.BlogSubmissionUpdateManyMutationInput,
) {
  const saved = await tx.blogSubmission.updateMany({ where, data });
  if (!saved.count) throw new ConflictException('This draft changed. Reopen it before continuing.');
  const draft = await tx.blogSubmission.findUniqueOrThrow({
    where: { id: where.id, authorId: where.authorId }, select: detailSelect,
  });
  await replaceSubmissionImageReferences(tx, draft.id, draft.revision, where.authorId, draft.body);
  return draft;
}

async function copySource(tx: Transaction, authorId: string, source: { articleId: string } | { rejectedSubmissionId: string }) {
  const content = { title: true, summary: true, body: true, projectSlug: true } as const;
  if ('rejectedSubmissionId' in source) {
    const rejected = await tx.blogSubmission.findFirst({
      where: { id: source.rejectedSubmissionId, authorId },
      select: { ...content, status: true, articleId: true, baseVersion: true, proposedSlug: true },
    });
    if (!rejected) throw new NotFoundException();
    const { status, ...copy } = rejected;
    if (status !== 'rejected') throw new ConflictException();
    return copy;
  }
  const article = await tx.article.findFirst({
    where: { id: source.articleId, authorId, kind: 'blog' },
    select: { ...content, id: true, slug: true, contentVersion: true },
  });
  if (!article) throw new NotFoundException();
  const { id, slug, contentVersion, ...copy } = article;
  return { ...copy, articleId: id, proposedSlug: slug, baseVersion: contentVersion };
}

async function createDraft(tx: Transaction, authorId: string, input: z.infer<typeof createInput>) {
  if (!('articleId' in input || 'rejectedSubmissionId' in input)) {
    // A proposed slug is never a lookup key for an existing article.
    await checkProject(tx, input.projectSlug);
    const draft = await tx.blogSubmission.create({ data: { ...input, authorId }, select: detailSelect });
    await replaceSubmissionImageReferences(tx, draft.id, draft.revision, authorId, draft.body);
    return draft;
  }
  const { articleId, baseVersion, ...fields } = await copySource(tx, authorId, input);
  if ('replaceLegacyVersion' in input && input.replaceLegacyVersion !== baseVersion) throw new ConflictException();
  if (articleId) {
    if ('rejectedSubmissionId' in input) {
      const target = await tx.article.findFirst({
        where: { id: articleId, authorId, kind: 'blog' }, select: { contentVersion: true },
      });
      if (!target) throw new NotFoundException();
      if (target.contentVersion !== baseVersion) throw new ConflictException();
    }
    // Older copies remain readable for comparison, but cannot block editing a newer publication.
    const current = await tx.blogSubmission.findFirst({
      where: { articleId, authorId, baseVersion, status: { in: ['draft', 'pending'] } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: detailSelect,
    });
    if (current) {
      if (current.status !== 'draft') throw new ConflictException();
      return current;
    }
  }
  // A linked project may have been deleted since the original was written.
  if (input.projectSlug === '') fields.projectSlug = '';
  if ('articleId' in input && !draftFields.shape.body.safeParse(fields.body).success) {
    if (input.replaceLegacyVersion === undefined) throw new BadRequestException('Unsupported legacy blog body.');
    fields.body = '';
  }
  // Check the original without reformatting its Markdown.
  read(draftFields, fields);
  await checkProject(tx, fields.projectSlug);
  const draft = await tx.blogSubmission.create({
    data: { ...fields, authorId, articleId, baseVersion }, select: detailSelect,
  });
  await replaceSubmissionImageReferences(tx, draft.id, draft.revision, authorId, draft.body);
  return draft;
}

@Controller('me/blogs')
export class BlogDraftsController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(Auth) private readonly auth: Auth) {}

  @Get()
  async list(@Req() request: Request) {
    const { id: authorId } = await this.auth.require(request);
    const orderBy = [{ updatedAt: 'desc' as const }, { id: 'desc' as const }];
    const [rows, articles] = await this.db.$transaction([
      this.db.blogSubmission.findMany({ where: { authorId }, select: summarySelect, orderBy }),
      this.db.article.findMany({
        where: { authorId, kind: 'blog' }, orderBy,
        select: { id: true, title: true, slug: true, published: true, updatedAt: true },
      }),
    ]);
    return { items: rows.map(row => memberView(row, authorId)), articles };
  }

  @Get('articles/:id/legacy')
  async legacy(@Req() request: Request, @Param('id') id: string) {
    const { id: authorId } = await this.auth.require(request);
    const article = await this.db.article.findFirst({
      where: { id, authorId, kind: 'blog' }, select: { body: true, contentVersion: true },
    });
    if (!article || draftFields.shape.body.safeParse(article.body).success) throw new NotFoundException();
    return article;
  }

  @Get(':id')
  async get(@Req() request: Request, @Param('id') id: string) {
    const { id: authorId } = await this.auth.require(request);
    const draft = await this.db.blogSubmission.findFirst({ where: { id, authorId }, select: detailSelect });
    if (!draft) throw new NotFoundException();
    return memberView(draft, authorId);
  }

  @Post()
  async create(@Req() request: Request, @Body() input: unknown) {
    const { id: authorId } = await this.auth.require(request);
    const data = read(createInput, input);
    const draft = await this.write(tx => createDraft(tx, authorId, data));
    return memberView(draft, authorId);
  }

  @Patch(':id')
  async save(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const { id: authorId } = await this.auth.require(request);
    const { revision, ...changes } = read(saveInput, input);
    const draft = await this.write(async tx => {
      const existing = await tx.blogSubmission.findFirst({
        where: { id, authorId }, select: { articleId: true, baseVersion: true, projectSlug: true },
      });
      if (!existing) throw new NotFoundException();
      if (existing.articleId && changes.proposedSlug !== undefined) throw new BadRequestException();
      await checkProject(tx, changes.projectSlug ?? existing.projectSlug);
      return updateRevision(tx, { id, authorId, revision, status: 'draft', ...currentArticle(existing, authorId) },
        { ...changes, revision: { increment: 1 } });
    });
    return memberView(draft, authorId);
  }

  @Post(':id/submit')
  @HttpCode(200)
  async submit(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const { id: authorId } = await this.auth.require(request);
    if (process.env.BLOG_SUBMISSIONS_ENABLED !== 'true') {
      throw new ServiceUnavailableException('Blog submissions are currently disabled.');
    }
    const { revision } = read(revisionInput, input);
    const pending = await this.write(async tx => {
      const draft = await tx.blogSubmission.findFirst({ where: { id, authorId } });
      if (!draft) throw new NotFoundException();
      if (draft.status !== 'draft' || draft.revision !== revision) throw new ConflictException();
      await validateSubmission(tx, draft);
      return updateRevision(tx, { id, authorId, revision, status: 'draft', ...currentArticle(draft, authorId) },
        { status: 'pending', submittedAt: new Date() });
    });
    return memberView(pending, authorId);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  async withdraw(@Req() request: Request, @Param('id') id: string, @Body() input: unknown) {
    const { id: authorId } = await this.auth.require(request);
    const { revision } = read(revisionInput, input);
    const draft = await this.write(async tx => {
      const owned = await tx.blogSubmission.findFirst({ where: { id, authorId }, select: { id: true } });
      if (!owned) throw new NotFoundException();
      // Even a stale article or a deleted project must not prevent withdrawal.
      return updateRevision(tx, { id, authorId, revision, status: 'pending' },
        { status: 'draft', submittedAt: null, revision: { increment: 1 } });
    });
    return memberView(draft, authorId);
  }

  private async write<T>(work: (tx: Transaction) => Promise<T>) {
    try {
      return await this.db.$transaction(work, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('The draft changed. Please retry.');
      }
      throw error;
    }
  }
}
