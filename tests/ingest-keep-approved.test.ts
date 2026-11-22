import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

test('approved event remains approved on repeat ingest and retains its moderation and manual category fields',()=>{
  const sql=fs.readFileSync('docs/sql/fix-ingest-keep-approved.sql','utf8')
  const trigger=sql.split('create or replace function poruch_private.ingest_protect_publication()')[1].split('end $fn$;')[0]
  const reimport=trigger.split("elsif old.status='approved' then")[1]
  assert.ok(reimport)
  assert.match(reimport,/new\.status:='approved'/)
  assert.match(reimport,/new\.reviewed_at:=old\.reviewed_at/)
  assert.match(reimport,/new\.reviewed_by:=old\.reviewed_by/)
  assert.match(reimport,/new\.ever_approved_at:=coalesce\(old\.ever_approved_at/)
  assert.match(reimport,/new\.needs_review:=old\.needs_review/)
  assert.match(reimport,/old\.raw_data->>'moderation_manual_category'='true'/)
  assert.match(reimport,/new\.category:=old\.category/)
  assert.match(trigger,/new\.raw_data:=coalesce\(new\.raw_data,'\{\}'::jsonb\)\|\|jsonb_build_object\('moderation_manual_category',true\)/)
  assert.doesNotMatch(sql,/\$\$/)
})

test('diagnostics are read-only and restore previews only proven, future, non-hidden approvals',()=>{
  const diag=fs.readFileSync('docs/sql/diag-disappearing.sql','utf8')
  const restore=fs.readFileSync('docs/sql/restore-approved.sql','utf8')
  assert.match(diag,/ingest_publication_audit/)
  assert.match(diag,/source_id \+ external_id/)
  assert.match(diag,/source_url/)
  assert.match(diag,/previous_status/)
  assert.doesNotMatch(diag,/\b(insert|update|delete|alter|drop)\s+(into\s+)?public\./i)
  assert.ok(restore.indexOf('select e.id')<restore.indexOf('update public.ingested_events'))
  assert.match(restore,/ever_approved_at/)
  assert.match(restore,/ingest_publication_audit/)
  assert.match(restore,/coalesce\(e.ends_at,e.starts_at\)>now\(\)/)
  assert.match(restore,/ingest_is_hidden/)
  assert.match(restore,/moderator_unpublish_at/)
  assert.doesNotMatch(restore,/\$\$/)
  assert.doesNotMatch(restore,/tow_leads|svoya_/i)
})

test('one-run SQL is one idempotent transaction with the manual-category fix after the safety base and a final object check',()=>{
  const sql=fs.readFileSync('docs/sql/apply-2026-11-22.sql','utf8').replace(/^\uFEFF/,'')
  assert.match(sql,/^--[\s\S]*?\nbegin;/)
  assert.equal((sql.match(/^begin;\s*$/gm)??[]).length,1)
  assert.equal((sql.match(/^commit;\s*$/gm)??[]).length,1)
  assert.doesNotMatch(sql,/\$\$/)
  assert.match(sql,/create table if not exists poruch_private\.ingest_publication_audit/)
  assert.match(sql,/drop trigger if exists poruch_ingest_publication_guard/)
  const first=sql.indexOf('create or replace function poruch_private.ingest_protect_publication()')
  const second=sql.indexOf('create or replace function poruch_private.ingest_protect_publication()',first+1)
  assert.ok(first>=0&&second>first)
  assert.ok(sql.indexOf("moderation_manual_category",second)>second)
  assert.ok(sql.lastIndexOf('select object_name, object_exists')>sql.lastIndexOf('commit;'))
  assert.match(sql,/to_regprocedure\('poruch_private\.ingest_item_core\(uuid,uuid,jsonb\)'\)/)
  assert.doesNotMatch(sql,/incident_restore|tow_leads|svoya_/i)
})
