// M-101: disposable Docker only; profile/attitude direct DML cutover.
// Not connected to active school routes or real staff credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M101_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw)
  .digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const actor='47000000-0000-4000-8000-000000000001';
const admin='9'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile={
  nis:'M101-001',className:'VII-TEST',birthPlace:'Bandung',
  birthDate:'2012-01-15',program:'Homeschooling',
  guardianName:'Orang Tua Sintetis',guardianPhone:'0800000000',
  guardianAddress:'Alamat Fiktif',registeredOn:'2026-01-01',
};
const grades={
  kerajinan:'A',kesopanan:'B',kedisiplinan:'C',
  tanggungJawab:'A',toleransi:'B',komunikasi:'A',
};
async function api(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{
    method,signal:AbortSignal.timeout(20000),redirect:'manual',
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{}),
    },
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const rpc=(name,data={},opts)=>api('rpc/'+name,{method:'POST',data,...opts});
const write=(kind,version,payload,id,student=A,month=null,session=admin)=>
  rpc('m101_guarded_academic_write',{
    p_session_digest:session,p_student_id:student,
    p_kind:kind,p_month:month,p_expected_version:version,
    p_payload:payload,p_request_id:id,
  });
async function rows(table,filter,select){
  const r=await api(table+'?'+filter+'&select='+select);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
}
async function gate(){
  const a=await rows('m059_student_write_gates',
    'student_id=eq.'+A,'revision');
  assert.equal(a.length,1);
  return a[0].revision;
}
const audits=async()=>rows('m101_academic_write_audits',
  'order=created_at.asc','request_id,actor_id,kind,student_id,version_after');
let profileVersion=null,attitudeVersion=null,gateAfter=null;
for(let i=0;i<65;i++){
  const r=await api('m101_academic_write_audits?select=request_id&limit=1');
  if(r.status===200&&Array.isArray(r.body))break;
  if(i===64)throw Error('M101_SCHEMA_CACHE_NOT_READY '+JSON.stringify(r));
  await sleep(100);
}

test('M-101 direct profile/attitude REST POST/PATCH and old invoker RPCs are denied',async()=>{
  const beforeA=await rows('student_academic_profiles',
    'student_id=eq.'+A,'student_id,version');
  const beforeB=await rows('student_monthly_attitudes',
    'student_id=eq.'+B+'&report_month=eq.2027-11-01','student_id,version');
  assert.equal(beforeA.length,0,'M101_PROFILE_TEST_REQUIRES_MISSING_ROW');
  assert.equal(beforeB.length,0);
  const direct=[
    ['POST','student_academic_profiles',{student_id:A,nis:'FORGED'}],
    ['PATCH','student_academic_profiles?student_id=eq.'+A,{nis:'FORGED'}],
    ['POST','student_monthly_attitudes',{
      student_id:A,report_month:'2027-11-01',kerajinan:'D',
    }],
    ['PATCH','student_monthly_attitudes?student_id=eq.'+A,
      {kerajinan:'D'}],
  ];
  for(const [method,path,data] of direct){
    const d=await api(path,{method,data});
    assert.ok([401,403].includes(d.status),
      'M101_DIRECT_SOURCE_DML_BYPASS '+JSON.stringify(d));
    assert.equal(d.body?.code,'42501',
      'M101_EXPECTED_PERMISSION_42501 '+JSON.stringify(d));
  }
  const oldProfile=await rpc('admin_save_student_academic_profile',{
    p_student_id:A,p_expected_version:0,p_data:profile,
  });
  const oldAttitudes=await rpc('admin_save_monthly_attitudes',{
    p_student_id:A,p_month:'2027-11-01',p_expected_version:0,
    p_grades:grades,
  });
  for(const result of [oldProfile,oldAttitudes]){
    assert.ok([401,403].includes(result.status),
      'M101_LEGACY_RPC_WRITER_BYPASS '+JSON.stringify(result));
    assert.equal(result.body?.code,'42501');
  }
  assert.equal((await rows('student_academic_profiles',
    'student_id=eq.'+A,'student_id')).length,0);
  assert.equal((await rows('student_monthly_attitudes',
    'student_id=eq.'+A+'&report_month=eq.2027-11-01','student_id')).length,0);
});

test('M-101 guarded profile create/update uses staff scope, CAS, gate and durable actor audit',async()=>{
  const before=await gate();
  const created=await write('profile',0,profile,'m101-profile-create');
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body.success,true,JSON.stringify(created));
  assert.equal(created.body.actorId,actor);
  assert.equal(created.body.version,1);
  assert.equal(created.body.gateRevision,before+1);
  const changed=await write('profile',1,{...profile,className:'VIII-TEST'},
    'm101-profile-update');
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body.success,true);
  assert.equal(changed.body.version,2);
  profileVersion=2;
  const stale=await write('profile',1,profile,'m101-profile-stale');
  assert.equal(stale.status,200,JSON.stringify(stale));
  assert.deepEqual(stale.body,{success:false,code:'VERSION_CONFLICT'});
  const wrong=await write('profile',0,profile,'m101-out-of-scope',
    B);
  assert.equal(wrong.status,200,JSON.stringify(wrong));
  assert.deepEqual(wrong.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const revoked=await write('profile',2,profile,'m101-old-session',
    A,null,'a'.repeat(64));
  assert.equal(revoked.status,200,JSON.stringify(revoked));
  assert.deepEqual(revoked.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  const rowsA=await rows('student_academic_profiles',
    'student_id=eq.'+A,'version,class_name');
  assert.equal(rowsA.length,1);
  assert.equal(rowsA[0].version,2);
  assert.equal(rowsA[0].class_name,'VIII-TEST');
  gateAfter=await gate();
  assert.equal(gateAfter,before+2);
  const events=await audits();
  assert.equal(events.length,2);
  assert.ok(events.every(e=>e.actor_id===actor&&e.student_id===A));
});

test('M-101 guarded monthly attitudes apply CAS and reject malformed month/grade',async()=>{
  assert.equal(await gate(),gateAfter);
  const created=await write('attitudes',0,grades,
    'm101-attitudes-create',A,'2027-11-01');
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body.success,true,JSON.stringify(created));
  assert.equal(created.body.version,1);
  const changed=await write('attitudes',1,{...grades,kerajinan:'B'},
    'm101-attitudes-update',A,'2027-11-01');
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body.success,true);
  assert.equal(changed.body.version,2);
  attitudeVersion=2;
  for(const [payload,month,expected] of [
    [{...grades,kerajinan:'Z'},'2027-11-01','INVALID_GRADE'],
    [grades,'2027-11-15','INVALID_INPUT'],
  ]){
    const denied=await write('attitudes',2,payload,
      'm101-invalid-'+expected,A,month);
    assert.equal(denied.status,200,JSON.stringify(denied));
    assert.deepEqual(denied.body,{success:false,code:expected});
  }
  const stale=await write('attitudes',1,grades,
    'm101-attitudes-stale',A,'2027-11-01');
  assert.equal(stale.status,200,JSON.stringify(stale));
  assert.deepEqual(stale.body,{success:false,code:'VERSION_CONFLICT'});
  const row=await rows('student_monthly_attitudes',
    'student_id=eq.'+A+'&report_month=eq.2027-11-01',
    'version,kerajinan');
  assert.equal(row.length,1);
  assert.equal(row[0].version,2);
  assert.equal(row[0].kerajinan,'B');
  assert.equal(await gate(),gateAfter+2);
  assert.equal((await audits()).length,4);
});

test('M-101 audit uniqueness conflict rolls back both source version and gate',async()=>{
  assert.equal(profileVersion,2);
  assert.equal(attitudeVersion,2);
  const before=await gate();
  const duplicate=await write('profile',2,{...profile,className:'IX-ROLLED'},
    'm101-profile-create');
  assert.ok([400,409].includes(duplicate.status),
    'M101_DUPLICATE_AUDIT_NOT_REJECTED '+JSON.stringify(duplicate));
  assert.equal(duplicate.body?.code,'23505',
    'M101_EXPECTED_AUDIT_UNIQUE_23505 '+JSON.stringify(duplicate));
  const row=await rows('student_academic_profiles',
    'student_id=eq.'+A,'version,class_name');
  assert.equal(row[0].version,2,
    'M101_AUDIT_FAILURE_LEFT_PROFILE_UPDATE');
  assert.equal(row[0].class_name,'VIII-TEST');
  assert.equal(await gate(),before,
    'M101_AUDIT_FAILURE_LEFT_GATE_REVISION');
  assert.equal((await audits()).length,4);
  const denied=await rpc('m101_guarded_academic_write',{
    p_session_digest:admin,p_student_id:A,p_kind:'profile',
    p_month:null,p_expected_version:2,p_payload:profile,
    p_request_id:'m101-anonymous-denied',
  },{anonymous:true});
  assert.ok([401,403,404].includes(denied.status),
    'M101_ANON_ACADEMIC_WRITER_ALLOWED '+JSON.stringify(denied));
});

test('M-101 authorized source writer is blocked by M-080 held student gate',async()=>{
  const initial=await gate();
  const holder=rpc('m080_hold_student_gate',{p_student_id:A});
  let active=false;
  for(let i=0;i<65;i++){
    const probe=await rpc('m080_gate_holder_active');
    assert.equal(probe.status,200,JSON.stringify(probe));
    if(probe.body===true){active=true;break;}
    await sleep(50);
  }
  assert.ok(active,'M101_GATE_HOLDER_NOT_ACTIVE');
  let done=false;
  const update=write('attitudes',2,{...grades,komunikasi:'B'},
    'm101-attitudes-after-hold',A,'2027-11-01')
    .then(result=>{done=true;return result;});
  await sleep(250);
  assert.equal(done,false,'M101_ACADEMIC_WRITER_BYPASSED_STUDENT_GATE');
  const held=await holder;
  assert.equal(held.status,200,JSON.stringify(held));
  const accepted=await update;
  assert.equal(accepted.status,200,JSON.stringify(accepted));
  assert.equal(accepted.body.success,true);
  assert.equal(accepted.body.version,3);
  assert.equal(await gate(),initial+1);
  assert.equal((await audits()).length,5);
});
