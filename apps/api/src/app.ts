import { Controller, Get, Inject, Module, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { json, type Application, type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Auth, AuthController } from "./auth";
import { MakersController, PostsController } from "./community";
import { Database } from "./database";
import { DashboardController, ProjectsController } from "./projects";
import { SetupsController } from "./setups";
import { HubController } from "./hub";
import { limitWrites } from "./write-limits";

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
    HubController, AuthController, DashboardController, ProjectsController, MakersController, PostsController, SetupsController, HealthController,
  ],
  providers: [Auth, Database],
})
class AppModule {}

export async function createApp(logger: boolean = true) {
  const app = await NestFactory.create(AppModule, logger ? {} : { logger: false });
  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 8) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 8");
  const express = app.getHttpAdapter().getInstance() as Application;
  express.set("trust proxy", hops || false);
  const configuredOrigin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  const allowed = new Set([new URL(configuredOrigin).origin]);

  if (configuredOrigin === "http://localhost:3000") {
    allowed.add("http://127.0.0.1:3000");
  } else if (configuredOrigin === "http://127.0.0.1:3000") {
    allowed.add("http://localhost:3000");
  }

  app.use(helmet());
  app.use(cookieParser());
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader("Cache-Control", "no-store");
    const safeMethod = request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS";
    const origin = request.get("Origin");
    const crossSite = request.get("Sec-Fetch-Site") === "cross-site";
    if (!safeMethod && (crossSite || (origin !== undefined && !allowed.has(origin)))) {
      response.status(403).json({ statusCode: 403, message: "درخواست از نشانی دیگری ارسال شده است." });
      return;
    }
    next();
  });
  app.use(limitWrites());
  const projectBody = json({ limit: "4mb" });
  app.use((request: Request, response: Response, next: NextFunction) => {
    const uploads = (request.method === "POST" && /^\/projects\/?$/i.test(request.path))
      || (request.method === "PATCH" && /^\/projects\/[^/]+\/?$/i.test(request.path));
    if (uploads) projectBody(request, response, next);
    else next();
  });

  return app;
}
