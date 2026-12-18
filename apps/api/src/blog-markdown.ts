import type { Nodes, Root } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';

const gfmExtensions = [gfm()];
const gfmMdastExtensions = [gfmFromMarkdown()];
const blogImagePath = /^\/api\/blog-images\/[A-Za-z0-9_-]{8,64}$/;

function validDestination(value: string) {
  if (!/^https?:\/\//i.test(value) || /[\u0000-\u001f\u007f\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function safeBlogImageUrl(value: string) {
  return blogImagePath.test(value);
}

export function markdownDefinitions(tree: Root) {
  const definitions = new Map<string, string>();
  function collect(node: Nodes) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    if ('children' in node) node.children.forEach(collect);
  }
  collect(tree);
  return definitions;
}

export function parseBlogMarkdown(body: string): Root {
  return fromMarkdown(body, { extensions: gfmExtensions, mdastExtensions: gfmMdastExtensions });
}

// Inspect the decoded Markdown tree, then store the original source without reformatting it.
export function validBlogMarkdown(body: string): boolean {
  try {
    let readable = false;
    const tree = parseBlogMarkdown(body);
    const definitions = markdownDefinitions(tree);

    function supported(node: Nodes, depth: number): boolean {
      if (depth > 32) return false;
      switch (node.type) {
        case 'text':
        case 'code':
        case 'inlineCode':
          if (node.value.trim()) readable = true;
          return true;
        case 'break':
        case 'thematicBreak':
          return true;
        case 'definition':
          return validDestination(node.url) || safeBlogImageUrl(node.url);
        case 'link':
          if (!validDestination(node.url)) return false;
          break;
        case 'linkReference': {
          const url = definitions.get(node.identifier);
          if (!url || !validDestination(url)) return false;
          break;
        }
        case 'image':
          if (!safeBlogImageUrl(node.url)) return false;
          if (node.alt?.trim()) readable = true;
          return true;
        case 'imageReference': {
          const url = definitions.get(node.identifier);
          if (!url || !safeBlogImageUrl(url)) return false;
          if (node.alt?.trim()) readable = true;
          return true;
        }
        case 'heading':
          if (node.depth < 1 || node.depth > 6) return false;
          break;
        case 'root':
        case 'paragraph':
        case 'strong':
        case 'emphasis':
        case 'delete':
        case 'list':
        case 'listItem':
        case 'blockquote':
        case 'table':
        case 'tableRow':
        case 'tableCell':
          break;
        default:
          return false;
      }
      return node.children.every(child => supported(child, depth + 1));
    }

    return supported(tree, 0) && readable;
  } catch {
    return false;
  }
}
