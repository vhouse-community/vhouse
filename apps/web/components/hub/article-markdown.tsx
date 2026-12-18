import type { Root } from 'mdast';
import React from 'react';
import Markdown, { type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { prepareBlog, safeBlogImageUrl, safeUrl } from '../../lib/blog-markdown';
import { textDirection } from '../../lib/text-direction';
import { ArticleCode } from './article-code';

const elements = [
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del', 'ol', 'ul', 'li',
  'blockquote', 'pre', 'code', 'br', 'hr', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'input', 'img',
];

function prepareArticle() {
  return (tree: Root, file: { value: unknown }) => {
    // Preserve the entire source of unsupported legacy posts, including literal line breaks.
    if (!prepareBlog(tree)) {
      tree.children = [{ type: 'text', value: String(file.value) }];
    } else {
      remarkBreaks()(tree);
    }
  };
}

function CodeBlock({ node, children }: React.PropsWithChildren<ExtraProps>) {
  const code = node?.children[0];
  if (code?.type !== 'element' || code.tagName !== 'code' || code.children[0]?.type !== 'text') {
    return <pre dir="ltr">{children}</pre>;
  }
  const classes = code.properties.className;
  const tag = Array.isArray(classes) ? String(classes[0]).replace(/^language-/, '') : '';
  // mdast-util-to-hast appends one newline to nonempty code blocks.
  const source = code.children[0].value.replace(/\n$/, '');
  return <ArticleCode key={source} source={source} tag={tag}/>;
}

function proseText(children: React.ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(proseText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(children)) {
    if (children.type === 'code') return '';
    return proseText(children.props.children);
  }
  return '';
}

export function ArticleMarkdown({ body }: { body: string }) {
  return (
    <Markdown skipHtml allowedElements={elements} remarkPlugins={[remarkGfm, prepareArticle]}
      urlTransform={(value, _key, node) => node.tagName === 'img'
        ? safeBlogImageUrl(value) ?? ''
        : safeUrl(value) ?? ''}
      components={{
        a: ({ children, href, title }) => <a href={href} title={title} rel="noopener noreferrer">{children}</a>,
        img: ({ src, alt, title }) => src
          ? <img src={src} alt={alt ?? ''} title={title} loading="lazy" decoding="async"
            style={{ display: 'block', maxWidth: '100%', height: 'auto', borderRadius: 12, marginBlock: '1rem' }} />
          : null,
        table: ({ children }) => <div style={{ maxWidth: '100%', overflowX: 'auto', marginBlock: '1rem' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'start' }}>{children}</table>
        </div>,
        th: ({ children }) => <th dir={textDirection(proseText(children)) ?? 'auto'}
          style={{ border: '1px solid var(--line)', padding: '.55rem .75rem', textAlign: 'start' }}>{children}</th>,
        td: ({ children }) => <td dir={textDirection(proseText(children)) ?? 'auto'}
          style={{ border: '1px solid var(--line)', padding: '.55rem .75rem', verticalAlign: 'top' }}>{children}</td>,
        input: ({ node: _node, ...props }) => <input {...props} disabled />,
        pre: CodeBlock,
        code: ({ children }) => <code dir="ltr">{children}</code>,
      }}>
      {body}
    </Markdown>
  );
}
