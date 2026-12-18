import type { Nodes, Root } from "mdast";
import { isValidElement, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { textDirection } from "../lib/textDirection";

const ALLOWED_ELEMENTS = [
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "em",
  "del",
  "ol",
  "ul",
  "li",
  "blockquote",
  "pre",
  "code",
  "br",
  "hr",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "input",
  "img",
];

function safeUrl(value: string): string | undefined {
  if (!/^https?:\/\//i.test(value) || /[\u0000-\u001f\u007f\\]/.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return value;
  } catch {
    return undefined;
  }
}

function safeBlogImageUrl(value: string): string | undefined {
  return /^\/api\/blog-images\/[A-Za-z0-9_-]{8,64}$/.test(value) ? value : undefined;
}

function proseText(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(proseText).join("");
  if (isValidElement<{ children?: ReactNode }>(children)) {
    if (children.type === "code") return "";
    return proseText(children.props.children);
  }
  return "";
}

function markdownDefinitions(tree: Root) {
  const definitions = new Map<string, string>();
  function collect(node: Nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    if ("children" in node) node.children.forEach(collect);
  }
  collect(tree);
  return definitions;
}

function prepareArticle() {
  return (tree: Root, file: { value: unknown }) => {
    let readable = false;
    const definitions = markdownDefinitions(tree);

    // Count link labels as prose and keep code out of surrounding block direction.
    function prepareBlock(node: Nodes, depth = 0): string | undefined {
      if (depth > 32) return undefined;
      switch (node.type) {
        case "text":
        case "inlineCode":
        case "code":
          if (node.value.trim()) readable = true;
          return node.type === "text" ? node.value : "";
        case "break":
        case "thematicBreak":
          return "";
        case "definition":
          return safeUrl(node.url) || safeBlogImageUrl(node.url) ? "" : undefined;
        case "link":
          if (!safeUrl(node.url)) return undefined;
          break;
        case "linkReference": {
          const url = definitions.get(node.identifier);
          if (!url || !safeUrl(url)) return undefined;
          break;
        }
        case "image":
          if (!safeBlogImageUrl(node.url)) return undefined;
          if (node.alt?.trim()) readable = true;
          return "";
        case "imageReference": {
          const url = definitions.get(node.identifier);
          if (!url || !safeBlogImageUrl(url)) return undefined;
          if (node.alt?.trim()) readable = true;
          return "";
        }
        case "heading":
          if (node.depth < 1 || node.depth > 6) return undefined;
          break;
        case "root":
        case "paragraph":
        case "list":
        case "listItem":
        case "blockquote":
        case "emphasis":
        case "strong":
        case "delete":
        case "table":
        case "tableRow":
        case "tableCell":
          break;
        default:
          return undefined;
      }

      let prose = "";
      for (const child of node.children) {
        const text = prepareBlock(child, depth + 1);
        if (text === undefined) return undefined;
        prose += text;
      }
      if (["paragraph", "heading", "list", "listItem", "blockquote", "tableCell"].includes(node.type)) {
        node.data = { hProperties: { dir: textDirection(prose) ?? "auto" } };
      }
      return prose;
    }

    // Preserve unsupported or unsafe source as escaped literal text.
    if (prepareBlock(tree) === undefined || !readable) {
      tree.children = [{ type: "text", value: String(file.value) }];
    } else {
      remarkBreaks()(tree);
    }
  };
}

export function BlogMarkdownPreview({ body }: { body: string }) {
  return (
    <article className="vh-blog-preview" dir={textDirection(body) ?? "auto"}>
      <Markdown
        skipHtml
        allowedElements={ALLOWED_ELEMENTS}
        remarkPlugins={[remarkGfm, prepareArticle]}
        urlTransform={(value, _key, node) => node.tagName === "img"
          ? safeBlogImageUrl(value) ?? ""
          : safeUrl(value) ?? ""}
        components={{
          a: ({ children, href, title }) =>
            href ? (
              <a href={href} title={title} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          pre: ({ children }) => (
            <pre dir="ltr" className="vh-code-block">
              {children}
            </pre>
          ),
          code: ({ children }) => <code dir="ltr">{children}</code>,
          img: ({ src, alt, title }) => src ? (
            <img src={src} alt={alt ?? ""} title={title} loading="lazy" decoding="async" />
          ) : null,
          table: ({ children }) => <div className="vh-blog-table-scroll"><table>{children}</table></div>,
          th: ({ children }) => <th dir={textDirection(proseText(children)) ?? "auto"}>{children}</th>,
          td: ({ children }) => <td dir={textDirection(proseText(children)) ?? "auto"}>{children}</td>,
          input: ({ node: _node, ...props }) => <input {...props} disabled />,
        }}
      >
        {body}
      </Markdown>
    </article>
  );
}
