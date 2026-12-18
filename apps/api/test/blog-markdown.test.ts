import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validBlogMarkdown } from '../src/blog-markdown';

test('blog Markdown accepts Crepe defaults except math and remote images', () => {
  const body = [
    '# Main heading',
    '###### Small heading',
    '~~Removed~~ and **kept**.',
    '| Persian | English |\n| --- | --- |\n| سلام | Hello |',
    '- [x] تمام شد\n- [ ] Next',
    '---',
    '![Local image](/api/blog-images/cblogimg1234567890123456)',
  ].join('\n\n');

  assert.equal(validBlogMarkdown(body), true);
});

test('blog Markdown rejects unsafe markup, links, and image sources', () => {
  for (const body of [
    '<script>bad()</script>',
    '[unsafe](javascript:alert(1))',
    '![remote](https://example.org/image.png)',
    '![local](file:///tmp/image.png)',
    '![data](data:image/png;base64,AAAA)',
  ]) {
    assert.equal(validBlogMarkdown(body), false, body);
  }
});
