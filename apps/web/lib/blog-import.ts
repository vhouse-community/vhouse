import type { Definition, Nodes } from "mdast";
import { parseBlogMarkdown, prepareBlog, safeBlogImageUrl } from "./blog-markdown";
import { gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";

export const maxMarkdownLength = 12_000;
export const maxMarkdownFileBytes = 48 * 1024;

export function looksLikeMarkdown(value: string) {
  if (value.length > maxMarkdownLength) return true;
  try {
    return parseBlogMarkdown(value).children.some(block =>
      block.type !== "paragraph" || block.children.some(child => child.type !== "text"));
  } catch {
    return true;
  }
}

export function importableMarkdown(value: string) {
  if (!value.trim() || value.length > maxMarkdownLength) return false;
  try {
    return prepareBlog(parseBlogMarkdown(value));
  } catch {
    return false;
  }
}

function importImages(value: string) {
  const tree = parseBlogMarkdown(value);
  const definitions = new Map<string, Definition>();
  const links = new Set<string>();
  const images = new Set<string>();
  const urls = new Set<string>();

  function collect(node: Nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
    if (node.type === "linkReference") links.add(node.identifier);
    if ("children" in node) node.children.forEach(collect);
  }
  collect(tree);

  function resolve(node: Nodes) {
    if (!("children" in node)) return;
    node.children.forEach((child, index) => {
      if (child.type === "imageReference") {
        const definition = definitions.get(child.identifier);
        if (!definition) return;
        images.add(child.identifier);
        const { url, title } = definition;
        node.children[index] = { type: "image", alt: child.alt, url, title };
        if (!safeBlogImageUrl(url)) urls.add(url);
      } else if (child.type === "image") {
        if (!safeBlogImageUrl(child.url)) urls.add(child.url);
      } else {
        resolve(child);
      }
    });
  }
  resolve(tree);
  return { tree, urls: [...urls], images, links };
}

export function externalMarkdownImages(value: string) {
  try {
    return importImages(value).urls;
  } catch {
    return [];
  }
}

export function rewriteMarkdownImages(value: string, replacements: Map<string, string>) {
  try {
    const { tree, urls, images, links } = importImages(value);
    if (urls.some(url => !safeBlogImageUrl(replacements.get(url) ?? ""))) return null;

    function rewrite(node: Nodes) {
      if (node.type === "image") node.url = replacements.get(node.url) ?? node.url;
      if (!("children" in node)) return;
      for (let i = node.children.length - 1; i >= 0; i--) {
        const child = node.children[i];
        // A link can share an image definition and must keep its original destination.
        if (child.type === "definition" && images.has(child.identifier) && !links.has(child.identifier)) {
          node.children.splice(i, 1);
        } else {
          rewrite(child);
        }
      }
    }
    rewrite(tree);
    return toMarkdown(tree, { extensions: [gfmToMarkdown()] }).trim();
  } catch {
    return null;
  }
}

export function readUtf8Markdown(bytes: Uint8Array) {
  if (bytes.byteLength > maxMarkdownFileBytes) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
