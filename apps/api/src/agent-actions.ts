import { telegramInvite } from './project-invitation';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { Auth, AuthController, profileUpdate } from './auth';
import { Database, makerSelect } from './database';
import { ProjectsController, projectOwnedBy } from './projects';
import { newProjectImage, projectInput, read } from './validation';
import { changedFields, detectLanguage, projectLanguage, projectText, requireEveryLanguage, stackSkills, type ProjectLink } from './project-translations';
import { publicOrigin } from './agent-oauth';
import { communityActionSchemas, isCommunityAction, validateCommunityTarget, prepareReplyPayload, isGeneralPost, prepareGeneralPostPayload, publishCommunityDraft } from './member-draft-actions';
import { socialActionSchemas, isSocialAction, prepareSocialPayload, publishSocialDraft } from './member-social-actions';
import { fallbackHarnesses, fallbackModels } from './catalog';
import type { Prisma } from './generated/prisma/client';

import { DeploymentConnections } from './deployments/connections';
import { HostingError } from './deployments/http';
import { validateNewProjectImages, validateUploadedImage } from './media-validation';
import { deploymentReview, reviewServices, enqueueReviewedDeployment } from './deployments/review';

const id = z.string().min(1).max(120);
// Existing clients may still send a full project. Omitted fields now mean unchanged.
// Validate cross-field rules on the merged full project at preparation and confirmation.
const projectPatch = z.object(projectInput.shape).partial().strict().refine(value => Object.keys(value).length > 0, { error: 'Provide at least one project field.' });

export const actionSchemas = {
  deployment: deploymentReview,
  project: projectInput,
  project_update: z.object({ slug: id, project: projectPatch }),
  project_delete: z.object({ slug: id }),
  profile: profileUpdate,
  ...communityActionSchemas,
  ...socialActionSchemas,
} satisfies Record<string,z.ZodType>;
export type ActionKind = keyof typeof actionSchemas;
export const actionKind = z.enum(Object.keys(actionSchemas) as [ActionKind,...ActionKind[]]);
const canonical = (v: unknown): string => v && typeof v === 'object' ? Array.isArray(v) ? '['+v.map(canonical).join(',')+']' : '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical((v as Record<string,unknown>)[k])).join(',')+'}' : JSON.stringify(v);
const fingerprint = (kind: string, value: unknown) => createHash('sha256').update(kind+':'+canonical(value)).digest('hex');
/** Keep imageCount for older clients; distinguish the public gallery from its icon. */
function imageSummary(images?: readonly { kind?: string | null }[]) {
  const all = images ?? [];
  return { imageCount: all.length, screenshotCount: all.filter(image => image.kind !== 'icon').length,
    hasIcon: all.some(image => image.kind === 'icon') };
}
const inputJson = (data: unknown) => JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;

// The browser may edit a draft's fields, but cannot change its original project or base version.
export function preserveProjectUpdateBase(original: unknown, incoming: unknown) {
  const source = original as Record<string, unknown>;
  const update = read(actionSchemas.project_update, incoming);
  if (update.slug !== source.slug) throw new ConflictException('The draft targets another project. Prepare a new draft.');
  // Store raw fields, not Zod's transformed defaults or image bytes.
  return { slug: source.slug, project: (incoming as { project: unknown }).project,
    ...(typeof source._baseProjectUpdatedAt === 'string' ? { _baseProjectUpdatedAt: source._baseProjectUpdatedAt } : {}) };
}

function mergeProjectPatch(existing: {
  name:string; tagline:string; description:string; category:string; businessModel:string; monthlyRevenue:number|null;
  revenueCurrency:string; monthlyEstimates:unknown; businessCategory:string; kind:string|null; stage:string; website:string;
  repositoryUrl:string|null; links:unknown; aiStack:unknown; tags:unknown;
}, patch: unknown) {
  return {
    name:existing.name, tagline:existing.tagline, description:existing.description, category:existing.category,
    businessModel:existing.businessModel, monthlyRevenue:existing.monthlyRevenue, revenueCurrency:existing.revenueCurrency,
    monthlyEstimates:existing.monthlyEstimates ?? undefined, businessCategory:existing.businessCategory,
    kind:existing.kind, stage:existing.stage === 'open_source' ? 'open-source' : existing.stage,
    website:existing.website, repositoryUrl:existing.repositoryUrl, links:existing.links, aiStack:existing.aiStack,
    tags:existing.tags, ...(patch as Record<string, unknown>),
  };
}

export const draftImageInput = z.object({
  draftId: id.describe('The draft ID from the vhouse review link or prepare_project result.'),
  images: z.array(newProjectImage).min(1).max(5),
});
type DraftImageUpload = z.infer<typeof draftImageInput>;
type StoredDraftImage = { id: string; kind?: string | null } | { data: string; kind?: string | null };

type ProjectPreparation = { clientName?: string; model?: string };

function suggestedAiStack({ clientName, model }: ProjectPreparation) {
  const name = clientName?.trim().toLowerCase();
  const harness = name && fallbackHarnesses.find(tool => tool.name.toLowerCase() === name || tool.id === name);
  const stack = harness ? [{ id: harness.id, name: harness.name, kind: 'harness' as const }] : [];
  if (!model) return stack;
  const search = model.toLowerCase();
  const known = fallbackModels.find(tool => tool.id.toLowerCase() === search || tool.name.toLowerCase() === search);
  return [...stack, {
    id: known?.id ?? `custom/model/${search.replace(/\s+/g, '-')}`,
    name: known?.name ?? model,
    kind: 'model' as const,
  }];
}

@Injectable()
export class AgentActions {
  constructor(@Inject(Database) private readonly db: Database, @Inject(DeploymentConnections) private readonly deploymentConnections: DeploymentConnections) {}

  private async deploymentPreflight(userId: string, payload: unknown) {
    const targets = await reviewServices(this.db, userId, payload);
    try {
      for (const provider of new Set(['github', ...targets.map(target => target.provider)])) {
        await this.deploymentConnections.token(userId, provider as 'github' | 'railway' | 'cloudflare');
      }
    } catch (error) {
      if (error instanceof HostingError) throw new ConflictException(error.code === 'reconnect_required'
        ? 'Reconnect your hosting account in V-House before reviewing this deployment.'
        : 'Hosting connection unavailable. Check your connection in V-House and try again.');
      throw error;
    }
  }

  async validate(kind: ActionKind, payload: unknown) {
    const parsed = read(actionSchemas[kind] as z.ZodType, payload);
    if (kind === 'project') await validateNewProjectImages((parsed as z.infer<typeof projectInput>).images);
    else if (kind === 'project_update') await validateNewProjectImages((parsed as { project: z.infer<typeof projectInput> }).project.images);
    else if (kind === 'profile') {
      const avatar = (parsed as z.infer<typeof profileUpdate>).avatar;
      if (avatar) await validateUploadedImage(avatar);
    }
  }

  async prepare(userId: string, clientId: string, kind: ActionKind, payload: unknown, key: string, preparation?: ProjectPreparation) {
    await this.validate(kind, payload);
    if (kind === 'deployment') await this.deploymentPreflight(userId, payload);
    let storedPayload = payload;
    if (kind === 'project') {
      const { language, translations, links = [], ...project } = read(projectInput, payload);
      requireEveryLanguage({ ...project, links, skills: stackSkills(project.aiStack) }, language, translations);
    }
    if (kind === 'reply') storedPayload = await prepareReplyPayload(this.db, payload);
    else if (isGeneralPost(kind)) storedPayload = await prepareGeneralPostPayload(this.db,kind,payload);
    else if (isSocialAction(kind)) storedPayload = await prepareSocialPayload(this.db, userId, kind, payload);
    else if (isCommunityAction(kind)) await validateCommunityTarget(this.db, userId, kind, payload);
    if (kind === 'project' && preparation) {
      const project = payload as Record<string, unknown>;
      if (project.aiStack === undefined) {
        const aiStack = suggestedAiStack(preparation);
        if (aiStack.length) storedPayload = { ...project, aiStack };
      }
    }
    if (kind === 'project_update' || kind === 'project_delete') {
      const slug = (payload as {slug:string}).slug;
      const project = await this.db.project.findFirst({
        where: { slug, ...projectOwnedBy(userId) },

      });
      if (!project) throw new ForbiddenException('Only project owners can prepare this change.');
      if (kind === 'project_update') {
        const patch = (payload as { project: unknown }).project;
        const { language, translations, links, ...input } = read(projectInput, mergeProjectPatch(project, patch));
        const next = { ...input, links: links ?? project.links as ProjectLink[], skills: stackSkills(input.aiStack) };
        const changed = changedFields(projectText(project), next);
        const current = projectLanguage(project);
        const target = language ?? (changed.includes('tagline') || changed.includes('description') ? detectLanguage(next) : current);
        // Moving to another language needs every field again, because the stored translations are in the wrong ones.
        if (target !== current) requireEveryLanguage(next, target, translations);
        else if (changed.length) requireEveryLanguage(next, target, translations, changed);
        if (project.makerId !== userId && Object.hasOwn(patch as object, 'coOwnerHandles')) throw new ForbiddenException('Only the primary project owner can change co-owners.');
        storedPayload = { slug, project: patch, _baseProjectUpdatedAt: project.updatedAt.toISOString() };
      }
      if (kind === 'project_delete') {
        if (project.makerId !== userId) throw new ForbiddenException('Only the primary project owner can delete it.');
        storedPayload = { slug, name: project.name };
      }
    }
    const where = { userId_clientId_idempotencyKey: { userId, clientId, idempotencyKey: key } };
    const requestHash = fingerprint(kind, preparation?.model ? { payload, model: preparation.model } : payload);
    const draft = await this.db.agentDraft.upsert({ where, update: {}, create: { userId, clientId, kind, payload: inputJson(storedPayload), requestHash, idempotencyKey: key, expiresAt: new Date(Date.now()+7*86400000) } });
    if (draft.kind !== kind || (draft.requestHash || fingerprint(draft.kind,draft.payload)) !== requestHash) throw new ConflictException('This request key belongs to a different draft.');
    const result = {
      id: draft.id,
      status: draft.status,
      revision: draft.revision,
      reviewUrl: `${publicOrigin()}/mcp/drafts/${draft.id}`,
      expiresAt: draft.expiresAt,
      result: draft.result,
    };
    if (kind !== 'project') return result;
    const { images } = draft.payload as { images?: StoredDraftImage[] };
    return {
      ...result, ...imageSummary(images),
      ...(draft.status === 'pending' && draft.expiresAt > new Date()
        ? { nextStep: 'After the member confirms in the browser, call read_draft_status with this draft ID. Share the published project link and any optional community invitation in their language.' }
        : {}),
      ...(draft.status === 'published' ? { telegramInvite } : {}),
    };
  }

  async attachProjectImages(userId: string, { draftId, images }: DraftImageUpload) {
    const draft = await this.db.agentDraft.findFirst({
      where: { id: draftId, userId, kind: { in: ['project', 'project_update'] } },
    });
    if (!draft) throw new NotFoundException('Project draft not found.');
    if (draft.status !== 'pending' || draft.expiresAt <= new Date()) {
      throw new ConflictException('Only a pending project draft can receive images.');
    }

    const payload = draft.payload as Record<string, unknown>;
    const isUpdate = draft.kind === 'project_update';
    const project = isUpdate ? payload.project as Record<string, unknown> : payload;
    let currentImages = project.images as StoredDraftImage[] | undefined;
    if (isUpdate && currentImages === undefined) {
      const currentProject = await this.db.project.findFirst({
        where: { slug: read(id, payload.slug), ...projectOwnedBy(userId) },
        select: { images: { select: { id: true, kind: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] } },
      });
      if (!currentProject) throw new NotFoundException('Project not found.');
      currentImages = currentProject.images;
    }
    const updatedImages = [...(currentImages ?? [])];
    for (const { data, kind } of images) {
      const encoded = data.data.toString('base64');
      if (updatedImages.some(image => 'data' in image && image.data === encoded && (image.kind ?? null) === (kind ?? null))) continue;
      const image = { data: encoded, kind };
      if (kind === 'cover') updatedImages.unshift(image);
      else updatedImages.push(image);
    }
    const reviewUrl = `${publicOrigin()}/mcp/drafts/${draft.id}`;
    const summary = imageSummary(updatedImages);
    if (summary.imageCount === (currentImages?.length ?? 0)) return { id: draft.id, revision: draft.revision, ...summary, reviewUrl };

    const updatedProject = { ...project, images: updatedImages };
    const updatedPayload = isUpdate ? { ...payload, project: updatedProject } : updatedProject;
    await this.validate(read(actionKind, draft.kind), updatedPayload);
    const changed = await this.db.agentDraft.updateMany({
      where: { id: draft.id, userId, status: 'pending', revision: draft.revision, expiresAt: { gt: new Date() } },
      data: { payload: inputJson(updatedPayload), revision: { increment: 1 } },
    });
    if (!changed.count) throw new ConflictException('The draft changed. Retry with the latest draft.');
    return { id: draft.id, revision: draft.revision + 1, ...summary, reviewUrl };
  }

  async confirm(userId: string, draftId: string, revision: number) {
    const candidate = await this.db.agentDraft.findFirst({where:{id:draftId,userId,status:'pending',revision,expiresAt:{gt:new Date()}}});
    if (candidate?.kind === 'deployment') await this.deploymentPreflight(userId,candidate.payload);
    return this.db.$transaction(async tx => {
      const draft = await tx.agentDraft.findFirst({ where: { id: draftId, userId } });
      if (!draft) throw new NotFoundException();
      if (draft.status === 'published') return draft.result;
      if (draft.status !== 'pending' || draft.expiresAt <= new Date() || draft.revision !== revision) throw new ConflictException('The draft changed or expired. Refresh and review it again.');
      const claimed = await tx.agentDraft.updateMany({ where: { id: draftId, userId, status: 'pending', revision }, data: { status: 'publishing' } });
      if (!claimed.count) throw new ConflictException('The draft changed. Refresh and review it again.');
      // Existing controller behavior is reused within the SAME transaction as confirmation.
      const db = new Proxy(tx, { get(target, prop) { if (prop === '$transaction') return async (work: ((db: unknown)=>unknown) | Promise<unknown>[]) => typeof work === 'function' ? work(db) : Promise.all(work); return Reflect.get(target, prop); } }) as unknown as Database;
      const result = await this.execute(db, userId, draft.kind as ActionKind, draft.payload, draft.id);
      const saved = inputJson(result ?? { ok:true });
      await tx.agentDraft.update({ where: { id: draftId }, data: { status: 'published', result: saved } });
      return saved;
    }, { timeout: 15000 });
  }

  private async execute(db: Database, userId: string, kind: ActionKind, payload: unknown, draftId: string) {
    const user = await db.user.findUniqueOrThrow({ where: { id:userId }, select: { id:true,...makerSelect } });
    const auth = Object.assign(Object.create(Auth.prototype) as Auth, { current: async () => user, require: async () => user });
    const req = {} as Request;
    const projects = new ProjectsController(db,auth);
    // The input is revalidated by each existing handler. No client-supplied owner ID is used.
    const data = payload as Record<string,unknown>;
    const target = (key:string) => read(id,data[key]);
    switch (kind) {
      case 'deployment': return enqueueReviewedDeployment(db, userId, payload, draftId);
      case 'project': { const p = await projects.createForMaker(payload,user);return { url:`/projects/${p.slug}`,slug:p.slug }; }
      case 'project_update': {
        const slug = target('slug');
        const rawBase = data._baseProjectUpdatedAt;
        if (typeof rawBase !== 'string' || !Number.isFinite(Date.parse(rawBase))) throw new ConflictException('This draft has no current project version. Prepare it again.');
        const existing = await db.project.findFirst({where:{slug,...projectOwnedBy(userId)}});
        if (!existing || existing.updatedAt.toISOString() !== rawBase) throw new ConflictException('The project changed after the draft was prepared. Prepare a fresh draft.');
        const merged = mergeProjectPatch(existing, data.project);
        // Conditional update acquires the row lock; later failures roll back the approval transaction.
        const locked = await db.project.updateMany({where:{id:existing.id,updatedAt:new Date(rawBase),...projectOwnedBy(userId)},data:{updatedAt:new Date()}});
        if (!locked.count) throw new ConflictException('The project changed after the draft was prepared. Prepare a fresh draft.');
        const p=await projects.update(slug,merged,req);
        return {url:`/projects/${p.slug}`,slug:p.slug};
      }
      case 'project_delete': {
        const slug=target('slug');
        const current=await db.project.findFirst({where:{slug,makerId:user.id},select:{name:true}});
        if(!current||current.name!==data.name)throw new ConflictException('The project changed after this deletion was prepared. Prepare it again.');
        const result=await projects.remove(slug,req);return {url:'/dashboard',slug:result.slug,deleted:true};
      }
      case 'profile': await new AuthController(db,auth).updateMe(payload,req);return {url:`/makers/${user.handle}`};
      default: if (isSocialAction(kind)) return publishSocialDraft(db,user,kind,payload);
        if (isCommunityAction(kind)) return publishCommunityDraft(db, auth, user, kind, payload);
        throw new BadRequestException('Unsupported action.');
    }
  }
}
