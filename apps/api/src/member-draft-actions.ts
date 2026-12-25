import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Request } from 'express';
import type { Database } from './database';
import type { Auth } from './auth';
import { PostsController } from './community';
import { postInput, read, replyInput } from './validation';
import { projectOwnedBy } from './projects';
import { publicOrigin } from './agent-oauth';

const projectSlug = z.string().trim().min(1).max(120);
const postFields = z.object({ projectSlug, title: postInput.shape.title, body: postInput.shape.body });
export const communityActionSchemas = {
  comment: postFields.describe('Prepare a new discussion/comment about a public project; publish only after browser review.'),
  feedback_request: postFields.describe('Prepare a request for feedback on your own or co-owned project.'),
  build_update: postFields.describe('Prepare a build update for your own or co-owned project.'),
  reply: z.object({ postId: z.string().trim().min(1).max(120), parentId: z.string().min(1).max(64).nullable().optional(), body: replyInput.shape.body })
    .describe('Prepare a reply to a visible community discussion; optional parentId must belong to the same discussion.'),
};
export type CommunityActionKind = keyof typeof communityActionSchemas;
export function isCommunityAction(kind: string): kind is CommunityActionKind {
  return Object.hasOwn(communityActionSchemas, kind);
}

// Same visibility and maximum depth as the website's POST /hub/posts/:id/thread.
async function replyTarget(db: Database, postId: string, parentId?: string | null) {
  const maker = { select: { name: true, handle: true } } as const;
  const post = await db.post.findFirst({ where: { id: postId, hidden: false }, select: { title: true, makerId: true, maker } });
  if (!post) throw new NotFoundException('Visible post not found.');
  const author = (person: { name: string; handle: string }) => person.name + ' (@' + person.handle + ')';
  const context = {
    discussionTitle: post.title,
    discussionAuthor: author(post.maker),
    replyingTo: author(post.maker),
    discussionUrl: publicOrigin() + '/community/posts/' + encodeURIComponent(postId) + '#replies',
  };
  if (!parentId) return { makerId: post.makerId, context };
  const parent = await db.reply.findFirst({ where: { id: parentId, postId }, select: { id: true, parentId: true, makerId: true, maker } });
  if (!parent) throw new BadRequestException('Parent must belong to this discussion.');
  let current = parent;
  const visited = new Set([parent.id]);
  while (current.parentId) {
    if (visited.size >= 29 || visited.has(current.parentId)) throw new BadRequestException('Start a new reply thread at this depth.');
    const previous = await db.reply.findFirst({ where: { id: current.parentId, postId }, select: { id: true, parentId: true, makerId: true, maker } });
    if (!previous) throw new BadRequestException('The reply thread changed.');
    visited.add(previous.id);
    current = previous;
  }
  return { makerId: parent.makerId, context: { ...context, replyingTo: author(parent.maker) } };
}

export async function validateCommunityTarget(db: Database, userId: string, kind: CommunityActionKind, input: unknown) {
  if (kind === 'reply') {
    const { postId, parentId } = read(communityActionSchemas.reply, input);
    await replyTarget(db, postId, parentId);
    return;
  }
  const { projectSlug } = read(communityActionSchemas[kind], input);
  const project = await db.project.findUnique({ where: { slug: projectSlug }, select: { id: true } });
  if (!project) throw new NotFoundException('Project not found.');
  if (kind !== 'comment' && !await db.project.findFirst({ where: { slug: projectSlug, ...projectOwnedBy(userId) }, select: { id: true } })) {
    throw new ForbiddenException('Only owners or co-owners can prepare this project post.');
  }
}

// Only these raw validated reply fields are authored by the agent. Never persist
// any agent-supplied target context, even if supplied to AgentActions directly.
export async function prepareReplyPayload(db: Database, input: unknown) {
  const { postId, parentId } = read(communityActionSchemas.reply, input);
  const { context } = await replyTarget(db, postId, parentId);
  return { postId, ...(parentId !== undefined ? { parentId } : {}), body: (input as { body: string }).body, replyTarget: context };
}

export async function preserveReplyTarget(db: Database, original: unknown, incoming: unknown) {
  const before = read(communityActionSchemas.reply, original);
  const after = read(communityActionSchemas.reply, incoming);
  if (before.postId !== after.postId || (before.parentId ?? null) !== (after.parentId ?? null)) {
    throw new ConflictException('The reply targets another discussion or person. Prepare a new draft.');
  }
  // Retain original target IDs; regenerate context from current public data, not
  // from the browser. A successful edit creates a new revision for human review.
  return prepareReplyPayload(db, { postId: before.postId, parentId: before.parentId, body: (incoming as { body: string }).body });
}

export async function publishCommunityDraft(db: Database, auth: Auth, user: { id: string; name: string }, kind: CommunityActionKind, input: unknown) {
  if (kind === 'reply') {
    const { postId, parentId, body } = read(communityActionSchemas.reply, input);
    // Re-evaluate target visibility and ancestry inside the same confirmation transaction.
    // A concurrent moderation cannot hide the target between the check and publication:
    // conditional UPDATE locks the same visible parent row through commit in PostgreSQL.
    const visible = await db.post.updateMany({ where: { id: postId, hidden: false }, data: { hidden: false } });
    if (!visible.count) throw new NotFoundException('Visible post not found.');
    const target = await replyTarget(db, postId, parentId);
    const reviewed = (input as { replyTarget?: Record<string, unknown> }).replyTarget;
    // Don't publish if the human-reviewed title or public author identity changed.
    // Old drafts without verified context need a new review as well.
    if (!reviewed || Object.entries(target.context).some(([key, value]) => reviewed[key] !== value)) {
      throw new ConflictException('The reply target changed after review. Refresh the draft or prepare a new one.');
    }
    const reply = await db.reply.create({ data: { postId, parentId, body, makerId: user.id }, select: { id: true } });
    const url = '/community/posts/' + encodeURIComponent(postId) + '#replies';
    if (target.makerId !== user.id) await db.notification.create({ data: { userId: target.makerId, text: user.name + ' replied to your discussion', href: url } });
    return { url, postId, replyId: reply.id };
  }
  const { projectSlug, title, body } = read(communityActionSchemas[kind], input);
  // Recheck ownership at confirmation. The existing website controller also validates build-update ownership.
  await validateCommunityTarget(db, user.id, kind, input);
  const post = await new PostsController(db, auth).create({ projectSlug, title, body, kind: kind === 'build_update' ? 'update' : 'discussion', ...(kind === 'feedback_request' ? { topic: 'feedback' } : {}) }, {} as Request);
  return { url: '/community/posts/' + encodeURIComponent(post.id), postId: post.id };
}
