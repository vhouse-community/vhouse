import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Nodes } from 'mdast';
import type { Article, Prisma } from './generated/prisma/client';
import { markdownDefinitions, parseBlogMarkdown, safeBlogImageUrl } from './blog-markdown';

type Transaction = Prisma.TransactionClient;

export function blogImageIds(body: string) {
  const tree = parseBlogMarkdown(body);
  const definitions = markdownDefinitions(tree);

  const ids = new Set<string>();
  function visit(node: Nodes) {
    const url = node.type === 'image' ? node.url :
      node.type === 'imageReference' ? definitions.get(node.identifier) : undefined;
    if (url && safeBlogImageUrl(url)) ids.add(url.slice('/api/blog-images/'.length));
    if ('children' in node) node.children.forEach(visit);
  }
  visit(tree);
  return [...ids];
}

async function ownedImageIds(tx: Transaction, authorId: string, body: string) {
  const ids = blogImageIds(body);
  if (!ids.length) return ids;
  const owned = await tx.blogImage.findMany({
    where: { id: { in: ids }, authorId }, select: { id: true },
  });
  if (owned.length !== ids.length) throw new BadRequestException('One or more blog images are unavailable.');
  return ids;
}

export async function replaceSubmissionImageReferences(
  tx: Transaction,
  submissionId: string,
  revision: number,
  authorId: string,
  body: string,
) {
  const ids = await ownedImageIds(tx, authorId, body);
  await tx.blogImageReference.deleteMany({ where: { submissionId } });
  if (ids.length) {
    await tx.blogImageReference.createMany({
      data: ids.map(imageId => ({ imageId, submissionId, revision })),
    });
  }
}

export async function replaceArticleImageReferences(
  tx: Transaction,
  article: Pick<Article, 'id' | 'kind' | 'contentVersion' | 'body' | 'authorId'>,
  reviewed?: { id: string; revision: number },
) {
  await tx.blogImageReference.deleteMany({ where: { articleId: article.id } });
  if (article.kind !== 'blog') return;
  const ids = await ownedImageIds(tx, article.authorId, article.body);
  if (reviewed) {
    const references = await tx.blogImageReference.findMany({
      where: { submissionId: reviewed.id }, select: { imageId: true, revision: true },
    });
    const expected = new Set(ids);
    if (references.length !== expected.size ||
        references.some(ref => ref.revision !== reviewed.revision || !expected.has(ref.imageId))) {
      throw new ConflictException('The submitted images changed. Reopen the submission before reviewing.');
    }
  }
  if (ids.length) {
    await tx.blogImageReference.createMany({
      data: ids.map(imageId => ({ imageId, articleId: article.id, contentVersion: article.contentVersion })),
    });
  }
}
