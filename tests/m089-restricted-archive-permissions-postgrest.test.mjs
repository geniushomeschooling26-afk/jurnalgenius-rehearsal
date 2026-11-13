// M-089: disposable least-exposed archive route, NOT a production design.
// Tests that a test-only definer boundary can remove direct HTTP bypasses.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M089_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const issued=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:issued,exp:issued+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const month='2026-06-01';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function request(path,{method='GET',body,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const rpc=(name,body,{anonymous=false}={})=>request('rpc/'+name,{
  method:'POST',body,anonymous,
});
const juneUrl='student_report_draft_archives?student_id=eq.'+
  student+'&report_month=eq.'+month+
  '&select=id,snapshot_hash,snapshot_data,status';
let valid=null;
let savedId=null;

async function juneRows(){
  const r=await request(juneUrl);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
}

// New RPC is created AFTER PostgREST starts; wait for its schema reload.
for(let i=0;i<65;i++){
  const probe=await rpc('m089_guarded_archive_boundary',{
    p_student_id:student,p_month:month,p_snapshot:[],
  });
  if(probe.status===200&&probe.body?.code==='INVALID_SNAPSHOT')break;
  if(i===64)throw Error('M089_POSTGREST_SCHEMA_RELOAD_NOT_READY: '+JSON.stringify(probe));
  await sleep(100);
}

test('M-089 raw M-058/M-086/M-088 RPCs reject service JWT after privilege revocation',async()=>{
  const may=await request('student_report_draft_archives?student_id=eq.'+
    student+'&report_month=eq.2026-05-01&select=snapshot_data');
  assert.equal(may.status,200,JSON.stringify(may));
  assert.equal(may.body.length,2);
  const canonical=may.body.find(row=>row.snapshot_data?.warnings?.length===4);
  assert.ok(canonical,'M089_REQUIRES_M088_GUARDED_MAY_ARCHIVE');
  valid=structuredClone(canonical.snapshot_data);
  valid.month='2026-06';
  valid.attitudes.month='2026-06';
  const attacks=[
    ['m058_multisource_archive_candidate',{
      p_student_id:student,p_month:month,p_hash:'f'.repeat(64),p_snapshot:valid,
    }],
    ['m086_archive_with_db_digest',{
      p_student_id:student,p_month:month,p_snapshot:valid,
    }],
    ['m088_archive_with_metadata_guard',{
      p_student_id:student,p_month:month,p_snapshot:valid,
    }],
  ];
  for(const [name,payload] of attacks){
    const denied=await rpc(name,payload);
    assert.ok([401,403,404].includes(denied.status),
      'M089_RAW_RPC_STILL_CALLABLE '+name+' '+JSON.stringify(denied));
  }
  assert.equal((await juneRows()).length,0);
});

test('M-089 direct service_role table INSERT is denied while SELECT remains readable',async()=>{
  assert.ok(valid,'prior M-089 test must run');
  const digest=await rpc('m084_postgres_snapshot_digest',{
    p_snapshot:valid,p_claimed_hash:null,
  });
  assert.equal(digest.status,200,JSON.stringify(digest));
  assert.equal(digest.body.success,true);
  const direct=await request('student_report_draft_archives',{
    method:'POST',body:{
      student_id:student,report_month:month,
      snapshot_hash:digest.body.hash,snapshot_data:valid,status:'draft',
    },
  });
  assert.ok([401,403].includes(direct.status),
    'M089_DIRECT_ARCHIVE_TABLE_INSERT_ALLOWED '+JSON.stringify(direct));
  assert.equal((await juneRows()).length,0);
});

test('M-089 restricted boundary creates/reuses only source-consistent June draft',async()=>{
  assert.ok(valid,'prior M-089 test must run');
  const payload={p_student_id:student,p_month:month,p_snapshot:valid};
  const first=await rpc('m089_guarded_archive_boundary',payload);
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(first.body.success,true,JSON.stringify(first));
  assert.equal(first.body.status,'created');
  assert.match(first.body.snapshotHash,/^[a-f0-9]{64}$/);
  savedId=first.body.id;
  const again=await rpc('m089_guarded_archive_boundary',payload);
  assert.equal(again.status,200,JSON.stringify(again));
  assert.equal(again.body.status,'reused');
  assert.equal(again.body.id,savedId);
  const saved=await juneRows();
  assert.equal(saved.length,1);
  assert.equal(saved[0].id,savedId);
  assert.equal(saved[0].snapshot_hash,first.body.snapshotHash);
  assert.deepEqual(saved[0].snapshot_data,valid);
  const forged=structuredClone(valid);
  forged.warnings.push('M089 forged note');
  const blocked=await rpc('m089_guarded_archive_boundary',{
    p_student_id:student,p_month:month,p_snapshot:forged,
  });
  assert.equal(blocked.status,200,JSON.stringify(blocked));
  assert.deepEqual(blocked.body,{success:false,code:'METADATA_MISMATCH'});
  assert.equal((await juneRows()).length,1);
});

test('M-089 anonymous cannot call privileged archive boundary',async()=>{
  assert.ok(valid);
  const denied=await rpc('m089_guarded_archive_boundary',{
    p_student_id:student,p_month:month,p_snapshot:valid,
  },{anonymous:true});
  assert.ok([401,403,404].includes(denied.status),
    'M089_ANON_GUARDED_ARCHIVE_ALLOWED '+JSON.stringify(denied));
  assert.equal((await juneRows()).length,1);
});
