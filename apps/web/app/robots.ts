import type { MetadataRoute } from "next";
import { siteOrigin, siteUrl } from "../lib/site";

export const dynamic = "force-dynamic";

// Account, draft and API routes hold nothing worth indexing.
const privateBase = ["/api/", "/admin", "/dashboard", "/deployments", "/profile", "/messages", "/notifications", "/saved", "/following",
  "/submit", "/login", "/register", "/setups/new", "/tools/new$", "/tools/new?", "/projects/*/edit", "/mcp/drafts", "/blog/new$", "/blog/new?", "/blog/drafts$", "/blog/drafts?"];
const privatePaths = [...privateBase, ...["en", "ru", "fa"].flatMap(locale => privateBase.map(path => `/${locale}${path}`))];

// Project images and avatars are served through the API proxy, so they stay crawlable for image search.
const publicMedia = ["/", "/api/projects/*/images/", "/api/makers/*/avatar"];

// Search engines and AI assistants are welcome to read every public page.
const aiCrawlers = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "GoogleOther", "Applebot", "Applebot-Extended",
  "Bingbot", "DuckAssistBot", "CCBot", "Meta-ExternalAgent", "Amazonbot", "cohere-ai", "MistralAI-User", "YouBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: publicMedia, disallow: privatePaths },
      { userAgent: aiCrawlers, allow: [...publicMedia, "/llms.txt", "/llms-full.txt"], disallow: privatePaths },
    ],
    sitemap: siteUrl("/sitemap.xml"),
    host: siteOrigin,
  };
}
