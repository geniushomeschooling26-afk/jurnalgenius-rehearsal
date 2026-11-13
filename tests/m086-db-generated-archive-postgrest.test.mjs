// M-086: DB-generated hash archive candidate and direct M-058 bypass test.
// Docker-internal synthetic SQL only. NOT a production archive endpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M086_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const ts=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'
  +enc({role:'service_role',iat:ts,exp:ts+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const period='2026-04-01';
async function request(path,{method='GET',body,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+token}:{}),
      ...(body?{'Content-Type':'application/json'}:{}),
    },
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const rpc=(name,body)=>request('rpc/'+name,{method:'POST',body});
const archiveUrl='student_report_draft_archives?student_id=eq.'+student
  +'&report_month=eq.'+period
  +'&select=id,snapshot_hash,snapshot_data,status&order=snapshot_hash.asc';
let snapshot=null;
let verifiedHash=null;
test('M-086 wrapper creates/reuses archive with database-generated digest and no p_hash',async()=>{
  const original=await request('student_report_draft_archives?student_id=eq.'
    +student+'&report_month=eq.2026-02-01&select=snapshot_data');
  assert.equal(original.status,200,JSON.stringify(original));
  assert.equal(original.body.length,1,JSON.stringify(original));
  const row=await request('students?id=eq.'+student+
    '&select=id,code,name,level,category,is_active');
  assert.equal(row.status,200,JSON.stringify(row));
  assert.equal(row.body.length,1,JSON.stringify(row));
  const current=row.body[0];
  snapshot=structuredClone(original.body[0].snapshot_data);
  snapshot.month='2026-04';
  snapshot.attitudes.month='2026-04';
  snapshot.student={
    id:current.id,code:current.code,name:current.name,
    level:current.level,category:current.category,
    isActive:current.is_active,
  };
  // M-079's original fixture has no activity or counselor in this period.
  assert.deepEqual(snapshot.activities,[]);
  assert.equal(snapshot.counselor,null);
  const body={p_student_id:student,p_month:period,p_snapshot:snapshot};
  const first=await rpc('m086_archive_with_db_digest',body);
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(first.body.success,true,JSON.stringify(first));
  assert.equal(first.body.status,'created');
  assert.match(first.body.snapshotHash,/^[0-9a-f]{64}$/);
  verifiedHash=first.body.snapshotHash;

  // M-084's independent read-only digest computes same DB-origin encoding.
  const digest=await rpc('m084_postgres_snapshot_digest',{
    p_snapshot:snapshot,p_claimed_hash:null,
  });
  assert.equal(digest.status,200,JSON.stringify(digest));
  assert.equal(digest.body.hash,verifiedHash);
  assert.equal(crypto.createHash('sha256')
    .update(digest.body.serialized,'utf8').digest('hex'),verifiedHash);

  const reused=await rpc('m086_archive_with_db_digest',body);
  assert.equal(reused.status,200,JSON.stringify(reused));
  assert.equal(reused.body.success,true);
  assert.equal(reused.body.status,'reused');
  assert.equal(reused.body.id,first.body.id);
  const rows=await request(archiveUrl);
  assert.equal(rows.status,200,JSON.stringify(rows));
  assert.equal(rows.body.length,1);
  assert.equal(rows.body[0].snapshot_hash,verifiedHash);
  assert.deepEqual(rows.body[0].snapshot_data,snapshot);
});
test('M-086 legacy M-058 remains direct-call bypass: identical snapshot can have forged hash',async()=>{
  assert.ok(snapshot&&verifiedHash,'M086 positive test must first succeed');
  const forged='f'.repeat(64);
  assert.notEqual(verifiedHash,forged);
  const unsafe=await rpc('m058_multisource_archive_candidate',{
    p_student_id:student,p_month:period,p_hash:forged,p_snapshot:snapshot,
  });
  assert.equal(unsafe.status,200,JSON.stringify(unsafe));
  assert.equal(unsafe.body.success,true,JSON.stringify(unsafe));
  assert.equal(unsafe.body.status,'created');
  assert.equal(unsafe.body.snapshotHash,forged);
  const rows=await request(archiveUrl);
  assert.equal(rows.status,200,JSON.stringify(rows));
  assert.equal(rows.body.length,2,'M086_LEGACY_BYPASS_DID_NOT_PERSIST');
  assert.deepEqual(new Set(rows.body.map(r=>r.snapshot_hash)),
    new Set([verifiedHash,forged]));
  assert.deepEqual(rows.body[0].snapshot_data,rows.body[1].snapshot_data);
});
test('M-086 caller cannot submit hash to wrapper; anon blocked; invalid snapshot rejected',async()=>{
  assert.ok(snapshot,'M086 positive test must first succeed');
  const unexpected=await rpc('m086_archive_with_db_digest',{
    p_student_id:student,p_month:period,p_snapshot:snapshot,
    p_hash:'f'.repeat(64),
  });
  assert.ok([400,404].includes(unexpected.status),
    'M086_WRAPPER_ACCEPTED_CALLER_HASH: '+JSON.stringify(unexpected));
  const invalid=await rpc('m086_archive_with_db_digest',{
    p_student_id:student,p_month:period,p_snapshot:[],
  });
  assert.equal(invalid.status,200,JSON.stringify(invalid));
  assert.deepEqual(invalid.body,{success:false,code:'INVALID_SNAPSHOT'});
  const denied=await request('rpc/m086_archive_with_db_digest',{
    method:'POST',anonymous:true,
    body:{p_student_id:student,p_month:period,p_snapshot:snapshot},
  });
  assert.ok([401,403,404].includes(denied.status),
    'M086_ANON_ARCHIVE_WRAPPER_ALLOWED: '+denied.status);
});
