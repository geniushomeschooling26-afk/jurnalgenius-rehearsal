// M144B2 source-only manifest validation, synthetic history generator and hash checks.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const c=JSON.parse(read('db/rehearsal/m144/backup-restore.json'));
const p=JSON.parse(read('db/rehearsal/m144/preflight.json'));
const port=JSON.parse(read('db/rehearsal/m144/pg17-portability.json'));
assert.equal(c.status,'candidate_only_blocked');assert.equal(c.dataScope,'synthetic_only');
assert.equal(c.portabilityCandidate,'51e2fdb26f3e73f32d996b22d2151f8ad755d883');assert.equal(c.portabilityRun,43385209375);
assert.equal(c.originalCandidate,p.candidate.commit);assert.deepEqual(c.preamble,port.preamble);
assert.deepEqual(c.pack,p.candidate.pack);assert.equal(c.pack.length,13);assert.equal(c.baseline.length,14);
assert.deepEqual(c.baseline.map(x=>x.path),p.candidate.baseline.map(x=>x.path));
assert.equal(new Set(c.baseline.map(x=>x.version)).size,14);
for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment','hostedProof'])assert.equal(c[k],false);
assert.ok(Object.values(c.approvals).every(x=>x===null));
for(const [i,x] of c.baseline.entries()){
 assert.match(x.version,/^\d{14}$/);assert.equal(x.name,x.path.split('/').pop().slice(15,-4));
 const b=read(x.path);assert.equal(sha(b),x.sha256);assert.equal(blob(b),p.candidate.baseline[i].gitBlob);
}
for(const x of [...c.pack,c.preamble])assert.equal(blob(read(x.path)),x.gitBlob);
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const snapshot={reportType:'internal_preview',finalized:false,issuable:false,student:{id:'20000000-0000-4000-8000-000000000143'},month:'2026-01',activityTruncated:false,activities:[],journalEntryCounts:{}};
const expectedArchiveHash=sha(canonical(snapshot));
const sqlText=s=>"convert_from(decode('"+Buffer.from(s).toString('hex')+"','hex'),'UTF8')";
const mode=process.argv[2];
if(mode==='--emit-history'){
 console.log('create schema supabase_migrations; revoke all on schema supabase_migrations from public,anon,authenticated,service_role;');
 console.log('create table supabase_migrations.schema_migrations(version text primary key, name text not null, statements text[] not null); alter table supabase_migrations.schema_migrations enable row level security; revoke all on table supabase_migrations.schema_migrations from public,anon,authenticated,service_role;');
 for(const x of c.baseline)console.log("insert into supabase_migrations.schema_migrations(version,name,statements) values ('"+x.version+"',"+sqlText(x.name)+",array["+sqlText(read(x.path))+"]);");
 // Existing M143 synthetic seed deliberately has a placeholder hash; make this B2 fixture genuinely valid.
 console.log("update public.student_report_draft_archives set snapshot_hash='"+expectedArchiveHash+"' where id='60000000-0000-4000-8000-000000000143';");
}else if(mode==='--verify-history'){
 const actual=JSON.parse(readFileSync(0,'utf8'));
 assert.deepEqual(actual,c.baseline.map(x=>({version:x.version,name:x.name,sha256:x.sha256,statement_count:1})));
 console.log('M-144B2 history PASS: 14 exact versions, names and SQL SHA-256');
}else if(mode==='--verify-archive'){
 const row=JSON.parse(readFileSync(0,'utf8'));
 assert.equal(row.id,'60000000-0000-4000-8000-000000000143');assert.deepEqual(row.snapshot_data,snapshot);
 assert.equal(row.snapshot_hash,expectedArchiveHash);assert.equal(sha(canonical(row.snapshot_data)),row.snapshot_hash);
 console.log('M-144B2 legacy archive digest PASS: actual canonical Node SHA-256');
}else if(mode==='--check'){
 console.log('M-144B2 pinned baseline 14/14, packs 13/13, PG17 preamble fingerprint PASS');
}else throw Error('M144B2_UNKNOWN_MODE');
