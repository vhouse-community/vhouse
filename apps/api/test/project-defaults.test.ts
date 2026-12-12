import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectInput } from '../src/validation';
const base = { name: 'Simple project', tagline: 'A project without classification', description: 'A valid idea-stage project without a required category or type.', stage: 'idea', tags: [] };
test('new projects do not require category or type selection', () => {
 const value = projectInput.parse(base);
 assert.equal(value.category, 'other');
 assert.equal(value.kind, undefined);
});
test('legacy category and type metadata remains valid', () => {
 const value = projectInput.parse({ ...base, category: 'design', kind: 'game' });
 assert.equal(value.category, 'design');
 assert.equal(value.kind, 'game');
});
test('unsupported classification values are still rejected', () => {
 assert.equal(projectInput.safeParse({ ...base, category: 'unexpected' }).success, false);
 assert.equal(projectInput.safeParse({ ...base, kind: 'unexpected' }).success, false);
});

test('projects accept typed images and sort estimates with explicit zero values', () => {
 const value = projectInput.parse({
  ...base,
  images: [{ data: '/9j///8A/9k=', kind: 'mobile' }, { id: 'cm4pyxctw0000ys00kp5duz13', kind: 'tablet' }],
  monthlyEstimates: [{ month: '2026-10', users: 120 }, { month: '2026-11', revenue: 0, currency: 'IRR' }],
 });
 assert.equal(value.images?.[0].kind, 'mobile');
 assert.equal(value.images?.[1].kind, 'tablet');
 assert.deepEqual(value.monthlyEstimates, [
  { month: '2026-11', revenue: 0, users: null, currency: 'IRR' },
  { month: '2026-10', users: 120, revenue: null, currency: 'USD' },
 ]);
});

test('projects reject invalid image types, malformed months, and duplicate estimates', () => {
 assert.equal(projectInput.safeParse({ ...base, images: [{ id: 'cm4pyxctw0000ys00kp5duz13', kind: 'desktop' }] }).success, false);
 for (const monthlyEstimates of [
  [{ month: '2026-13', revenue: 0 }],
  [{ month: '2026-10', users: -1 }],
  [{ month: '2026-10' }],
  [{ month: '2026-10', revenue: 0 }, { month: '2026-10', users: 1 }],
 ]) assert.equal(projectInput.safeParse({ ...base, monthlyEstimates }).success, false);
});

test('projects keep one icon outside the five-screenshot limit', () => {
 const screen = (n: number) => ({ id: `cm4pyxctw000${n}ys00kp5duz13`, kind: 'web' as const });
 const icon = (n: number) => ({ id: `cm4pyxctw000${n}ys00kp5duz14`, kind: 'icon' as const });
 const screens = [1, 2, 3, 4, 5].map(screen);
 assert.equal(projectInput.safeParse({ ...base, images: [...screens, icon(6)] }).success, true);
 assert.equal(projectInput.safeParse({ ...base, images: [...screens, screen(6)] }).success, false);
 assert.equal(projectInput.safeParse({ ...base, images: [screens[0], icon(6), icon(7)] }).success, false);
});
