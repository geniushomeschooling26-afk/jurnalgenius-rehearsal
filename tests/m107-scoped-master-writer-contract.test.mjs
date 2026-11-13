// M-107 source contract for disposable-only master writer cutover.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const sql=read('./fixtures/m107-scoped-master-writer-cutover.sql');
const http=read('./m107-scoped-master-writer-postgrest.test.mjs');
const readerSql=read('./fixtures/m107-epoch-reader-privilege-fix.sql');
const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
const pkg=JSON.parse(read('../package.json'));
const doc=read('../docs/counselor-reports/m107-scoped-master-writer-cutover.md');
const t=read('../server/api/_lib/adminTeachers.js');
const s=read('../server/api/_lib/adminSubjects.js');
const gates=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
const release=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));

test('M-107 revokes both direct master DML, global epoch UPDATE and legacy helper only in Docker',()=>{
  assert.match(sql,/M-107 DOCKER-ONLY/);
  assert.match(sql,/NEVER RUN ON SCHOOL SUPABASE/);
  assert.match(sql,/postgres-owned SECURITY DEFINER is TEST-ONLY/);
  assert.match(sql,/revoke insert,update,delete on table public.teachers,public.subjects\s+from service_role/i);
  assert.match(sql,/revoke update on table public.m082_master_epoch from service_role/);
  assert.match(sql,/revoke execute on function public.m082_rename_teacher/);
  assert.match(sql,/M107_MASTER_DIRECT_DML_REMAINS/);
  assert.match(sql,/M107_MASTER_COLUMN_UPDATE_REMAINS/);
  assert.match(sql,/M107_UNGUARDED_EPOCH_UPDATE_REMAINS/);
  assert.match(sql,/M107_LEGACY_MASTER_RPC_EXECUTABLE/);
  assert.match(readerSql,/revoke execute on function public.m082_read_hold/);
  assert.match(readerSql,/M107_EPOCH_DIRECT_UPDATE_REOPENED/);
  assert.match(readerSql,/create function public.m107_guarded_epoch_read_hold/);
  assert.match(readerSql,/for share of t,s,g/);
  assert.match(readerSql,/where id=1 for share/);
  assert.match(readerSql,/M107_SCOPED_READER_NOT_GRANTED/);
  assert.doesNotMatch(sql,/^[ \t]*LOCK[ \t]+TABLE\b/im);
  assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
  assert.ok(sql.trimEnd().endsWith("notify pgrst,'reload schema';"));
  for(const active of [t,s]){
    assert.match(active,/supabaseRest\(/);
    assert.doesNotMatch(active,/m107_guarded_master_write/);
  }
});

test('M-107 verifies revocable staff and global master grant before CAS epoch, fanout, source and audit',()=>{
  const tokens=[
    'for share of t,s,g',
    'update public.m082_master_epoch set revision=revision+1',
    "if p_operation<>'create' then",
    "if p_resource='teacher' then",
    'from public.journals j',
    'from public.counselor_reports cr',
    'insert into public.m107_master_write_audits('
  ].map(x=>sql.indexOf(x));
  assert.ok(tokens.every(x=>x>=0)&&tokens.every((x,i)=>i===0||x>tokens[i-1]),
    'M107_UNSAFE_MASTER_TRANSACTION_ORDER '+tokens);
  assert.match(sql,/and s.role=t.issued_role and s.m047_auth_epoch=t.auth_epoch/);
  assert.match(sql,/g.grant_kind='manage'/);
  assert.match(sql,/where id=1 and revision=p_expected_epoch returning revision/);
  assert.match(sql,/array_agg\(distinct x.student_id/);
  assert.match(sql,/M107_MASTER_NOT_FOUND/);
  assert.match(sql,/request_id text primary key/);
  assert.match(sql,/M107_GLOBAL_GRANT_PUBLICLY_EXPOSED/);
  assert.match(sql,/raise exception 'M107_MASTER_NOT_FOUND'/);
});

test('M-107 HTTP covers denial, both masters, shared fanout, audit rollback, preinsert create and epoch lock',()=>{
  assert.match(http,/M107_DISPOSABLE_INTERNAL_DOCKER_ONLY/);
  assert.match(http,/M107_MASTER_BYPASS/);
  assert.match(http,/M107_SCHEMA_CACHE_NOT_READY/);
  assert.match(http,/STAFF_MASTER_DENIED/);
  assert.match(http,/VERSION_CONFLICT/);
  assert.match(http,/M107_CROSS_STUDENT_FANOUT_MISSING/);
  assert.match(http,/m107-create-teacher/);
  assert.match(http,/m107-create-subject/);
  assert.match(http,/M107_FAILED_AUDIT_LEFT_EPOCH/);
  assert.match(http,/M107_MASTER_WRITER_BYPASSED_EPOCH_READER/);
  assert.match(http,/M107_READER_SAW_IN_FLIGHT_MASTER_MUTATION/);
  assert.match(http,/m107_guarded_epoch_read_hold/);
  assert.equal((http.match(/^test\('/gm)||[]).length,6);
});

test('M-107 runs only after M-105; all ten writers and fourteen release gates stay blocked',()=>{
  const start=runner.indexOf("Write-Host 'M-105 PASS:");
  const install=runner.indexOf('tests/fixtures/m107-scoped-master-writer-cutover.sql',start);
  const proof=runner.indexOf('tests/m107-scoped-master-writer-postgrest.test.mjs',start);
  const fix=runner.indexOf('tests/fixtures/m107-epoch-reader-privilege-fix.sql',install);
  assert.ok(start>=0&&install>start&&fix>install&&proof>fix);
  assert.match(runner,/docker network create --driver bridge --internal/);
  assert.match(runner,/docker network rm \$network/);
  assert.match(runner,/M-107 PASS: disposable teacher and subject master writer/);
  assert.equal(pkg.scripts['qa:offline'].includes(
    'tests/m107-scoped-master-writer-contract.test.mjs'),true);
  assert.equal(gates.productionReady,false);
  assert.equal(gates.activateWriters,false);
  assert.equal(gates.surfaceGates.length,10);
  assert.ok(gates.surfaceGates.every(x=>x.productionApproved===false));
  assert.equal(release.productionReady,false);
  assert.equal(Object.values(release.releaseGates).filter(x=>x===false).length,14);
  assert.match(doc,/Production tetap BLOCKED/);
  assert.match(doc,/Docker sementara/);
  assert.match(doc,/105\/105/);
  assert.match(doc,/77\/77/);
});
