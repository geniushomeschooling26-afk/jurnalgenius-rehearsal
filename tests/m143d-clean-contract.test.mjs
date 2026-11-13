import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('db/rehearsal/m143/004-atomic-draft-archive.sql');
test('M-143C2 source-built archive, exact scope and lock order without global locks',()=>{
 assert.doesNotMatch(sql,/lock table|pg_sleep|p_hold_ms|p_snapshot jsonb,p_hash/i);
 const i=sql.indexOf('for share of t,s,g'),j=sql.indexOf('where id=1 for share',i),k=sql.indexOf('where student_id=p_student for share',j),m=sql.indexOf('v_snapshot:=m143_archive_private.materialize',k);assert.ok(i>=0&&i<j&&j<k&&k<m);
 assert.match(sql,/status in \('submitted','verified'\)/);assert.match(sql,/limit 1001/);assert.match(sql,/v_count>1000/);
 assert.match(sql,/expected_metadata\(v_snapshot\)/);assert.match(sql,/activityTruncated',false/);
});
test('M-143C2 versioned digest and immutable historical bytes, no legacy read fallback',()=>{
 assert.match(sql,/digest_scheme text not null default 'legacy-node-v1'/);assert.match(sql,/alter column digest_scheme set default 'pg-jsonb-v1'/);
 assert.match(sql,/sha256\(pg_catalog.convert_to\(v_snapshot::text,'UTF8'\)\)/);assert.match(sql,/Legacy content is a scoped server-only envelope/);assert.match(sql,/'digestInput'/);
 assert.match(sql,/revoke all on public.student_report_draft_archives from public,anon,authenticated,service_role/);
 assert.match(sql,/enable always trigger m143_archive_immutable/);assert.match(sql,/archive_write_control values\(true,false\)/);
});
test('M-143C2 exact RPC only, private materializer and atomic actor audit',()=>{
 assert.match(sql,/create function public.m143_archive_access\(p_digest text,p_action text,p_student uuid,p_month date,p_archive uuid,p_format text,p_cursor_at timestamptz,p_cursor_id uuid,p_request text\)/);
 assert.match(sql,/revoke all on function m143_archive_private.expected_metadata\(jsonb\),m143_archive_private.materialize\(uuid,date\) from public,anon,authenticated,service_role/);
 assert.match(sql,/insert into public.student_report_draft_archives[\s\S]*?insert into m042_audit_prototype.academic_action_events/);
 assert.match(sql,/draft_export','success','draft_archive'/);
 const m=JSON.parse(read('db/rehearsal/m143/manifest.json'));assert.equal(m.productionReady,false);assert.ok(m.scope.includes('legacy_archive_server_verified_envelope'));
});
