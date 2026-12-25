import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Database } from './database';
import { publicOrigin } from './agent-oauth';
import { read } from './validation';

// These are single-target, browser-reviewed actions. No bulk interaction, private
// messaging, automatic votes or access to moderation tools is exposed.
const postId = z.string().trim().min(1).max(120);
const groupSlug = z.string().regex(/^[a-z0-9-]{2,100}$/);
const handle = z.string().trim().min(3).max(32);
export const socialActionSchemas = {
  group_post: z.object({ groupSlug, title: z.string().trim().min(2).max(160), body: z.string().trim().min(2).max(12000) }),
  group_membership: z.object({ groupSlug, operation: z.enum(['join','leave']) }),
  follow_maker: z.object({ handle, operation: z.enum(['follow','unfollow']) }),
  bookmark_post: z.object({ postId, operation: z.enum(['save','remove']) }),
  mark_notification_read: z.object({notificationId:postId, operation:z.literal('mark_read')}),
};
export type SocialActionKind = keyof typeof socialActionSchemas;
export const isSocialAction = (kind:string):kind is SocialActionKind => Object.hasOwn(socialActionSchemas,kind);
export const fixedSocialAction = (kind:string) => isSocialAction(kind) && kind !== 'group_post';
const route = (path:string) => publicOrigin()+path;
const groupPath = (slug:string)=>'/groups/'+encodeURIComponent(slug);
const postPath = (id:string)=>'/community/posts/'+encodeURIComponent(id);
const makerPath = (handle:string)=>'/builders/'+encodeURIComponent(handle);
type ReviewContext = { targetId:string; name:string; destination:string; visibility:string; notification?:string };
type User = {id:string; name:string; handle?:string};

async function groupTarget(db:Database, userId:string, slug:string, kind: 'group_post'|'group_membership', operation?:'join'|'leave') {
  const group=await db.communityGroup.findUnique({where:{slug},select:{id:true,name:true,slug:true,ownerId:true,capacity:true}});
  if(!group) throw new NotFoundException('Group not found.');
  const member=await db.groupMember.findUnique({where:{groupId_userId:{groupId:group.id,userId}},select:{joinedAt:true}});
  if(kind==='group_post'&&!member) throw new ForbiddenException('Join this public group before posting.');
  if(operation==='leave'&&group.ownerId===userId) throw new BadRequestException('The facilitator must stay in their group.');
  if(operation==='join'&&!member&&await db.groupMember.count({where:{groupId:group.id}})>=group.capacity) throw new BadRequestException('This group is full.');
  const context:ReviewContext={targetId:group.id,name:group.name,destination:route(groupPath(group.slug)),visibility:'Public group'};
  return {group,member,context};
}

async function makerTarget(db:Database,userId:string,handle:string) {
  const maker=await db.user.findUnique({where:{handle},select:{id:true,handle:true,name:true}});
  if(!maker) throw new NotFoundException('Maker not found.');
  if(maker.id===userId) throw new BadRequestException('You cannot follow yourself.');
  const context:ReviewContext={targetId:maker.id,name:maker.name+' (@'+maker.handle+')',destination:route(makerPath(maker.handle)),visibility:'Public maker',notification:'A new follow notifies this maker.'};
  return {maker,context};
}
async function bookmarkTarget(db:Database,id:string) {
  const post=await db.post.findFirst({where:{id,hidden:false},select:{id:true,title:true,maker:{select:{handle:true}}}});
  if(!post) throw new NotFoundException('Visible post not found.');
  const context:ReviewContext={targetId:post.id,name:post.title+' (@'+post.maker.handle+')',destination:route(postPath(post.id)),visibility:'Saved to or removed from your own saved posts'};
  return {post,context};
}

async function notificationTarget(db:Database,userId:string,id:string) {
  const notification=await db.notification.findFirst({where:{id,userId},select:{id:true,text:true,createdAt:true}});
  if(!notification) throw new NotFoundException('Notification not found.');
  // Inbox contents stay owner-only in the browser review; do not include arbitrary
  // notification hrefs, other users' records or private text in the MCP result.
  const context:ReviewContext={targetId:notification.id,name:notification.text,destination:route('/notifications'),visibility:'Your private notification; mark read only'};
  return {notification,context};
}

export async function prepareSocialPayload(db:Database,userId:string,kind:SocialActionKind,input:unknown) {
  switch(kind) {
    case 'group_post': {const data=read(socialActionSchemas.group_post,input);const {context}=await groupTarget(db,userId,data.groupSlug,kind);return {...data,socialTarget:context};}
    case 'group_membership': {const data=read(socialActionSchemas.group_membership,input);const {context}=await groupTarget(db,userId,data.groupSlug,kind,data.operation);return {...data,socialTarget:context};}
    case 'follow_maker': {const data=read(socialActionSchemas.follow_maker,input);const {context}=await makerTarget(db,userId,data.handle);return {...data,socialTarget:context};}
    case 'bookmark_post': {const data=read(socialActionSchemas.bookmark_post,input);const {context}=await bookmarkTarget(db,data.postId);return {...data,socialTarget:context};}
    case 'mark_notification_read': {const data=read(socialActionSchemas.mark_notification_read,input);const {context}=await notificationTarget(db,userId,data.notificationId);return {...data,socialTarget:context};}
  }
}

export async function preserveGroupPostTarget(db:Database,userId:string,original:unknown,incoming:unknown) {
  const before=read(socialActionSchemas.group_post,original),after=read(socialActionSchemas.group_post,incoming);
  if(before.groupSlug!==after.groupSlug) throw new ConflictException('The draft targets another group. Prepare a new draft.');
  const prepared=await prepareSocialPayload(db,userId,'group_post',after);
  if((original as {socialTarget?:ReviewContext}).socialTarget?.targetId!==prepared.socialTarget.targetId) throw new ConflictException('The group was replaced. Prepare a new draft.');
  return prepared;
}
function assertReviewed(input:unknown,current:ReviewContext) {
  const reviewed=(input as {socialTarget?:Record<string,unknown>}).socialTarget;
  if(!reviewed||Object.entries(current).some(([key,value])=>reviewed[key]!==value)) throw new ConflictException('The review target changed. Prepare a new draft.');
}

export async function publishSocialDraft(db:Database,user:User,kind:SocialActionKind,input:unknown) {
  if(kind==='group_post'||kind==='group_membership') {
    const data=kind==='group_post'?read(socialActionSchemas.group_post,input):read(socialActionSchemas.group_membership,input);
    let target=await groupTarget(db,user.id,data.groupSlug,kind,'operation' in data?data.operation:undefined);
    assertReviewed(input,target.context);
    // Lock the group row using the same shared row as the website membership
    // transaction. Repeat all capacity/facilitator/membership checks after lock.
    const locked=await db.communityGroup.updateMany({where:{id:target.group.id,slug:target.group.slug,name:target.group.name},data:{name:target.group.name}});
    if(!locked.count) throw new ConflictException('The group changed. Prepare a new draft.');
    target=await groupTarget(db,user.id,data.groupSlug,kind,'operation' in data?data.operation:undefined);
    assertReviewed(input,target.context);
    const memberKey={groupId:target.group.id,userId:user.id};
    if('operation' in data) {
      if(data.operation==='join') await db.groupMember.upsert({where:{groupId_userId:memberKey},create:memberKey,update:{}});
      else await db.groupMember.deleteMany({where:memberKey});
      return {url:groupPath(data.groupSlug),joined:data.operation==='join'};
    }
    // Group posts require membership at publication (identical to /hub/groups/:slug/posts).
    const post=await db.post.create({data:{groupId:target.group.id,makerId:user.id,kind:'discussion',title:data.title,body:data.body},select:{id:true}});
    return {url:postPath(post.id),postId:post.id};
  }
  if(kind==='follow_maker') {
    const data=read(socialActionSchemas.follow_maker,input),target=await makerTarget(db,user.id,data.handle);
    assertReviewed(input,target.context);
    // Lock the target maker before the existence test so concurrent reviewed
    // follows cannot emit duplicate notifications.
    const locked=await db.user.updateMany({where:{id:target.maker.id,handle:target.maker.handle,name:target.maker.name},data:{name:target.maker.name}});
    if(!locked.count) throw new ConflictException('The maker changed. Prepare a new draft.');
    const key={followerId:user.id,followedId:target.maker.id};
    if(data.operation==='follow') {
      const existing=await db.follow.findUnique({where:{followerId_followedId:key}});
      if(!existing) {
        await db.follow.create({data:key});
        await db.notification.create({data:{userId:target.maker.id,text:user.name+' followed you',href:user.handle?makerPath(user.handle):'/builders'}});
      }
    } else await db.follow.deleteMany({where:key});
    return {url:makerPath(target.maker.handle),followed:data.operation==='follow'};
  }
  if(kind==='mark_notification_read') {
    const data=read(socialActionSchemas.mark_notification_read,input);
    const target=await notificationTarget(db,user.id,data.notificationId);
    assertReviewed(input,target.context);
    const changed=await db.notification.updateMany({where:{id:data.notificationId,userId:user.id,text:target.notification.text},data:{read:true}});
    if(!changed.count) throw new NotFoundException('Notification not found.');
    return {url:'/notifications',notificationId:data.notificationId,read:true};
  }
  const data=read(socialActionSchemas.bookmark_post,input),target=await bookmarkTarget(db,data.postId);
  assertReviewed(input,target.context);
  const visible=await db.post.updateMany({where:{id:target.post.id,hidden:false,title:target.post.title},data:{hidden:false}});
  if(!visible.count) throw new NotFoundException('Visible post not found.');
  assertReviewed(input,(await bookmarkTarget(db,data.postId)).context);
  const key={postId:data.postId,userId:user.id};
  if(data.operation==='save') await db.bookmark.upsert({where:{postId_userId:key},create:key,update:{}});
  else await db.bookmark.deleteMany({where:key});
  return {url:postPath(data.postId),saved:data.operation==='save'};
}
