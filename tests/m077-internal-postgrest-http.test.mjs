// M-077 isolated Docker-only PostgREST smoke. Never target school data.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M077_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function jwt(role,key=secret){
  const t=Math.floor(Date.now()/1000);
  const data=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iat:t,exp:t+1800});
  return data+'.'+crypto.createHmac('sha256',key).update(data).digest('base64url');
}
const tokens={
 service:jwt('service_role'),
 authenticated:jwt('authenticated'),
 invalid:jwt('service_role','m077-intentionally-incorrect-signing-key'),
};
const student='20000000-0000-4000-8000-000000000072';
const counselor='10000000-0000-4000-8000-000000000072';
async function request(path,{role='service',method='GET',body}={}){
  const token=tokens[role];
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{
      ...(token?{Authorization:'Bearer '+token}:{}),
      ...(body?{'Content-Type':'application/json'}:{}),
    },
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
for(let i=0;i<90;i++){
  let ok=false;
  try{
    const r=await request('students?select=id&limit=1');
    ok=r.status===200&&Array.isArray(r.body);
  }catch{}
  if(ok)break;
  if(i===89)throw Error('M077_POSTGREST_NOT_READY');
  await new Promise(resolve=>setTimeout(resolve,300));
}

test('M-077 service JWT reads synthetic students and archive is empty',async()=>{
  const r=await request('students?select=id,code&order=code.asc');
  assert.equal(r.status,200,JSON.stringify(r));
  assert.deepEqual(r.body.map(x=>x.code),['M010-S1','M010-S2']);
  const archives=await request('student_report_draft_archives?select=id');
  assert.equal(archives.status,200,JSON.stringify(archives));
  assert.deepEqual(archives.body,[]);
});
test('M-077 anonymous, authenticated, invalid JWT cannot read private records',async()=>{
  for(const role of ['anonymous','authenticated','invalid']){
    for(const path of ['counselor_reports?select=id,status',
      'student_report_draft_archives?select=id']){
      const r=await request(path,{role});
      assert.ok([401,403].includes(r.status),
        'Private data exposure: '+role+' '+path+' HTTP '+r.status);
    }
  }
});
test('M-077 only service role executes archive RPC and malformed data is rejected',async()=>{
  const payload={p_student_id:student,p_month:'2026-02-01',
    p_hash:'bad-hash',p_snapshot:{reportType:'internal_preview'}};
  for(const role of ['anonymous','authenticated']){
    const r=await request('rpc/m058_multisource_archive_candidate',
      {role,method:'POST',body:payload});
    assert.ok([401,403,404].includes(r.status),'RPC permission: '+role+' '+r.status);
  }
  const goodRole=await request('rpc/m058_multisource_archive_candidate',
    {method:'POST',body:payload});
  assert.equal(goodRole.status,200,JSON.stringify(goodRole));
  assert.deepEqual(goodRole.body,{success:false,code:'INVALID_SNAPSHOT'});
});
test('M-077 counselor submitted via RPC without academic admin verification',async()=>{
  const created=await request('rpc/counselor_write_report',{
    method:'POST',body:{
      p_actor_teacher_id:counselor,p_action:'create',
      p_payload:{studentId:student,month:'2026-02-01',
        behaviorDescription:'M077 observasi siswa fiktif',
        followUpPlan:'M077 tindak lanjut fiktif'},
    },
  });
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body.success,true,JSON.stringify(created));
  assert.equal(created.body.data.status,'draft');
  assert.equal(created.body.data.version,1);
  const submitted=await request('rpc/counselor_write_report',{
    method:'POST',body:{p_actor_teacher_id:counselor,p_action:'submit',
      p_payload:{reportId:created.body.data.id,expectedVersion:1}},
  });
  assert.equal(submitted.status,200,JSON.stringify(submitted));
  assert.equal(submitted.body.success,true,JSON.stringify(submitted));
  assert.equal(submitted.body.data.status,'submitted');
  assert.equal(submitted.body.data.version,2);
  const rows=await request('counselor_reports?student_id=eq.'+student
    +'&report_month=eq.2026-02-01'
    +'&select=id,status,version,verified_at,behavior_description');
  assert.equal(rows.status,200,JSON.stringify(rows));
  assert.equal(rows.body.length,1);
  assert.equal(rows.body[0].id,created.body.data.id);
  assert.equal(rows.body[0].status,'submitted');
  assert.equal(rows.body[0].verified_at,null);
  assert.equal(rows.body[0].behavior_description,'M077 observasi siswa fiktif');
  const events=await request('counselor_report_events?report_id=eq.'
    +created.body.data.id+'&select=action,report_version&order=report_version.asc');
  assert.equal(events.status,200,JSON.stringify(events));
  assert.deepEqual(events.body.map(x=>x.action),['created','submitted']);
  const hidden=await request('counselor_reports?student_id=eq.'+student
    +'&select=id',{role:'anonymous'});
  assert.ok([401,403].includes(hidden.status),'anonymous leak HTTP '+hidden.status);
});
