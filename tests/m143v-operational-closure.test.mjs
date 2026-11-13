import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),m=JSON.parse(read('db/rehearsal/m143/manifest.json')),h=JSON.parse(read('db/rehearsal/m143/operational-handoff.json')),sql=read('db/rehearsal/m143/013-audit-read-closure.sql');
test('E3C4D exact seven audit SELECT revocations, no source or audit mutation',()=>{
 assert.equal(m.pack.length,13);assert.equal(h.candidatePacks,13);
 assert.deepEqual([...sql.matchAll(/public\.(m[0-9]+_[a-z_]+_audits)/g)].map(x=>'public.'+x[1]),h.closedAuditTables);
 assert.equal(h.closedAuditTables.length,7);assert.deepEqual(h.rawAuditSelectExceptions,[]);
 assert.match(sql,/revoke select on table[\s\S]+from public,anon,authenticated,service_role;/);
 assert.doesNotMatch(sql,/^\s*(?:grant|insert|update|delete|truncate|drop|create|alter)\b/im);
 const catalog=read('tests/m143s-residual-privilege-catalog.sql'),transport=read('tests/m143e-clean-postgrest.test.mjs');
 assert.match(catalog,/if has_any_column_privilege\(r,f\.oid,'SELECT'\) then raise exception 'M143S_RAW_READ/);
 assert.doesNotMatch(catalog,/audit_exceptions|allow_read/);
 for(const t of h.closedAuditTables){assert.ok(catalog.includes("'"+t+"'"));assert.ok(transport.includes("'"+t.slice(7)+"'"));}
});
test('E3C4D all three rehearsal pack paths and exact restored-audit drift probe',()=>{
 const r=read('scripts/m143-clean-rehearsal.sh');assert.equal((r.match(/"\$pack_m"/g)||[]).length,3);
 assert.match(r,/grant select on public\.m104_journal_write_audits to service_role/);
 assert.match(r,/ERROR:  M143S_RAW_READ public\.m104_journal_write_audits service_role/);
 assert.match(r,/revoke select on public\.m104_journal_write_audits from service_role/);
 assert.match(r,/negative audit read drift PASS/);
});
test('E3C4D handoff cannot substitute disposable evidence for hosted approvals',()=>{
 assert.equal(h.status,'candidate_only_blocked');assert.equal(h.disposableBaseline.offline,418);
 assert.equal(h.hostedGates.length,15);assert.equal(new Set(h.hostedGates.map(x=>x.id)).size,15);assert.ok(h.hostedGates.every(x=>x.passed===false&&x.evidence===null));
 for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment']){assert.equal(h[k],false);assert.equal(m[k],false);}
 assert.ok(Object.values(m.approvals).every(x=>x===null));assert.equal(h.retention.owner,null);assert.equal(h.retention.durationDays,null);
 for(const k of ['automaticDeletion','slotReuse','partitionRotation','historicalBackfill','automaticReconciliationWrite','policyApproved'])assert.equal(h.retention[k],false);
 const w=JSON.parse(read('tests/fixtures/m095-source-writer-cutover-gates.json')),a=JSON.parse(read('tests/fixtures/m090-archive-security-release-gates.json'));
 assert.equal(w.surfaceGates.length,10);assert.ok(w.surfaceGates.every(x=>x.productionApproved===false));assert.equal(Object.keys(a.releaseGates).length,14);assert.ok(Object.values(a.releaseGates).every(x=>x===false));
});
