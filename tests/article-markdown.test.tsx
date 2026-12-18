import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { validBlogMarkdown } from '../apps/api/src/blog-markdown';
import { blogImageIds } from '../apps/api/src/blog-image-references';
import { ArticleMarkdown } from '../apps/web/components/hub/article-markdown';
import { codeLanguage } from '../apps/web/components/hub/article-code';
import { highlightCode } from '../apps/web/components/hub/code-highlight';

const render = (body: string) => renderToStaticMarkup(<ArticleMarkdown body={body} />);

test('the reader and API resolve the first definition of a blog image consistently', () => {
  const body = '![shot][pic]\n\n[pic]: /api/blog-images/firstimage\n[pic]: https://example.org/other';
  assert.ok(validBlogMarkdown(body));
  assert.match(render(body), /<img [^>]*src="\/api\/blog-images\/firstimage"/);
  const nested = '![shot][pic]\n\n> [pic]: /api/blog-images/firstimage\n\n[pic]: /api/blog-images/secondimage';
  assert.deepEqual(blogImageIds(nested), ['firstimage']);
  assert.match(render(nested), /<img [^>]*src="\/api\/blog-images\/firstimage"/);
  assert.equal(validBlogMarkdown(nested.replace('/api/blog-images/firstimage', 'https://example.org/img')), false);
});

test('blog Markdown keeps each block in its own direction and renders references', () => {
  const body = [
    '## تغییرات اصلی',
    'vhouse برای برنامه‌نویسان فارسی‌زبان **مفید** است، نسخهٔ ۲.۰!',
    '### English title',
    'An English paragraph with *فارسی*.',
    '- گزینهٔ یک\n- English item',
    '1. One\n2. Two',
    '[منبع اصلی](https://example.org/release)',
    '> [منبع][source]',
    '[source]: https://example.org/long-english-source',
  ].join('\n\n');
  assert.ok(validBlogMarkdown(body));
  const html = render(body);
  assert.match(html, /<h2 dir="rtl">تغییرات اصلی<\/h2>/);
  assert.match(html, /<p dir="rtl">vhouse .*<strong>مفید<\/strong>/);
  assert.match(html, /<h3 dir="ltr">English title/);
  assert.match(html, /<p dir="ltr">An English paragraph with <em>فارسی/);
  assert.match(html, /<li dir="rtl">گزینهٔ یک/);
  assert.match(html, /<li dir="ltr">English item/);
  assert.match(html, /<ol dir="ltr">/);
  assert.match(html, /<blockquote dir="rtl">/);
  assert.match(html, /href="https:\/\/example.org\/release"/);
  assert.doesNotMatch(html, /\[منبع اصلی\]/);
  assert.match(html, /href="https:\/\/example.org\/long-english-source"/);
  assert.match(html, /rel="noopener noreferrer"/);
});

test('plain lines, escaped punctuation, code and mixed scripts remain readable', () => {
  const body = [
    'خط نخست\nخط دوم  \nخط سوم', '\\## Notes', 'a < b',
    'دستور `npm install a-long-package-name` را بنویسید.',
    '```js\nconst text = "<b>سلام</b>";\n```',
  ].join('\n\n');
  assert.ok(validBlogMarkdown(body));
  const html = render(body);
  assert.equal(html.match(/<br\/>/g)?.length, 2);
  assert.match(html, /## Notes/);
  assert.match(html, /a &lt; b/);
  assert.match(html, /<p dir="rtl">دستور <code dir="ltr">npm install/);
  assert.match(html, /<pre dir="ltr"[^>]*><code dir="ltr">const text = .*&lt;b&gt;سلام/);
  assert.match(html, /<bdi>JavaScript<\/bdi>/);
  assert.equal(html.match(/<button /g)?.length, 1);
});

test('Crepe default formatting renders as safe GFM except mathematical formulas', () => {
  const body = [
    '# Main heading',
    '###### Small heading',
    '~~Removed~~ and **kept**.',
    '| Persian | English |\n| --- | --- |\n| سلام | Hello |',
    '- [x] تمام شد\n- [ ] Next',
    '---',
  ].join('\n\n');
  assert.ok(validBlogMarkdown(body));
  const html = render(body);
  assert.match(html, /<h1 dir="ltr">Main heading<\/h1>/);
  assert.match(html, /<h6 dir="ltr">Small heading<\/h6>/);
  assert.match(html, /<del>Removed<\/del>/);
  assert.match(html, /<table[^>]*>/);
  assert.match(html, /<td dir="rtl"[^>]*>سلام<\/td>/);
  assert.match(html, /<input[^>]*disabled/);
  assert.match(html, /<hr\/>/);
});

test('only known fence languages load and Shiki preserves the literal source in both themes', async () => {
  assert.equal(codeLanguage('JS'), 'javascript');
  assert.equal(codeLanguage('ts'), 'typescript');
  assert.equal(codeLanguage('py'), 'python');
  for (const tag of ['', 'unknown', 'constructor', '__proto__', '../../javascript']) {
    assert.equal(codeLanguage(tag), undefined);
    const html = render('```' + tag + '\n<b>سلام</b>\n```');
    assert.match(html, /<code dir="ltr">&lt;b&gt;سلام&lt;\/b&gt;<\/code>/);
    assert.doesNotMatch(html, /<b>|language-/);
  }
  const source = 'const text = "<b>می‌نویسم</b>";\n\n  // مثال  \n';
  const lines = await highlightCode(source, 'javascript');
  assert.equal(lines.map(line => line.map(token => token.content).join('')).join('\n'), source);
  const { dark, light } = lines[0][0].variants;
  assert.ok(dark.color && light.color && dark.color !== light.color);
});

test('unsafe and unsupported sources fail validation and legacy rows render as escaped text', () => {
  for (const body of [
    '<script>example</script>', '<iframe></iframe>', '<b onclick="example">Bold</b>',
    '![remote](https://example.org/image)', '----',
    '[x](javascript:example)', '[x](javascript&#58;example)', '[x](//example.org)',
    '[x](https://user:pass@example.org)', '[x](https://example.org/&#9;example)',
    '[x][id]\n\n[id]: data:text/plain,example', 'Safe text\n\n[unused]: file:///example',
    '> '.repeat(40) + 'nested', '##', '>', '[source]: https://example.org', '   ',
  ]) {
    assert.equal(validBlogMarkdown(body), false, body);
    assert.equal(render(body), renderToStaticMarkup(<>{body}</>), body);
  }
});
