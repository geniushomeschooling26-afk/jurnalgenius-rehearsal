// M-104 Docker-only scoped journal writer integration test.
// Never connect to school Supabase or active APIs: test postgres definer only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
   process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
   process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M104_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const C='20000000-0000-4000-8000-000000000073';
const D='20000000-0000-4000-8000-000000000074';
const TEACHER='10000000-0000-4000-8000-000000000071';
const SUBJECT='11000000-0000-4000-8000-000000000071';
const ADMIN='47000000-0000-4000-8000-000000000001';
const SESSION='9'.repeat(64);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function api(path,{method='GET',data,anonymous=false}={}){
  const r=await fetch(base+'/'+path,{method,redirect:'manual',
    signal:AbortSignal.timeout(20000),headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation'
    },...(data!==undefined?{body:JSON.stringify(data)}:{})});
  const text=await r.text();let body=null;
  try{body=text?JSON.parse(text):null;}catch{body=text;}
  return {status:r.status,body};
}
const rpc=(name,data,opts)=>api('rpc/'+name,{method:'POST',data,...opts});
async function rows(table,filter,select){
  const r=await api(table+'?'+filter+'&select='+select);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body),JSON.stringify(r));
  return r.body;
}
const one=async(table,id,select)=>{
  const result=await rows(table,'id=eq.'+id,select);
  assert.equal(result.length,1,JSON.stringify({table,id,result}));
  return result[0];
};
async function gate(id){
  const r=await rows('m059_student_write_gates',
    'student_id=eq.'+id,'revision');
  return r.length?r[0].revision:0;
}
const journal=async(id)=>one('journals',id,'id,session_key,journal_date,sheet_sync_revision');
const members=async(id)=>rows('journal_students','journal_id=eq.'+id,
  'student_id,attendance,academic_note');
const audits=async(id)=>rows('m104_journal_write_audits',
  'request_id=eq.'+id,
  'request_id,actor_id,journal_id,operation,old_month,new_month,affected_students,revision_after');
const write=(operation,payload,revision,request,session=SESSION)=>
  rpc('m104_guarded_journal_write',{
    p_session_digest:session,p_operation:operation,p_payload:payload,
    p_expected_revision:revision,p_request_id:request,
  });
const pupil=row=>({
  id:row.code,kategori:row.category,nama:row.name,
  status:'Hadir',nilai:'88',
  catatanAkademis:'M104 synthetic activity',
  catatanSikap:'M104 synthetic attitude'
});

for(let i=0;i<65;i++){
  const res=await write('create',{},0,'m104-schema-probe','x');
  if(res.status===200&&res.body?.code==='INVALID_INPUT')break;
  if(i===64)throw Error('M104_SCHEMA_CACHE_NOT_READY '+JSON.stringify(res));
  await sleep(100);
}
const t=await one('teachers',TEACHER,'id,name,is_active');
const sub=await one('subjects',SUBJECT,'id,name,is_active');
const students=new Map();
for(const id of [A,B,C,D]){
  const st=await one('students',id,'id,code,category,name,is_active');
  assert.equal(st.is_active,true,'M104_SYNTHETIC_STUDENT_INACTIVE '+id);
  students.set(id,st);
}
assert.equal(t.is_active,true);
assert.equal(sub.is_active,true);
const payload=(key,date,ids,oldKey=null)=>({
  sessionKey:key,
  ...(oldKey!==null?{originalSessionKey:oldKey}:{}),
  kakakPengajar:t.name,mataPelajaran:sub.name,
  tanggal:date,materiPelajaran:'M104 test journal '+key,
  siswa:ids.map(id=>pupil(students.get(id)))
});
let createdId=null,createdRevision=null;

test('M-104 service_role direct DML and original SECURITY DEFINER RPCs are denied',async()=>{
  const rest=[
    ['POST','journals',{session_key:'M104-ILLEGAL',teacher_id:TEACHER,
      subject_id:SUBJECT,journal_date:'2027-11-11',material:'ILLEGAL'}],
    ['PATCH','journals?id=eq.30000000-0000-4000-8000-000000000072',{material:'M104 ILLEGAL'}],
    ['DELETE','journals?id=eq.30000000-0000-4000-8000-000000000072'],
    ['POST','journal_students',{journal_id:'30000000-0000-4000-8000-000000000072',student_id:C,attendance:'Izin'}],
    ['PATCH','journal_students?journal_id=eq.30000000-0000-4000-8000-000000000072',{attendance:'Izin'}],
    ['DELETE','journal_students?journal_id=eq.30000000-0000-4000-8000-000000000072'],
  ];
  for(const [method,path,data] of rest){
    const d=await api(path,{method,data});
    assert.ok([401,403].includes(d.status),
      'M104_DIRECT_JOURNAL_DML_BYPASS '+JSON.stringify({method,path,d}));
    assert.equal(d.body?.code,'42501',JSON.stringify(d));
  }
  for(const name of ['create_journal_from_payload','update_journal_from_payload']){
    const denied=await rpc(name,{payload:payload('M104-ILLEGAL-RPC','2027-11-12',[A])});
    assert.ok([401,403,404].includes(denied.status),
      'M104_LEGACY_JOURNAL_RPC_BYPASS '+JSON.stringify(denied));
  }
  const anon=await rpc('m104_guarded_journal_write',{
    p_session_digest:SESSION,p_operation:'create',
    p_payload:payload('M104-ANON-REJECT','2027-11-11',[A]),
    p_expected_revision:0,p_request_id:'m104-anon-reject',
  },{anonymous:true});
  assert.ok([401,403,404].includes(anon.status),
    'M104_ANON_WRITER_BYPASS '+JSON.stringify(anon));
  assert.equal((await rows('journals','session_key=eq.M104-ILLEGAL','id')).length,0);
});

test('M-104 guarded create requires exact staff scope and audits all new students',async()=>{
  const beforeA=await gate(A),beforeB=await gate(B);
  const denied=await write('create',payload('M104-UNSCOPED','2027-11-15',[A,D]),
    0,'m104-unscoped-d');
  assert.equal(denied.status,200,JSON.stringify(denied));
  assert.deepEqual(denied.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal((await rows('journals','session_key=eq.M104-UNSCOPED','id')).length,0);
  assert.equal(await gate(A),beforeA);
  assert.equal(await gate(D),0);
  const revoked=await write('create',
    payload('M104-REVOKED','2027-11-15',[A]),0,
    'm104-revoked-session','a'.repeat(64));
  assert.deepEqual(revoked.body,{success:false,code:'STAFF_SCOPE_DENIED'});
  assert.equal((await rows('journals','session_key=eq.M104-REVOKED','id')).length,0);
  const created=await write('create',payload('M104-AB-NOV','2027-11-15',[A,B]),
    0,'m104-create-ab');
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body?.success,true,JSON.stringify(created));
  assert.equal(created.body.actorId,ADMIN);
  assert.deepEqual(created.body.affectedStudents,[A,B]);
  createdId=created.body.journalId;
  createdRevision=created.body.revision;
  assert.equal(createdRevision,0);
  assert.equal((await members(createdId)).length,2);
  assert.equal(await gate(A),beforeA+1);
  assert.equal(await gate(B),beforeB+1);
  const duplicate=await write('create',
    payload('M104-AB-NOV','2027-11-15',[A,B]),0,'m104-dup-key');
  assert.equal(duplicate.status,200,JSON.stringify(duplicate));
  assert.equal(duplicate.body?.success,false);
  assert.equal(duplicate.body?.error?.code,'DUPLICATE_SESSION');
  assert.equal(await gate(A),beforeA+1);
  assert.equal(await gate(B),beforeB+1);
  const event=await audits('m104-create-ab');
  assert.equal(event.length,1);
  assert.equal(event[0].actor_id,ADMIN);
  assert.equal(event[0].new_month,'2027-11-01');
  assert.equal(event[0].old_month,null);
  assert.deepEqual(event[0].affected_students,[A,B]);
});

test('M-104 replace includes removed B, both months and stale revision CAS',async()=>{
  assert.ok(createdId);
  const beforeA=await gate(A),beforeB=await gate(B);
  const replaced=await write('replace',
    payload('M104-AB-DEC','2027-12-01',[A],'M104-AB-NOV'),
    createdRevision,'m104-replace-remove-b');
  assert.equal(replaced.status,200,JSON.stringify(replaced));
  assert.equal(replaced.body?.success,true,JSON.stringify(replaced));
  assert.equal(replaced.body.revision,1);
  assert.deepEqual(replaced.body.affectedStudents,[A,B]);
  assert.equal((await journal(createdId)).journal_date,'2027-12-01');
  assert.deepEqual((await members(createdId)).map(x=>x.student_id),[A]);
  assert.equal(await gate(A),beforeA+1);
  assert.equal(await gate(B),beforeB+1);
  const audit=await audits('m104-replace-remove-b');
  assert.equal(audit.length,1);
  assert.equal(audit[0].old_month,'2027-11-01');
  assert.equal(audit[0].new_month,'2027-12-01');
  assert.deepEqual(audit[0].affected_students,[A,B]);
  const stale=await write('replace',
    payload('M104-AB-STALE','2027-12-02',[A],'M104-AB-DEC'),
    0,'m104-stale-replace');
  assert.deepEqual(stale.body,{success:false,code:'VERSION_CONFLICT'});
  assert.equal((await journal(createdId)).session_key,'M104-AB-DEC');
  assert.equal(await gate(A),beforeA+1);
  assert.equal(await gate(B),beforeB+1);
  assert.equal((await audits('m104-stale-replace')).length,0);
});

test('M-104 audit collision rolls back journal, membership and every gate',async()=>{
  const beforeA=await gate(A);
  const denied=await write('create',
    payload('M104-COLLISION','2027-12-03',[A]),
    0,'m104-create-ab');
  assert.ok([400,409].includes(denied.status),
    'M104_AUDIT_COLLISION_NOT_REJECTED '+JSON.stringify(denied));
  assert.equal(denied.body?.code,'23505',
    'M104_EXPECTED_23505 '+JSON.stringify(denied));
  assert.equal((await rows('journals','session_key=eq.M104-COLLISION','id')).length,0);
  assert.equal((await rows('journal_audit_logs','session_key=eq.M104-COLLISION','id')).length,0,
    'M104_FAILED_AUDIT_LEFT_LEGACY_TRIGGER_LOG');
  assert.equal(await gate(A),beforeA,
    'M104_FAILED_AUDIT_LEFT_GATE_REVISION');
  assert.equal((await audits('m104-create-ab')).length,1);
});

test('M-104 removed-student gate blocks replace, unrelated C proceeds',async()=>{
  const start=await write('create',
    payload('M104-RACE-AB','2027-11-27',[A,B]),0,'m104-race-seed');
  assert.equal(start.status,200,JSON.stringify(start));
  assert.equal(start.body?.success,true,JSON.stringify(start));
  const hold=rpc('m080_hold_student_gate',{p_student_id:B});
  let active=false;
  for(let i=0;i<65;i++){
    const probe=await rpc('m080_gate_holder_active',{});
    assert.equal(probe.status,200,JSON.stringify(probe));
    if(probe.body===true){active=true;break;}
    await sleep(50);
  }
  assert.ok(active,'M104_STUDENT_B_HOLDER_NOT_ACTIVE');
  const oldB=await gate(B);
  let finished=false;
  const update=write('replace',
    payload('M104-RACE-DEC','2027-12-03',[A],'M104-RACE-AB'),
    0,'m104-race-replace').then(x=>{finished=true;return x;});
  await sleep(250);
  assert.equal(finished,false,'M104_REPLACE_BYPASSED_REMOVED_STUDENT_GATE');
  const independent=await write('create',
    payload('M104-C-DEC','2027-12-05',[C]),0,'m104-independent-c');
  assert.equal(independent.status,200,JSON.stringify(independent));
  assert.equal(independent.body?.success,true,JSON.stringify(independent));
  assert.equal(finished,false,'M104_UNRELATED_C_BLOCKED_BY_B_GATE');
  const released=await hold;
  assert.equal(released.status,200,JSON.stringify(released));
  const changed=await update;
  assert.equal(changed.status,200,JSON.stringify(changed));
  assert.equal(changed.body?.success,true,JSON.stringify(changed));
  assert.deepEqual(changed.body.affectedStudents,[A,B]);
  assert.equal(await gate(B),oldB+1);
  assert.deepEqual((await members(start.body.journalId)).map(x=>x.student_id),[A]);
  const journalAudit=await audits('m104-race-replace');
  assert.equal(journalAudit.length,1);
  assert.deepEqual(journalAudit[0].affected_students,[A,B]);
});
