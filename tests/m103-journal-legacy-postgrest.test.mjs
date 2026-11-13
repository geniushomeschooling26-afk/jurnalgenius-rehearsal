// M-103: Docker-only HTTP baseline for existing journal CREATE/REPLACE RPCs.
// This suite deliberately CONFIRMS legacy service_role bypasses; it is not a cutover.
// Only synthetic PostgREST on an internal disposable Docker network is allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD) {
  throw Error('M103_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:now,exp:now+1800});
const jwt=unsigned+'.'+crypto.createHmac('sha256',secret)
  .update(unsigned).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const TEACHER='10000000-0000-4000-8000-000000000071';
const SUBJECT='11000000-0000-4000-8000-000000000071';
const OLD='M103-NOV-2027';
const NEW='M103-DEC-2027';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pupil=(code,name)=>({
  id:code,kategori:'SD',nama:name,status:'Hadir',
  catatanAkademis:'Latihan M103',catatanSikap:'Aktif M103',nilai:'91',
});
const aPupil=pupil('M010-S1','Siswa M010 A');
const bPupil=pupil('M010-S2','Siswa M010 B');
const createPayload={
  sessionKey:OLD,kakakPengajar:'Pengajar M010',
  mataPelajaran:'Matematika M010',tanggal:'2027-11-15',
  materiPelajaran:'M103 materi November',
  siswa:[aPupil,bPupil],
};
const replacement={
  ...createPayload,originalSessionKey:OLD,sessionKey:NEW,
  tanggal:'2027-12-01',materiPelajaran:'M103 materi Desember',
  siswa:[aPupil],
};
async function api(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(20000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data!==undefined?{'Content-Type':'application/json'}:{}),
      Prefer:'return=representation',
    },
    ...(data!==undefined?{body:JSON.stringify(data)}:{}),
  });
  const raw=await response.text();
  let body=null;try{body=raw?JSON.parse(raw):null;}catch{body=raw;}
  return {status:response.status,body};
}
const rpc=(name,payload,opts)=>api('rpc/'+name,{method:'POST',data:{payload},...opts});
async function rows(table,filter,select){
  const response=await api(table+'?'+filter+'&select='+select);
  assert.equal(response.status,200,JSON.stringify(response));
  assert.ok(Array.isArray(response.body),JSON.stringify(response));
  return response.body;
}
const journal=async id=>rows('journals','id=eq.'+id,
  'id,session_key,journal_date,material,sheet_sync_revision');
const members=async id=>rows('journal_students','journal_id=eq.'+id,
  'id,student_id,attendance,academic_note,attendance_note');
async function gates(){
  const out=[];
  for(const id of [A,B]){
    out.push({id,rows:await rows('m059_student_write_gates',
      'student_id=eq.'+id,'revision')});
  }
  return out;
}
let journalId=null;
let gatesBefore=null;
let epochBefore=null;
// Wait until both NEWLY INSTALLED functions are visible in PostgREST schema cache.
for(const name of ['create_journal_from_payload','update_journal_from_payload']){
  for(let i=0;i<65;i++){
    const probe=await rpc(name,null);
    if(probe.status===200&&probe.body?.success===false&&
      probe.body?.error?.code==='INVALID_PAYLOAD')break;
    if(i===64)throw Error('M103_RPC_SCHEMA_NOT_READY '+name+' '+JSON.stringify(probe));
    await sleep(100);
  }
}

test('M-103 legacy create/update RPCs are anonymous-denied, but callable by service_role',async()=>{
  for(const name of ['create_journal_from_payload','update_journal_from_payload']){
    const denied=await rpc(name,createPayload,{anonymous:true});
    assert.ok([401,403,404].includes(denied.status),
      'M103_ANON_LEGACY_RPC_ALLOWED '+name+' '+JSON.stringify(denied));
  }
  const before=await rows('journals','session_key=eq.'+OLD,'id');
  assert.equal(before.length,0,'M103_EXPECTS_UNIQUE_SYNTHETIC_SESSION');

  // Prior suites mutate these synthetic masters: M-082 renames the teacher
  // while M-096 renames student A. Do NOT assume original fixture labels.
  const teacher=await rows('teachers','id=eq.'+TEACHER,'id,name,is_active');
  const subject=await rows('subjects','id=eq.'+SUBJECT,'id,name,is_active');
  const studentsA=await rows('students','id=eq.'+A,'id,code,name,category,is_active');
  const studentsB=await rows('students','id=eq.'+B,'id,code,name,category,is_active');
  for(const [key,records] of [
    ['teacher',teacher],['subject',subject],
    ['student A',studentsA],['student B',studentsB],
  ]){
    assert.equal(records.length,1,'M103_SYNTHETIC_MASTER_MISSING: '+key);
    assert.equal(records[0].is_active,true,
      'M103_SYNTHETIC_MASTER_INACTIVE: '+key);
  }
  createPayload.kakakPengajar=teacher[0].name;
  replacement.kakakPengajar=teacher[0].name;
  createPayload.mataPelajaran=subject[0].name;
  replacement.mataPelajaran=subject[0].name;
  for(const [pupil,record] of [[aPupil,studentsA[0]],[bPupil,studentsB[0]]]){
    pupil.id=record.code;
    pupil.kategori=record.category;
    pupil.nama=record.name;
  }
  gatesBefore=await gates();
  const epoch=await rows('m082_master_epoch','id=eq.1','revision');
  assert.equal(epoch.length,1);epochBefore=epoch[0].revision;
  const created=await rpc('create_journal_from_payload',createPayload);
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body?.success,true,JSON.stringify(created));
  journalId=created.body?.data?.journalId;
  assert.match(String(journalId),/^[0-9a-f-]{36}$/i);
  assert.equal(created.body.data.studentCount,2);
  assert.equal((await members(journalId)).length,2);
  const duplicate=await rpc('create_journal_from_payload',createPayload);
  assert.equal(duplicate.status,200,JSON.stringify(duplicate));
  assert.equal(duplicate.body?.success,false,JSON.stringify(duplicate));
  assert.equal(duplicate.body?.error?.code,'DUPLICATE_SESSION');
  assert.equal((await rows('journals','session_key=eq.'+OLD,'id')).length,1);
});

test('M-103 direct REST PATCH and membership DELETE/POST/PATCH are legacy bypasses',async()=>{
  assert.ok(journalId,'M103_REQUIRES_CREATED_JOURNAL');
  const changed=await api('journals?id=eq.'+journalId,{
    method:'PATCH',data:{material:'M103 DIRECT SERVICE PATCH'},
  });
  assert.equal(changed.status,200,
    'M103_DIRECT_JOURNAL_PATCH_SHOULD_BE_ALLOWED_IN_LEGACY '+JSON.stringify(changed));
  assert.equal((await journal(journalId))[0].material,'M103 DIRECT SERVICE PATCH');
  const initial=await members(journalId);
  const a=initial.find(x=>x.student_id===A),b=initial.find(x=>x.student_id===B);
  assert.ok(a&&b);
  const childChanged=await api('journal_students?id=eq.'+a.id,{
    method:'PATCH',data:{academic_note:'M103 DIRECT CHILD PATCH'},
  });
  assert.equal(childChanged.status,200,
    'M103_DIRECT_CHILD_PATCH_SHOULD_BE_ALLOWED '+JSON.stringify(childChanged));
  const deleted=await api('journal_students?id=eq.'+b.id,{method:'DELETE'});
  assert.equal(deleted.status,200,
    'M103_DIRECT_CHILD_DELETE_SHOULD_BE_ALLOWED '+JSON.stringify(deleted));
  assert.equal((await members(journalId)).length,1);
  const inserted=await api('journal_students',{
    method:'POST',data:{journal_id:journalId,student_id:B,
      attendance:'Izin',attendance_note:'M103 DIRECT CHILD POST'},
  });
  assert.equal(inserted.status,201,
    'M103_DIRECT_CHILD_POST_SHOULD_BE_ALLOWED '+JSON.stringify(inserted));
  const after=await members(journalId);
  assert.equal(after.length,2);
  assert.equal(after.find(x=>x.student_id===A).academic_note,'M103 DIRECT CHILD PATCH');
  assert.equal(after.find(x=>x.student_id===B).attendance,'Izin');
  assert.deepEqual(await gates(),gatesBefore,
    'M103_DIRECT_REST_DID_NOT_USE_STUDENT_GATES');
});

test('M-103 legacy replace moves date and removes a student without gated coordination',async()=>{
  assert.ok(journalId);
  const result=await rpc('update_journal_from_payload',replacement);
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body?.success,true,JSON.stringify(result));
  assert.equal(result.body?.data?.journalId,journalId);
  assert.equal(result.body?.data?.studentCount,1);
  const after=await journal(journalId);
  assert.equal(after.length,1);
  assert.equal(after[0].session_key,NEW);
  assert.equal(after[0].journal_date,'2027-12-01');
  assert.equal(after[0].sheet_sync_revision,1);
  assert.equal(after[0].material,'M103 materi Desember');
  const finalMembers=await members(journalId);
  assert.equal(finalMembers.length,1);
  assert.equal(finalMembers[0].student_id,A);
  assert.deepEqual(await gates(),gatesBefore,
    'M103_REPLACE_UNEXPECTEDLY_COORDINATED_OLD_NEW_MEMBERS');
  const epoch=await rows('m082_master_epoch','id=eq.1','revision');
  assert.equal(epoch[0].revision,epochBefore);
  const audit=await rows('journal_audit_logs','journal_id=eq.'+journalId,
    'action,revision,session_key');
  assert.ok(audit.some(x=>x.action==='create'&&x.revision===0));
  assert.ok(audit.some(x=>x.action==='update'&&x.revision===1));
  // This legacy trigger audit lacks verified per-student staff actor authorization.
});

test('M-103 malformed legacy replace and nonexistent session are rejected without mutation',async()=>{
  assert.ok(journalId);
  const missing=await rpc('update_journal_from_payload',{
    ...replacement,originalSessionKey:'M103-NOT-FOUND',
    sessionKey:'M103-NOOP',
  });
  assert.equal(missing.status,200,JSON.stringify(missing));
  assert.equal(missing.body?.success,false);
  assert.equal(missing.body?.error?.code,'JOURNAL_NOT_FOUND');
  const invalid=await rpc('update_journal_from_payload',{
    ...replacement,originalSessionKey:NEW,
    sessionKey:'M103-SHOULD-NOT-APPEAR',
    siswa:[{...aPupil,status:'Unknown'}],
  });
  assert.equal(invalid.status,200,JSON.stringify(invalid));
  assert.equal(invalid.body?.success,false);
  assert.equal(invalid.body?.error?.code,'INVALID_ATTENDANCE');
  assert.equal((await journal(journalId))[0].session_key,NEW);
  assert.deepEqual(await gates(),gatesBefore);
  assert.equal((await rows('journals','session_key=eq.M103-SHOULD-NOT-APPEAR','id')).length,0);
});

test('M-103 adds no public archives and does not imply scoped journal writer approval',async()=>{
  const archives=await rows('student_report_draft_archives','limit=1','id');
  assert.ok(Array.isArray(archives));
  assert.equal((await rows('journals','session_key=eq.'+NEW,'id')).length,1);
  assert.deepEqual(await gates(),gatesBefore);
});
