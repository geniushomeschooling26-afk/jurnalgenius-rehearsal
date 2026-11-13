import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('D4B actual transaction locks require exact observed blocker, not elapsed time',()=>{
 const s=read('tests/m143j-concurrency.mjs');assert.match(s,/pg_blocking_pids\(pid\)/);assert.match(s,/wait_event_type='Lock'/);assert.match(s,/finished before actual lock was observed/);assert.match(s,/assert.equal\(proofs,11\)/);assert.match(s,/INDEPENDENT STUDENT PASS/);assert.match(s,/m101_academic_write_audits_pkey/);assert.equal((s.match(/\$m143j_audit\$/g)||[]).length,2);assert.match(s,/do \$m143j_audit\$ declare/);assert.match(s,/end; \$m143j_audit\$/);assert.match(s,/staffIssue\(d2,secondStaff,secondProvider\)/);assert.match(s,/begin isolation level read committed/);assert.match(s,/await a.end\(false\)/);
 assert.match(s,/s==='t'\?true:s==='f'\?false/);assert.match(s,/m143j-disposable-concurrency:/);assert.match(s,/inspect.HostConfig.PortBindings/);assert.match(s,/\.Internal,true/);
});
test('D4B counselor expiry is revalidated after the shared student gate',()=>{
 const s=read('db/rehearsal/m143/001-auth-counselor.sql');const i=s.indexOf('create function m140_counselor_private.m140_guarded_counselor_write');const body=s.slice(i,s.indexOf('reset role;',i));const gate=body.indexOf('where student_id=v_student for update');const expiry=body.indexOf('expires_at>clock_timestamp()',gate);const mutation=body.indexOf('insert into public.counselor_reports',gate);assert.ok(gate>0&&expiry>gate&&mutation>expiry);
 const runner=read('scripts/m143-clean-rehearsal.sh');assert.match(runner,/JG_M143_CONCURRENCY_CONTAINER="\$pg" node tests\/m143j-concurrency\.mjs/);
});
