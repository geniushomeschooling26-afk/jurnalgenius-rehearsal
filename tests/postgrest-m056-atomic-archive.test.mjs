import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';
import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';
import {extractPdfUnicodeText} from './pdf-text-extract.mjs';
import {reopenCounselorReportCandidate}
  from '../server/api/_lib/counselorCorrectionCandidate.js';

const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M056_EPHEMERAL_POSTGRES_REQUIRED');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const t=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:t,exp:t+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const rest=(path,options={})=>fetch(base+'/'+path,{
  ...options,redirect:'manual',
  headers:{...options.headers,Authorization:'Bearer '+token},
});
async function get(path){
  const r=await rest(path),data=await r.json().catch(()=>null);
  assert.equal(r.status,200,JSON.stringify({path,data}));
  return data;
}
async function write(action,body){
  const r=await rest('rpc/counselor_write_report',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_actor_teacher_id:OWNER,p_action:action,p_payload:body}),
  });
  const data=await r.json().catch(()=>null);
  assert.equal(r.status,200,JSON.stringify(data));
  assert.equal(data?.success,true,JSON.stringify(data));
  return data.data;
}
async function store(snapshot){
  const hash=snapshotDigest(snapshot);
  const response=await rest('rpc/m056_archive_consistent_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      p_student_id:STUDENT,p_month:MONTH+'-01',
      p_hash:hash,p_snapshot:snapshot,
    }),
  });
  const data=await response.json().catch(()=>null);
  assert.equal(response.status,200,JSON.stringify(data));
  return data;
}
function snapshot(counselor){
  return {
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:STUDENT,name:'M056 Siswa Fiktif',level:'SD',code:'STG-M056'},
    month:MONTH,activityTruncated:false,activities:[
      {date:MONTH+'-08',teacher:'Guru Uji',subject:'Matematika',
        material:'M056_MATERI_FIKTIF',attendance:'Hadir'},
    ],
    profile:{nis:'M056',className:'5',guardianName:'Wali Fiktif'},
    attitudes:{kerajinan:'A',kesopanan:'B',kedisiplinan:'A',
      tanggungJawab:'B',toleransi:'A',komunikasi:'B'},
    counselor,
    journalEntryCounts:{Hadir:1,Izin:0,Sakit:0,Alpa:0},
    missing:[],warnings:['DRAF INTERNAL, bukan laporan resmi'],
  };
}
function note(report,status,version,description,followUp){
  return {id:report,status,version,
    behaviorDescription:description,followUpPlan:followUp};
}
function verifyExport(s,includes,excludes=[]){
  const x=buildDraftXlsx(s).toString('utf8');
  const p=extractPdfUnicodeText(buildDraftPdf(s));
  for(const word of includes){
    assert.ok(x.includes(word),'XLSX missing '+word);
    assert.ok(p.includes(word),'PDF missing '+word);
  }
  for(const word of excludes){
    assert.ok(!x.includes(word),'XLSX leaked '+word);
    assert.ok(!p.includes(word),'PDF leaked '+word);
  }
  assert.ok(x.includes('DRAF INTERNAL'));
  assert.ok(p.includes('DRAF INTERNAL'));
}
const OWNER='10000000-0000-4000-8000-000000000072';
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-05';

test('M-056 real transaction: counselor source lock, retries, correction and immutable PDF/Excel',async()=>{
  const created=await write('create',{
    studentId:STUDENT,month:MONTH+'-01',
    behaviorDescription:'M056_OLD_OBSERVATION',
    followUpPlan:'M056_OLD_FOLLOWUP',
  });
  const reportId=created.id;
  assert.equal(created.status,'draft');
  const sent=await write('submit',{reportId,expectedVersion:1});
  assert.equal(sent.version,2);

  const old=snapshot(note(reportId,'submitted',2,
    'M056_OLD_OBSERVATION','M056_OLD_FOLLOWUP'));
  const replies=await Promise.all(Array.from({length:8},()=>store(old)));
  assert.equal(replies.filter(r=>r.success&&r.status==='created').length,1);
  assert.equal(replies.filter(r=>r.success&&r.status==='reused').length,7);
  assert.equal(new Set(replies.map(r=>r.id)).size,1);
  verifyExport(old,['M056_OLD_OBSERVATION','M056_OLD_FOLLOWUP']);
  const withheld=await reopenCounselorReportCandidate(OWNER,reportId,2,
    'm056-withdraw-old-report',{rest});
  assert.equal(withheld.status,'created');

  const stale=await store(old);
  assert.deepEqual(stale,{success:false,code:'COUNSELOR_SOURCE_CHANGED'});
  const during=snapshot(null);
  const inDraft=await store(during);
  assert.equal(inDraft.status,'created');
  verifyExport(during,['M056_MATERI_FIKTIF'],
    ['M056_OLD_OBSERVATION','M056_OLD_FOLLOWUP']);

  const edited=await write('edit',{
    reportId,expectedVersion:3,
    behaviorDescription:'M056_CORRECTED_OBSERVATION',
    followUpPlan:'M056_CORRECTED_FOLLOWUP',
  });
  assert.equal(edited.version,4);
  const resubmitted=await write('submit',{reportId,expectedVersion:4});
  assert.equal(resubmitted.version,5);
  assert.deepEqual(await store(during),{success:false,code:'COUNSELOR_SOURCE_CHANGED'});
  assert.deepEqual(await store(old),{success:false,code:'COUNSELOR_SOURCE_CHANGED'});
  const current=snapshot(note(reportId,'submitted',5,
    'M056_CORRECTED_OBSERVATION','M056_CORRECTED_FOLLOWUP'));
  const recent=await store(current);
  assert.equal(recent.status,'created');
  verifyExport(current,['M056_CORRECTED_OBSERVATION','M056_CORRECTED_FOLLOWUP'],
    ['M056_OLD_OBSERVATION','M056_OLD_FOLLOWUP']);

  const source=await get('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01'
    +'&select=id,snapshot_data,snapshot_hash,status');
  assert.equal(source.length,3);
  const versions=source.map(x=>x.snapshot_data.counselor?.version??null);
  assert.deepEqual(versions.sort((a,b)=>(a??0)-(b??0)),[null,2,5]);
  for(const archive of source){
    assert.equal(archive.snapshot_hash,snapshotDigest(archive.snapshot_data));
    assert.equal(archive.status,'draft');
    assert.equal(archive.snapshot_data.finalized,false);
    assert.equal(archive.snapshot_data.issuable,false);
  }
  assert.ok(source.some(x=>x.snapshot_data.counselor?.behaviorDescription
    ==='M056_OLD_OBSERVATION'),'archive old version must remain immutable');
  assert.ok(source.some(x=>x.snapshot_data.counselor?.behaviorDescription
    ==='M056_CORRECTED_OBSERVATION'));
  assert.ok(source.some(x=>x.snapshot_data.counselor===null));

  // Race against an uncommitted status change: this RPC MUST wait for
  // the counselor row lock. After COMMIT it rejects the stale v5 snapshot.
  const proc=spawn('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],
    {env:process.env,stdio:['pipe','pipe','pipe']});
  let stdout='',stderr='';
  proc.stdout.on('data',b=>{stdout+=b;});
  proc.stderr.on('data',b=>{stderr+=b;});
  proc.stdin.write('BEGIN;\n'
    +"UPDATE public.counselor_reports SET status='draft',version=version+1 "
    +"WHERE id='"+reportId+"';\nSELECT 'M056_LOCK_READY';\n");
  try{
    let ready=false;
    for(let i=0;i<80;i++){
      if(stdout.includes('M056_LOCK_READY')){ready=true;break;}
      await new Promise(r=>setTimeout(r,20));
    }
    assert.ok(ready,'failed to lock counselor row '+stderr);
    let settled=false;
    const competing=store(current).then(x=>{settled=true;return x;});
    await new Promise(r=>setTimeout(r,250));
    assert.equal(settled,false,'archive RPC bypassed the locked source');
    proc.stdin.end('COMMIT;\n');
    assert.deepEqual(await competing,{success:false,code:'COUNSELOR_SOURCE_CHANGED'});
  }finally{
    if(!proc.stdin.destroyed)proc.stdin.end('ROLLBACK;\n');
    if(proc.exitCode===null)await new Promise(resolve=>proc.once('exit',resolve));
  }
  assert.equal((await get('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01&select=id')).length,3);
  // No counselor record for this month: candidate must refuse an unlocked
  // absence check rather than claim an atomic no-source snapshot.
  const missing=await rest('rpc/m056_archive_consistent_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({
      p_student_id:STUDENT,p_month:'2026-04-01',
      p_hash:'c'.repeat(64),p_snapshot:{...snapshot(null),month:'2026-04'},
    }),
  });
  assert.deepEqual(await missing.json(),
    {success:false,code:'NO_LOCKABLE_COUNSELOR_SOURCE'});
});

test('M-056 counselor-locked archive RPC cannot be executed anonymously',async()=>{
  const r=await fetch(base+'/rpc/m056_archive_consistent_candidate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_student_id:STUDENT,p_month:MONTH+'-01',
      p_hash:'a'.repeat(64),p_snapshot:{}}),
  });
  assert.ok([401,403,404].includes(r.status));
});
