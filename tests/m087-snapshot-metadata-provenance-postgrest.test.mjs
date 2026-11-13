// M-087: source provenance blind spot in metadata; internal Docker only.
// The RPC remains a CI-only prototype with unsafe M-058 global SHARE locks.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M087_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const input=b64({alg:'HS256',typ:'JWT'})+'.'
  +b64({role:'service_role',iat:now,exp:now+1800});
const jwt=input+'.'+crypto.createHmac('sha256',secret).update(input).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const month='2026-04-01';
const archivePath='student_report_draft_archives?student_id=eq.'+
  student+'&report_month=eq.'+month+
  '&select=id,snapshot_data,snapshot_hash&order=snapshot_hash.asc';

async function api(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const rpc=(name,data)=>api('rpc/'+name,{method:'POST',data});
const archive=snapshot=>rpc('m086_archive_with_db_digest',{
  p_student_id:student,p_month:month,p_snapshot:snapshot,
});
async function archiveRows(){
  const r=await api(archivePath);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
}
let valid=null,modified=null,createdHash=null;
test('M-087 metadata-only changes create another DB-hashed archive for identical sources',async()=>{
  const before=await archiveRows();
  assert.equal(before.length,2,'M087_REQUIRES_M086_GOOD_AND_RAW_BYPASS');
  assert.deepEqual(before[0].snapshot_data,before[1].snapshot_data,
    'M087_PREVIOUS_ARCHIVES_HAVE_DIFFERENT_CONTENT');
  valid=structuredClone(before[0].snapshot_data);
  assert.equal(valid.month,'2026-04');
  assert.equal(valid.student.id,student);
  modified=structuredClone(valid);
  modified.warnings=[...modified.warnings,
    'M087 synthetic warning invented by caller, not derived from school'];
  modified.missing=[...modified.missing,
    'M087 synthetic missing field invented by caller'];

  // Current M-058 checks metadata SHAPE, not whether this metadata has
  // authoritative provenance. DB-computed hashes cannot fix this alone.
  const forged=await archive(modified);
  assert.equal(forged.status,200,JSON.stringify(forged));
  assert.equal(forged.body.success,true,JSON.stringify(forged));
  assert.equal(forged.body.status,'created');
  assert.match(forged.body.snapshotHash,/^[a-f0-9]{64}$/);
  createdHash=forged.body.snapshotHash;

  const digest=await rpc('m084_postgres_snapshot_digest',{
    p_snapshot:modified,p_claimed_hash:null,
  });
  assert.equal(digest.status,200,JSON.stringify(digest));
  assert.equal(digest.body.hash,createdHash);
  const after=await archiveRows();
  assert.equal(after.length,3,'M087_FAKE_METADATA_NOT_PERSISTED');
  const added=after.find(x=>x.snapshot_hash===createdHash);
  assert.ok(added);
  assert.deepEqual(added.snapshot_data,modified);
  assert.deepEqual(
    Object.keys(added.snapshot_data).sort(),
    Object.keys(valid).sort()
  );
  assert.notDeepEqual(added.snapshot_data,valid);
});

test('M-087 source-backed student tampering is rejected and does not add an archive',async()=>{
  assert.ok(modified&&createdHash,'M-087 first test must run');
  const sourceTamper=structuredClone(modified);
  sourceTamper.student.name='M087 FAKE STUDENT';
  const refused=await archive(sourceTamper);
  assert.equal(refused.status,200,JSON.stringify(refused));
  assert.deepEqual(refused.body,{success:false,code:'STUDENT_CHANGED'});
  const after=await archiveRows();
  assert.equal(after.length,3,'M087_STUDENT_TAMPER_CREATED_ARCHIVE');
});

test('M-087 invalid metadata shape and anonymous calls fail closed',async()=>{
  assert.ok(modified,'M-087 first test must run');
  const nonString=structuredClone(modified);
  nonString.warnings=[{fake:'not allowed'}];
  const invalid=await archive(nonString);
  assert.equal(invalid.status,200,JSON.stringify(invalid));
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_SNAPSHOT'});
  const unknown=structuredClone(modified);
  unknown.metadataNotAllowed=true;
  const extra=await archive(unknown);
  assert.equal(extra.status,200,JSON.stringify(extra));
  assert.deepEqual(extra.body,{success:false,code:'INVALID_SNAPSHOT'});
  const denied=await api('rpc/m086_archive_with_db_digest',{
    method:'POST',anonymous:true,
    data:{p_student_id:student,p_month:month,p_snapshot:modified},
  });
  assert.ok([401,403,404].includes(denied.status),
    'M087_ANON_DB_HASH_ARCHIVE_ALLOWED: '+denied.status);
  assert.equal((await archiveRows()).length,3);
});
