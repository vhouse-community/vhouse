import {
  Body, Controller, Delete, Get, Inject, NotFoundException, Param, Put, Req, StreamableFile,
} from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Database } from "./database";
import { RbacService } from "./rbac";
import { newProjectImage, read } from "./validation";
import { sanitizeUploadedImage } from "./media-validation";

const coverKind = z.enum(["tools", "articles"]);

@Controller("admin/:kind/:id/cover")
export class ContentCoverController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  @Get()
  async get(@Param("kind") rawKind: string, @Param("id") id: string, @Req() req: Request) {
    const kind = read(coverKind, rawKind);
    await this.rbac.requireAdmin(req, kind === "tools" ? "tools.read" : "articles.read");
    const cover = await this.db.contentCover.findUnique({
      where: kind === "tools" ? { toolId: id } : { articleId: id },
      select: { data: true, mimeType: true },
    });
    if (!cover) throw new NotFoundException("عکس کاور ثبت نشده است.");
    return new StreamableFile(Buffer.from(cover.data), { type: cover.mimeType });
  }

  @Put()
  async put(@Param("kind") rawKind: string, @Param("id") id: string, @Body() input: unknown, @Req() req: Request) {
    const kind = read(coverKind, rawKind);
    await this.rbac.requireAdmin(req, kind === "tools" ? "tools.moderate" : "articles.update");
    const { data: image } = read(newProjectImage, input);
    const { data, mimeType } = await sanitizeUploadedImage(image);
    const parent = kind === "tools"
      ? await this.db.tool.findUnique({ where: { id }, select: { id: true } })
      : await this.db.article.findUnique({ where: { id }, select: { id: true } });
    if (!parent) throw new NotFoundException("محتوای مورد نظر پیدا نشد.");
    const where = kind === "tools" ? { toolId: id } : { articleId: id };
    await this.db.contentCover.upsert({ where, create: { ...where, data, mimeType }, update: { data, mimeType } });
    return { hasCover: true };
  }

  @Delete()
  async remove(@Param("kind") rawKind: string, @Param("id") id: string, @Req() req: Request) {
    const kind = read(coverKind, rawKind);
    await this.rbac.requireAdmin(req, kind === "tools" ? "tools.moderate" : "articles.update");
    await this.db.contentCover.deleteMany({ where: kind === "tools" ? { toolId: id } : { articleId: id } });
    return { hasCover: false };
  }
}
