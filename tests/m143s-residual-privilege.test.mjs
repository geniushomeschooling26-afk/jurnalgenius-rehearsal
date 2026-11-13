import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),sql=read('tests/m143s-residual-privilege-catalog.sql');
test('E3C4A exact inventory covers M143 public and private function declarations from thirteen packs',()=>{
 const m=JSON.parse(read('db/rehearsal/m143/manifest.json'));
 const pack=m.pack.map(p=>read(p.path)).join('\n');
 const publicNames=[...new Set([...pack.matchAll(/^create (?:or replace )?function public\.(m143_[a-z_]+)\(/gm)].map(x=>x[1]))].sort();
 const expectedPublic=[...sql.matchAll(/'public\.(m143_[a-z_]+)\([^']*\)'/g)].map(x=>x[1]).sort();
 assert.equal(publicNames.length,13);assert.deepEqual(expectedPublic,publicNames);
 const privateNames=[...pack.matchAll(/^create (?:or replace )?function (m143_[a-z_]+_private\.[a-z0-9_]+)\(/gm)].map(x=>x[1]).sort();
 const expectedPrivate=[...sql.matchAll(/\('((?:m143_[a-z_]+_private)\.[a-z0-9_]+)\([^']*\)','m143_[a-z_]+_owner',(?:true|false),(?:true|false)\)/g)].map(x=>x[1]).sort();
 assert.equal(privateNames.length,24);assert.deepEqual(expectedPrivate,privateNames);
 assert.match(sql,/M143S_UNREVIEWED_RPC/);assert.match(sql,/M143S_UNREVIEWED_PRIVATE/);
});
test('E3C4A exact seven historical audit closures, effective ACL and no persistent catalog writes',()=>{
 const line=sql.match(/closed_audits text\[\]:=array\[([^\]]+)\]/)[1];
 assert.deepEqual([...line.matchAll(/'([^']+)'/g)].map(x=>x[1]).sort(),['m140_counselor_write_audits','m142_counselor_admin_audits','m107_master_write_audits','m124_student_create_audits','m126_student_mutation_audits','m101_academic_write_audits','m104_journal_write_audits'].map(x=>'public.'+x).sort());
 for(const check of ['has_any_column_privilege','has_table_privilege','has_schema_privilege','pg_has_role','has_function_privilege','M143S_RAW_READ','M143S_RAW_DML'])assert.ok(sql.includes(check));
 assert.match(sql,/^begin read only;/m);assert.match(sql,/rollback;/);assert.doesNotMatch(sql,/\bcommit\s*;/i);
});
test('E3C4A fresh/populated/final runtime inventories and real disposable negative drift checks',()=>{
 const r=read('scripts/m143-clean-rehearsal.sh');
 assert.equal((r.match(/< tests\/m143s-residual-privilege-catalog\.sql/g)||[]).length,7);
 assert.match(r,/grant select\(material\) on public\.journals to service_role/);
 assert.match(r,/ERROR:  M143S_RAW_READ public\.journals service_role/);
 assert.match(r,/ERROR:  M143S_UNREVIEWED_RPC/);
 assert.match(r,/revoke select\(material\) on public\.journals from service_role/);
 assert.match(r,/drop function public\.m143_teacher_read\(\)/);
});
