import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {getMonthlyStudentPreview} from '../server/api/_lib/studentMonthlyPreview.js';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';
import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';
import {extractPdfUnicodeText} from './pdf-text-extract.mjs';

// NEVER use school staging/production: runner-local ephemeral PostgREST only.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M058_DISPOSABLE_CI_DATABASE_REQUIRED');
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const clock=Math.floor(Date.now()/1000);
const input=encode({alg:'HS256',typ:'JWT'})+'.'
  +encode({role:'service_role',iat:clock,exp:clock+1800});
const jwt=input+'.'+crypto.createHmac('sha256',secret).update(input).digest('base64url');
const originalFetch=globalThis.fetch;
const oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL=base;
process.env.SUPABASE_SECRET_KEY=jwt;
globalThis.fetch=(input,options)=>{
  const url=new URL(input);
  if(url.origin===base&&url.pathname.startsWith('/rest/v1/'))
    url.pathname=url.pathname.slice('/rest/v1'.length);
  return originalFetch(url.toString(),options);
};
test.after(()=>{
  globalThis.fetch=originalFetch;
  if(oldUrl===undefined)delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL=oldUrl;
  if(oldKey===undefined)delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY=oldKey;
});
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-02';
const OWNER='10000000-0000-4000-8000-000000000072';
const J1='30000000-0000-4000-8000-000000000081';
const J2='30000000-0000-4000-8000-000000000082';
const JS1='40000000-0000-4000-8000-000000000081';
const JS2='40000000-0000-4000-8000-000000000082';
async function rest(path,{method='GET',data,prefer}={}){
  const res=await originalFetch(base+'/'+path,{
    method,redirect:'manual',
    headers:{Authorization:'Bearer '+jwt,
      ...(data?{'Content-Type':'application/json'}:{}),
      ...(prefer?{Prefer:prefer}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  const body=await res.json().catch(()=>null);
  return {ok:res.ok,status:res.status,body};
}
async function write(path,data,method='POST'){
  const r=await rest(path,{method,data});
  assert.ok(r.ok,JSON.stringify({path,status:r.status,body:r.body}));
  return r.body;
}
async function preview(){return getMonthlyStudentPreview(STUDENT,MONTH);}
async function archive(snapshot){
  const r=await rest('rpc/m058_multisource_archive_candidate',{
    method:'POST',data:{p_student_id:STUDENT,p_month:MONTH+'-01',
      p_hash:snapshotDigest(snapshot),p_snapshot:snapshot},
  });
  assert.equal(r.status,200,JSON.stringify(r));
  return r.body;
}
async function checkArchive(id,snapshot){
  const r=await rest('student_report_draft_archives?id=eq.'+id
    +'&select=id,status,snapshot_data,snapshot_hash');
  assert.equal(r.status,200);
  assert.equal(r.body.length,1);
  assert.equal(r.body[0].snapshot_hash,snapshotDigest(snapshot));
  assert.deepEqual(r.body[0].snapshot_data,snapshot);
  assert.equal(r.body[0].status,'draft');
}
test('M-058 single SQL transaction validates all school-shaped report sources and immutable archive',async()=>{
  await write('rpc/admin_save_monthly_attitudes',{
    p_student_id:STUDENT,p_month:MONTH+'-01',p_expected_version:0,
    p_grades:{kerajinan:'A',kesopanan:'B',kedisiplinan:'B',tanggungJawab:'A',
      toleransi:'A',komunikasi:'B'},
  });
  await write('journals',{id:J1,session_key:'M058-FEB-A',
    teacher_id:'10000000-0000-4000-8000-000000000071',
    subject_id:'11000000-0000-4000-8000-000000000071',
    journal_date:MONTH+'-08',material:'M058 MATERI LAMA'});
  await write('journals',{id:J2,session_key:'M058-FEB-B',
    teacher_id:'10000000-0000-4000-8000-000000000071',
    subject_id:'11000000-0000-4000-8000-000000000072',
    journal_date:MONTH+'-12',material:'M058 ILMU ALAM'});
  await write('journal_students',{id:JS1,journal_id:J1,student_id:STUDENT,
    attendance:'Hadir',academic_note:'M058 CATATAN LAMA',
    attitude_note:'Aktif',score:87});
  await write('journal_students',{id:JS2,journal_id:J2,student_id:STUDENT,
    attendance:'Izin'});
  const made=await write('rpc/counselor_write_report',{
    p_actor_teacher_id:OWNER,p_action:'create',
    p_payload:{studentId:STUDENT,month:MONTH+'-01',
      behaviorDescription:'M058 OBSERVASI AWAL',
      followUpPlan:'M058 SARAN AWAL'},
  });
  assert.equal(made.success,true);
  const submitted=await write('rpc/counselor_write_report',{
    p_actor_teacher_id:OWNER,p_action:'submit',
    p_payload:{reportId:made.data.id,expectedVersion:1},
  });
  assert.equal(submitted.success,true);
  const first=await preview();
  assert.equal(first.activities.length,2);
  assert.equal(first.counselor.status,'submitted');
  const requests=await Promise.all(Array.from({length:6},()=>archive(first)));
  assert.equal(requests.filter(x=>x.success&&x.status==='created').length,1);
  assert.equal(requests.filter(x=>x.success&&x.status==='reused').length,5);
  assert.equal(new Set(requests.map(x=>x.id)).size,1);
  await checkArchive(requests[0].id,first);

  // All important changed source types must reject the existing snapshot.
  await write('students?id=eq.'+STUDENT,{name:'M058 SISWA DIREVISI'},'PATCH');
  assert.deepEqual(await archive(first),{success:false,code:'STUDENT_CHANGED'});
  const changedStudent=await preview();
  await write('student_academic_profiles?student_id=eq.'+STUDENT,
    {guardian_name:'M058 WALI REVISI',version:3},'PATCH');
  assert.deepEqual(await archive(changedStudent),{success:false,code:'PROFILE_CHANGED'});
  const changedProfile=await preview();
  await write('student_monthly_attitudes?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01',{kerajinan:'D',version:2},'PATCH');
  assert.deepEqual(await archive(changedProfile),{success:false,code:'ATTITUDES_CHANGED'});
  const changedGrades=await preview();
  await write('journal_students?id=eq.'+JS1,
    {academic_note:'M058 CATATAN DIREVISI'},'PATCH');
  assert.deepEqual(await archive(changedGrades),{success:false,code:'JOURNALS_CHANGED'});
  const changedNotes=await preview();
  await write('journal_students?id=eq.'+JS1,{attendance:'Sakit'},'PATCH');
  assert.deepEqual(await archive(changedNotes),{success:false,code:'JOURNALS_CHANGED'});
  const changedAttendance=await preview();
  await write('journals?id=eq.'+J1,{material:'M058 MATERI BARU'},'PATCH');
  assert.deepEqual(await archive(changedAttendance),{success:false,code:'JOURNALS_CHANGED'});
  const changedMaterial=await preview();
  const correction=await write('rpc/m054_reopen_submitted_counselor_candidate',{
    p_actor_teacher_id:OWNER,p_report_id:made.data.id,p_expected_version:2,
    p_request_id:'m058-counselor-reopen-proof',
  });
  assert.equal(correction.status,'created');
  assert.deepEqual(await archive(changedMaterial),
    {success:false,code:'COUNSELOR_CHANGED'});
  const duringCorrection=await preview();
  assert.equal(duringCorrection.counselor,null);
  const pending=await archive(duringCorrection);
  assert.equal(pending.status,'created');

  const revised=await write('rpc/counselor_write_report',{
    p_actor_teacher_id:OWNER,p_action:'edit',
    p_payload:{reportId:made.data.id,expectedVersion:3,
      behaviorDescription:'M058 OBSERVASI TERBARU',
      followUpPlan:'M058 SARAN TERBARU'},
  });
  assert.equal(revised.success,true);
  const sentAgain=await write('rpc/counselor_write_report',{
    p_actor_teacher_id:OWNER,p_action:'submit',
    p_payload:{reportId:made.data.id,expectedVersion:4},
  });
  assert.equal(sentAgain.success,true);
  assert.deepEqual(await archive(duringCorrection),
    {success:false,code:'COUNSELOR_CHANGED'});
  const now=await preview();
  assert.equal(now.counselor.version,5);
  const newest=await archive(now);
  assert.equal(newest.status,'created');
  await checkArchive(newest.id,now);
  await checkArchive(requests[0].id,first);
  const xlsx=buildDraftXlsx(now).toString('utf8');
  const pdf=extractPdfUnicodeText(buildDraftPdf(now));
  for(const marker of ['M058 MATERI BARU','M058 OBSERVASI TERBARU','M058 WALI REVISI']){
    assert.ok(xlsx.includes(marker),'Excel missing '+marker);
    assert.ok(pdf.includes(marker),'PDF missing '+marker);
  }
  assert.ok(!xlsx.includes('M058 OBSERVASI AWAL'));
  assert.ok(!pdf.includes('M058 OBSERVASI AWAL'));
  assert.ok(xlsx.includes('DRAF INTERNAL')&&pdf.includes('DRAF INTERNAL'));

  // Prepare a journal with no student row. Its link is a true phantom.
  const J3='30000000-0000-4000-8000-000000000083';
  await write('journals',{id:J3,session_key:'M058-FEB-C',
    teacher_id:'10000000-0000-4000-8000-000000000071',
    subject_id:'11000000-0000-4000-8000-000000000072',
    journal_date:MONTH+'-20',material:'M058 KEGIATAN BARU'});
  // Phantom journal INSERT racing the same archive transaction: the CI-only
  // SHARE lock waits for the writer transaction to commit, then rejects stale.
  const proc=spawn('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],{
    env:process.env,stdio:['pipe','pipe','pipe'],
  });
  let out='',err='';
  proc.stdout.on('data',b=>{out+=b;});
  proc.stderr.on('data',b=>{err+=b;});
  proc.stdin.write('BEGIN;\n'
    +"INSERT INTO public.journal_students(id,journal_id,student_id,attendance) "
    +"VALUES('40000000-0000-4000-8000-000000000083','"+J3+"','"+STUDENT+"','Izin') "
    +"ON CONFLICT(journal_id,student_id) DO NOTHING;\nSELECT 'M058_WRITER_READY';\n");
  try{
    let ready=false;
    for(let i=0;i<100;i++){
      if(out.includes('M058_WRITER_READY')){ready=true;break;}
      await new Promise(r=>setTimeout(r,20));
    }
    assert.ok(ready,'writer did not hold lock: '+err);
    let settled=false;
    const competing=archive(now).then(x=>{settled=true;return x;});
    await new Promise(r=>setTimeout(r,250));
    assert.equal(settled,false,'archive must wait behind concurrent writer');
    proc.stdin.end('COMMIT;\n');
    const result=await competing;
    assert.deepEqual(result,{success:false,code:'JOURNALS_CHANGED'});
  }finally{
    if(!proc.stdin.destroyed)proc.stdin.end('ROLLBACK;\n');
    if(proc.exitCode===null)await new Promise(resolve=>proc.once('exit',resolve));
  }
  const archives=await rest('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01&select=id,snapshot_hash,snapshot_data');
  assert.equal(archives.status,200);
  assert.ok(archives.body.length>=3);
  assert.ok(archives.body.every(row=>row.snapshot_hash
    ===snapshotDigest(row.snapshot_data)));
});
test('M-058 no unauthenticated direct RPC or raw archive access',async()=>{
  for(const path of ['rpc/m058_multisource_archive_candidate',
    'student_report_draft_archives?select=id']){
    const r=await originalFetch(base+'/'+path);
    assert.ok([401,403,404,405].includes(r.status),path+' '+r.status);
  }
});
