import { VibeController } from "./vibe";
import { VibeGuard } from "./vibe-guard";
import { VibeReview, VibeReviewController } from "./vibe-review";
import { ContentCoverController } from "./content-covers";
import { DeploymentsController } from "./deployments/controller";
import { DeploymentRequests } from "./deployments/requests";
import { DeploymentsService } from "./deployments/service";
import { DeploymentConnections } from "./deployments/connections";
import { HostingHttp } from "./deployments/http";
import { HostingAdapters, RailwayAdapter, CloudflareAdapter } from "./deployments/providers";
import { Controller, Get, Inject, Logger, Module, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { json, type Application, type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Auth, AuthController } from "./auth";
import { SocialAuthController } from "./social-auth";
import { AiCatalog, CatalogController } from "./catalog";
import { MakersController, PostsController } from "./community";
import { Database } from "./database";
import { DashboardController, ProjectsController } from "./projects";
import { SetupsController } from "./setups";
import { ToolsController } from "./tools";
import { HubController } from "./hub";
import { WebPushController } from "./web-push-controller";
import { WebPushWorker } from "./web-push-worker";
import { WebPushTransport } from "./web-push-transport";
import { BlogDraftsController } from "./blog-drafts";
import { BlogImageReadController, BlogImageUploadController } from "./blog-images";
import { McpController, mountMcp } from "./mcp";
import { AgentOAuth } from "./agent-oauth";
import { AgentActions } from "./agent-actions";
import { AgentApiKeys } from "./agent-api-keys";
import { createMcpRateLimits, limitWrites } from "./write-limits";
import { AdminController, AdminService } from "./admin";
import { RbacService } from "./rbac";
import { IntegrationsController, IntegrationsService } from "./integrations";
import { ToolsSyncScheduler } from "./tools-sync-scheduler";
import { ProjectTranslationWorker, ProjectTranslator } from "./project-translator";
import { AiDirectoryController } from "./directory/controller";

@Controller()
class HealthController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Get("health")
  async health() {
    try {
      await this.database.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("پایگاه داده در دسترس نیست.");
    }
    return { status: "ok" };
  }
}

@Module({
  controllers: [
    VibeController, VibeReviewController,
    BlogDraftsController, BlogImageReadController, BlogImageUploadController,
    DeploymentsController, AdminController, ContentCoverController, IntegrationsController, McpController, HubController, WebPushController, AuthController, SocialAuthController, DashboardController, ProjectsController, MakersController, PostsController, SetupsController, AiDirectoryController, ToolsController, CatalogController, HealthController,
  ],
  providers: [DeploymentRequests, DeploymentsService, DeploymentConnections, HostingHttp, HostingAdapters, RailwayAdapter, CloudflareAdapter, Auth, Database, AiCatalog, AgentOAuth, AgentActions, AgentApiKeys, RbacService, AdminService, IntegrationsService, ToolsSyncScheduler, ProjectTranslator, ProjectTranslationWorker, WebPushTransport, WebPushWorker, VibeGuard, VibeReview],
})
class AppModule {}

export async function createApp(logger: boolean = true) {
  const app = await NestFactory.create(AppModule, logger ? {} : { logger: false });
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 8) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 8");
  const express = app.getHttpAdapter().getInstance() as Application;
  express.set("trust proxy", hops || false);
  const configuredOrigin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  const configuredUrl = new URL(configuredOrigin);
  const allowed = new Set([configuredUrl.origin]);

  // Browsers treat localhost and 127.0.0.1 as different origins, but local dev
  // is reachable as both; accept the sibling hostname on the same port.
  const addWithSibling = (rawOrigin: string) => {
    const parsed = new URL(rawOrigin);
    allowed.add(parsed.origin);
    const sibling = parsed.hostname === "localhost" ? "127.0.0.1" : parsed.hostname === "127.0.0.1" ? "localhost" : null;
    if (sibling) allowed.add(`${parsed.protocol}//${sibling}${parsed.port ? `:${parsed.port}` : ""}`);
  };
  addWithSibling(configuredOrigin);
  const adminOrigin = process.env.ADMIN_ORIGIN ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3002");
  if (adminOrigin) addWithSibling(adminOrigin);

  app.use(helmet());
  app.use(cookieParser());
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "no-store");
    const agentRoute = /^\/(mcp(?:\/|$)|oauth(?:\/|$)|\.well-known\/)/.test(request.path);
    const hostnames = new Set([new URL(configuredOrigin).hostname]);
    if (process.env.NODE_ENV !== 'production') { hostnames.add('localhost'); hostnames.add('127.0.0.1'); }
    if (agentRoute && !hostnames.has(request.hostname)) {
      response.status(403).json({ message: 'Unexpected server hostname.' });
      return;
    }
    const safeMethod = request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS";
    const origin = request.get("Origin");
    const fetchSite = request.get("Sec-Fetch-Site");
    const crossSite = fetchSite === "cross-site";
    const originAllowed = origin !== undefined && allowed.has(origin);
    const opaqueSameOrigin = origin === "null" && fetchSite === "same-origin";
    // An exact allowlisted Origin is the primary CSRF signal. Use Fetch Metadata
    // as a fallback when Origin is omitted or serialized as null by a same-origin form.
    if (!safeMethod && (origin !== undefined ? !originAllowed && !opaqueSameOrigin : crossSite)) {
      response.status(403).json({ statusCode: 403, message: "درخواست از نشانی دیگری ارسال شده است." });
      return;
    }
    next();
  });
  const normalWrites = limitWrites();
  const mcpRateLimits = createMcpRateLimits();
  app.use((request: Request, response: Response, next: NextFunction) =>
    /^\/mcp\/?$/i.test(request.path)
      ? mcpRateLimits.preAuth(request, response, next)
      : normalWrites(request, response, next));
  const projectBody = json({ limit: "4mb" });
  // Avatar bytes can be 256KiB, or about 350KiB after base64. Nest defaults to 100KiB.
  const profileBody = json({ limit: "512kb" });
  const conversionBody = json({ limit: 4 * 1024 * 1024 + 1024 });
  const profileAuth = app.get(Auth);
  app.use((request: Request, response: Response, next: NextFunction) => {
    const profileSave = request.method === "PATCH" && /^\/auth\/me\/?$/i.test(request.path);
    const avatarConvert = request.method === "POST" && /^\/auth\/me\/avatar\/prepare\/?$/i.test(request.path);
    if (profileSave || avatarConvert) {
      // Minimal operational telemetry for future upload failures; no body, URL
      // query, filename, user identifier, IP address, or photo bytes.
      response.once("finish", () => {
        if (response.statusCode >= 400) {
          const length = Number(request.get("content-length"));
          const size = !Number.isFinite(length) ? "unknown" : length <= 100 * 1024 ? "≤100KiB" : length <= 512 * 1024 ? "≤512KiB" : ">512KiB";
          Logger.warn(`operation=${profileSave ? "profile-save" : "photo-convert"} status=${response.statusCode} bodySize=${size}`, "ProfileMedia");
        }
      });
    }
    if (profileSave) return profileBody(request, response, next);
    if (avatarConvert) {
      // The larger source parser is reachable only with a valid member
      // session. The controller verifies the session again before decoding.
      void profileAuth.current(request).then(user => {
        if (response.destroyed) return;
        if (!user) response.status(401).json({ statusCode: 401, message: "برای ادامه وارد حساب شوید." });
        else conversionBody(request, response, next);
      }).catch(next);
      return;
    }
    const uploads = (request.method === "POST" && /^\/(projects|mcp|admin\/(articles|projects|posts|setups))\/?$/i.test(request.path))
      || (request.method === "POST" && /^\/me\/blog-images\/?$/i.test(request.path))
      || (request.method === "PATCH" && /^\/(projects|agent\/drafts|admin\/(articles|projects|posts|setups))\/[^/]+\/?$/i.test(request.path));
    const coverUpload = request.method === "PUT" && /^\/admin\/(?:tools|articles)\/[^/]+\/cover\/?$/i.test(request.path);
    if (uploads || coverUpload) projectBody(request, response, next);
    else next();
  });

  await app.get(AgentOAuth).mount(express);
  mountMcp(express, app.get(AgentOAuth), app.get(AgentActions), app.get(Database), app.get(AgentApiKeys), app.get(RbacService), app.get(AdminService), app.get(DeploymentsService), app.get(DeploymentConnections), mcpRateLimits.authenticated);
  return app;
}
