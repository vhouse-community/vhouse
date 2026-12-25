import { linkPlatform } from "./project-links";
import { stageLabels, type Project } from "./types";
import { articlePath, publicContent, siteUrl, type PublicArticle, type PublicMaker } from "./site";

const line = (value?: string | null) => (value ?? "").replace(/\s+/g, " ").trim();

const intro = `# vhouse

> vhouse is a community for independent Iranian developers, designers, makers and small teams. Makers launch projects, share what they learn as they build, and find testers, feedback and collaborators. Launch weeks run Saturday through Friday in Tehran time. Most member content is written in Persian.

The interface is available in Persian (default), English and Russian. Every page listed here is public and may be read, cited and summarized. Link to the project page when you mention a project.

## Main pages

- [Projects](${siteUrl("/projects")}): every public project, ranked by votes
- [This week's launches](${siteUrl("/launches")}): the current Saturday-to-Friday launch week
- [Community](${siteUrl("/community")}): build updates, questions and discussions
- [Builders](${siteUrl("/builders")}): maker profiles and their projects
- [AI setups](${siteUrl("/setups")}): how makers use AI models and agents in their workflow
- [Blog](${siteUrl("/blog")}): articles from the vhouse team
- [Documentation](${siteUrl("/docs")}): human guide for makers and AI agents
- [Agent-readable documentation index](${siteUrl("/docs/llms.txt")}) and [Markdown guide](${siteUrl("/docs/guide.md")})
- [MCP server](${siteUrl("/mcp")}): connect an AI agent to vhouse to draft projects and posts; [MCP documentation](${siteUrl("/mcp/docs")})
- [Sitemap](${siteUrl("/sitemap.xml")})
`;

const projectLink = (project: Project) => siteUrl(`/projects/${encodeURIComponent(project.slug)}`);

function projectEntry(project: Project, full: boolean) {
  const summary = `- [${line(project.name)}](${projectLink(project)}): ${line(project.tagline)}`;
  if (!full) return summary;
  const makers = (project.owners?.length ? project.owners : [project.maker]).map((maker) => `${line(maker.name)} (@${maker.handle})`).join(", ");
  return [
    `### ${line(project.name)}`,
    "",
    `- Page: ${projectLink(project)}`,
    project.website ? `- Website: ${project.website}` : "",
    project.repositoryUrl || project.githubUrl ? `- Source code: ${project.repositoryUrl || project.githubUrl}` : "",
    ...(project.links ?? []).map(({ url, label }) => `- ${label || linkPlatform(url).name}: ${url}`),
    `- Stage: ${stageLabels[project.stage] ?? project.stage}`,
    `- Votes: ${project.votes}`,
    `- Makers: ${makers}`,
    project.tags.length ? `- Technologies: ${project.tags.join(", ")}` : "",
    `- Launched: ${project.createdAt.slice(0, 10)}`,
    "",
    line(project.tagline),
    "",
    (project.description ?? "").trim(),
    "",
  ].filter((part, index, parts) => part !== "" || parts[index - 1] !== "").join("\n");
}

const makerEntry = (maker: PublicMaker) =>
  `- [${line(maker.name)} (@${maker.handle})](${siteUrl(`/builders/${encodeURIComponent(maker.handle)}`)})${maker.bio ? `: ${line(maker.bio).slice(0, 200)}` : ""}`;

const articleEntry = (article: PublicArticle) =>
  `- [${line(article.title)}](${siteUrl(articlePath(article))})${article.summary ? `: ${line(article.summary)}` : ""}`;

export async function llmsText(full: boolean) {
  const [projects, makers, posts, articles] = await publicContent();
  const ranked = [...projects].sort((a, b) => b.votes - a.votes);
  const sections = [
    intro,
    full ? "" : `For complete project descriptions, read [llms-full.txt](${siteUrl("/llms-full.txt")}).\n`,
    `## Projects\n\n${ranked.map((project) => projectEntry(project, full)).join("\n") || "No public projects yet."}\n`,
    articles.length ? `## Articles\n\n${articles.map(articleEntry).join("\n")}\n` : "",
    `## Builders\n\n${makers.filter((maker) => (maker.projectCount ?? 0) > 0).slice(0, full ? undefined : 50).map(makerEntry).join("\n")}\n`,
    posts.length ? `## Recent community posts\n\n${posts.slice(0, full ? 200 : 30).map((post) =>
      `- [${line(post.title)}](${siteUrl(`/community/posts/${encodeURIComponent(post.id)}`)})${full ? `: ${line(post.body).slice(0, 400)}` : ""}`).join("\n")}\n` : "",
  ];
  return new Response(sections.filter(Boolean).join("\n"), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=900, stale-while-revalidate=3600",
      "X-Robots-Tag": "noindex",
    },
  });
}
