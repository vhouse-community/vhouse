import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { startTestApp } from './test-app';
import { Database } from '../src/database';

const index='Post_projectId_hidden_kind_createdAt_id_idx';

test('project feedback index is migrated and gives a selective seek without a separate sort', {timeout:120_000},async t=>{
  process.env.NODE_ENV='test';
  const {app}=await startTestApp(t);
  const db=app.get(Database);
  const columns=await db.$queryRawUnsafe<{seqno:bigint;name:string}[]>('PRAGMA index_info("'+index+'")');
  assert.deepEqual(columns.map(column=>column.name),['projectId','hidden','kind','createdAt','id']);
  const plan=await db.$queryRawUnsafe<{detail:string}[]>('EXPLAIN QUERY PLAN SELECT id,createdAt FROM Post WHERE projectId = ? AND hidden = 0 AND kind = ? AND (topic IS NULL OR topic <> ?) ORDER BY createdAt DESC,id DESC LIMIT 16','fictional-project','discussion','help');
  assert.ok(plan.some(row=>row.detail.includes(index)&&row.detail.includes('projectId=?')),'Expected a project-scoped index seek: '+JSON.stringify(plan,(_,value)=>typeof value==='bigint'?Number(value):value));
  assert.ok(!plan.some(row=>row.detail.includes('TEMP B-TREE')),'Expected the same index to supply sort order');
  const count=await db.$queryRawUnsafe<{detail:string}[]>('EXPLAIN QUERY PLAN SELECT COUNT(*) FROM Post WHERE projectId = ? AND hidden = 0 AND kind = ?','fictional-project','discussion');
  assert.ok(count.some(row=>row.detail.includes('COVERING INDEX '+index)),'Project count should use a covering index');
});

test('Post index column order agrees across SQLite, PostgreSQL and deployment migration',()=>{
  const prisma=resolve(__dirname,'../prisma');
  for(const schema of ['schema.prisma','schema.postgresql.prisma']) {
    const text=readFileSync(resolve(prisma,schema),'utf8');
    const model=text.match(/model Post \{([\s\S]*?)\n\}/)?.[1];
    assert.ok(model);
    assert.match(model,/@@index\(\[projectId, hidden, kind, createdAt, id\]\)/);
  }
  const migration=readFileSync(resolve(prisma,'migrations/20261226001000_project_feedback_index/migration.sql'),'utf8')
    .replace(/^--.*$/gm,'').trim();
  assert.equal(migration,'CREATE INDEX CONCURRENTLY "'+index+'" ON "Post"("projectId", "hidden", "kind", "createdAt", "id");');
});
