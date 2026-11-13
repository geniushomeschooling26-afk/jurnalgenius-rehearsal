import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('db/rehearsal/m143/003-guarded-journal-academic.sql');
test('M-143C1 clean source owners and invoker-only legacy helpers',()=>{
 assert.doesNotMatch(sql,/pg_sleep|p_hold_ms|m\d{3}_test_|47000000-0000/);
 for(const n of ['m143_academic_owner','m143_journal_owner'])assert.match(sql,new RegExp('create role '+n+' nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls'));
 assert.match(sql,/create function m143_journal_private\.create_journal_from_payload[\s\S]*?security invoker/);
 assert.match(sql,/revoke all on function m143_journal_private\.create_journal_from_payload\(jsonb\),m143_journal_private\.update_journal_from_payload\(jsonb\) from public,anon,authenticated,service_role/);
 assert.match(sql,/alter function public\.record_journal_audit\(\) security invoker/);
});
test('M-143C1 journal revalidates resolved identity after all student locks, before private mutation',()=>{
 const i=sql.indexOf('foreach v_student_id in array v_all_ids loop\n    perform 1'),j=sql.indexOf('v_recheck_ids is distinct from v_new_ids'),k=sql.indexOf('v_result:=m143_journal_private.update_journal_from_payload');
 assert.ok(i>=0&&i<j&&j<k);assert.match(sql,/unnest\(v_old_ids\|\|v_new_ids\)/);assert.match(sql,/order by x\.id/);
});
test('M-143C1 academic and journal atomic audits and closed controls',()=>{
 assert.match(sql,/m143_academic_private\.admin_save_student_academic_profile/);
 assert.match(sql,/update public\.m059_student_write_gates[\s\S]*?insert into public\.m101_academic_write_audits/);
 assert.match(sql,/update public\.m059_student_write_gates[\s\S]*?insert into public\.m104_journal_write_audits/);
 assert.match(sql,/source_write_control values\('academic',false\),\('journal',false\)/);
 assert.equal((sql.match(/enable always trigger m143c_source_write_barrier/g)||[]).length,4);
 const manifest=JSON.parse(read('db/rehearsal/m143/manifest.json'));assert.equal(manifest.productionReady,false);assert.ok(manifest.scope.includes('atomic_archive_creation_export'));
});
