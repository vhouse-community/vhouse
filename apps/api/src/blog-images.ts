import {
  BadRequestException, Body, Controller, Get, HttpException, Inject, NotFoundException, OnModuleDestroy, OnModuleInit, Param,
  Post, Req, Res, StreamableFile,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { Auth } from './auth';
import { Database } from './database';
import { Prisma } from './generated/prisma/client';
import { RbacService } from './rbac';
import { read } from './validation';

const maxUploadBytes = 2_500_000;
const maxEncodedLength = Math.ceil(maxUploadBytes / 3) * 4;
const maxDecodedPixels = 24_000_000;
const maxDimension = 6_000;
const maxDailyUploads = 100;
const imageInput = z.strictObject({
  data: z.string().min(16).max(maxEncodedLength),
});

async function normalizeImage(encoded: string) {
  const input = Buffer.from(encoded, 'base64');
  if (!input.length || input.length > maxUploadBytes || input.toString('base64') !== encoded) {
    throw new BadRequestException('Choose a valid image smaller than 2.5 MB.');
  }

  try {
    const metadata = await sharp(input, { failOn: 'error', limitInputPixels: maxDecodedPixels, sequentialRead: true }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) !== 1 ||
        !metadata.width || !metadata.height || metadata.width > maxDimension || metadata.height > maxDimension ||
        metadata.width * metadata.height > maxDecodedPixels) {
      throw new BadRequestException('Use a single-frame JPEG, PNG or WebP image within the size limits.');
    }
    const { data, info } = await sharp(input, { failOn: 'error', limitInputPixels: maxDecodedPixels, sequentialRead: true })
      .rotate()
      .resize({ width: 2_400, height: 2_400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 3 })
      .toBuffer({ resolveWithObject: true });
    if (data.length > 1_500_000) throw new BadRequestException('The optimized image is too large.');
    return { data, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException('The uploaded file is not a supported image.');
  }
}

export async function pruneUnreferenced(db: Database, now = new Date()) {
  await db.blogImage.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) }, references: { none: {} } },
  });
}

@Controller('me/blog-images')
export class BlogImageUploadController implements OnModuleInit, OnModuleDestroy {
  private cleanupTimer?: ReturnType<typeof setInterval>;

  constructor(@Inject(Database) private readonly db: Database, @Inject(Auth) private readonly auth: Auth) {}

  onModuleInit() {
    void pruneUnreferenced(this.db).catch(() => undefined);
    this.cleanupTimer = setInterval(() => { void pruneUnreferenced(this.db).catch(() => undefined); }, 24 * 60 * 60 * 1000);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  @Post()
  async upload(@Req() request: Request, @Body() body: unknown) {
    const { id: authorId } = await this.auth.require(request);
    const { data: encoded } = read(imageInput, body);
    const normalized = await normalizeImage(encoded);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    for (let attempt = 0; ; attempt++) {
      try {
        const image = await this.db.$transaction(async tx => {
          const count = await tx.blogImage.count({ where: { authorId, createdAt: { gte: since } } });
          if (count >= maxDailyUploads) throw new HttpException('The daily image upload limit has been reached.', 429);
          return tx.blogImage.create({
            data: { authorId, ...normalized }, select: { id: true, width: true, height: true },
          });
        }, { isolationLevel: 'Serializable' });
        return { ...image, url: `/api/blog-images/${image.id}` };
      } catch (error) {
        if (attempt < 2 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') continue;
        throw error;
      }
    }
  }
}

@Controller('blog-images')
export class BlogImageReadController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Auth) private readonly auth: Auth,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  @Get(':id')
  async readImage(@Param('id') id: string, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const user = await this.auth.current(request);
    const image = /^[A-Za-z0-9_-]{8,64}$/.test(id) ? await this.db.blogImage.findUnique({
      where: { id }, select: {
        authorId: true,
        data: true,
        references: { select: {
          contentVersion: true, revision: true,
          article: { select: { kind: true, published: true, premium: true, contentVersion: true } },
          submission: { select: { status: true, revision: true } },
        } },
      },
    }) : null;
    if (!image) throw new NotFoundException();

    let permitted = Boolean(user && image.authorId === user.id);
    const access = user ? await this.rbac.getUserAccess(user.id, user.handle) : null;
    const canReadAdmin = Boolean(access && this.rbac.hasPermission(access, 'articles.read'));
    const canModerate = Boolean(access && this.rbac.hasPermission(access, 'articles.moderate'));
    const currentArticles = image.references.flatMap(reference => {
      const article = reference.article;
      return article && article.kind === 'blog' && reference.contentVersion === article.contentVersion ? [article] : [];
    });
    const reviewedSubmission = image.references.some(({ submission, revision }) =>
      submission && ['pending', 'approved', 'rejected'].includes(submission.status) && submission.revision === revision);
    if (reviewedSubmission && canModerate) permitted = true;
    if (currentArticles.some(article => article.published && !article.premium)) permitted = true;
    if (currentArticles.some(article => !article.published) && canReadAdmin) permitted = true;
    if (!permitted && currentArticles.some(article => article.published && article.premium)) {
      if (canReadAdmin) permitted = true;
      else if (user) {
        const subscription = await this.db.subscription.findUnique({ where: { userId: user.id } });
        permitted = Boolean(subscription && ['trial', 'active'].includes(subscription.status) && subscription.expiresAt > new Date());
      }
    }
    if (!permitted) throw new NotFoundException();
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Disposition', 'inline; filename="blog-image.webp"');
    return new StreamableFile(Buffer.from(image.data), { type: 'image/webp', length: image.data.byteLength });
  }
}
