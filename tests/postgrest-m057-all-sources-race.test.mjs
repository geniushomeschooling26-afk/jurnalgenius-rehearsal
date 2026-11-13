import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createReportDraftArchive,getReportDraftArchive,snapshotDigest}
  from '../server/api/_lib/studentReportDraftArchives.js';
import {buildDraftXlsx} from '../server/api/_lib/reportDraftXlsx.js';
import {buildDraftPdf} from '../server/api/_lib/reportDraftPdf.js';
import {extractPdfUnicodeText} from './pdf-text-extract.mjs';

const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M057_ONLY_DISPOSABLE_POSTGREST_ALLOWED');
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const nativeFetch=globalThis.fetch;
const formerUrl=process.env.SUPABASE_URL,formerSecret=process.env.SUPABASE_SECRET_KEY;
process.env.SUPABASE_URL=base;
process.env.SUPABASE_SECRET_KEY=jwt;
// The production helper expects /rest/v1; standalone CI PostgREST serves /.
let injected=null,studentsReads=0;
globalThis.fetch=async (input,opts={})=>{
  const url=new URL(input);
  if(url.origin===base&&url.pathname.startsWith('/rest/v1/'))
    url.pathname=url.pathname.slice('/rest/v1'.length);
  if(injected &&url.origin===base&&url.pathname==='/students'
    &&(opts.method||'GET')==='GET'){
    studentsReads++;
    // Each preview reads /students 3 times (student + two existence checks);
    // the 4th read starts the second complete preview.
    if(studentsReads===4){
      const change=injected;injected=null;
      await change();
    }
  }
  return nativeFetch(url.toString(),opts);
};
test.after(()=>{
  globalThis.fetch=nativeFetch;
  if(formerUrl===undefined)delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL=formerUrl;
  if(formerSecret===undefined)delete process.env.SUPABASE_SECRET_KEY;
  else process.env.SUPABASE_SECRET_KEY=formerSecret;
});
const STUDENT='20000000-0000-4000-8000-000000000072';
const MONTH='2026-10',JOURNAL='40000000-0000-4000-8000-000000000075';
async function rest(path,{method='GET',data,prefer}={}){
  const result=await nativeFetch(base+'/'+path,{
    method,redirect:'manual',
    headers:{Authorization:'Bearer '+jwt,
      ...(data?{'Content-Type':'application/json'}:{}),
      ...(prefer?{Prefer:prefer}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  const body=await result.json().catch(()=>null);
  return {status:result.status,ok:result.ok,body};
}
async function change(path,data,method='PATCH'){
  const response=await rest(path,{method,data});
  assert.ok(response.ok,JSON.stringify(response));
}
async function rpc(path,data){
  const response=await rest('rpc/'+path,{method:'POST',data});
  assert.equal(response.status,200,JSON.stringify(response));
  assert.equal(response.body?.success,true,JSON.stringify(response));
  return response.body;
}
function exportContains(snapshot,needed,absent){
  const pdf=extractPdfUnicodeText(buildDraftPdf(snapshot));
  const excel=buildDraftXlsx(snapshot).toString('utf8');
  for(const value of needed){
    assert.ok(pdf.includes(value),'PDF missing '+value);
    assert.ok(excel.includes(value),'Excel missing '+value);
  }
  for(const value of absent){
    assert.ok(!pdf.includes(value),'PDF has stale '+value);
    assert.ok(!excel.includes(value),'Excel has stale '+value);
  }
  assert.ok(pdf.includes('DRAF INTERNAL'));
  assert.ok(excel.includes('DRAF INTERNAL'));
}
async function raced(changeSource){
  studentsReads=0;injected=changeSource;
  await assert.rejects(createReportDraftArchive(STUDENT,MONTH),
    e=>e.code==='REPORT_SOURCE_CHANGED'&&e.status===409);
  assert.equal(injected,null,'mutation must take place during second read');
}

test('M-057 actual PostgREST source tables: reject in-flight profile, grade, KBM and attendance updates',async()=>{
  // Earlier archive-history tests intentionally create dozens of historical
  // snapshots for this synthetic student/month. Preserve that baseline.
  const prior=await rest('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01&select=id');
  assert.equal(prior.status,200);
  const archiveCountBefore=prior.body.length;
  await rpc('admin_save_student_academic_profile',{
    p_student_id:STUDENT,p_expected_version:0,
    p_data:{nis:'M057 SYNTHETIC',className:'5',birthPlace:'Bekasi',
      birthDate:'2014-05-01',program:'Reguler',
      guardianName:'M057 WALI AWAL',guardianPhone:'000000',
      guardianAddress:'ALAMAT FIKTIF',registeredOn:'2026-07-01'},
  });
  await rpc('admin_save_monthly_attitudes',{
    p_student_id:STUDENT,p_month:MONTH+'-01',p_expected_version:0,
    p_grades:{kerajinan:'A',kesopanan:'B',kedisiplinan:'A',
      tanggungJawab:'B',toleransi:'A',komunikasi:'B'},
  });
  const baseline=await createReportDraftArchive(STUDENT,MONTH);
  assert.equal(baseline.reused,false);
  const first=await getReportDraftArchive(baseline.id);
  assert.equal(first.hash,snapshotDigest(first.snapshot));
  exportContains(first.snapshot,['M057 WALI AWAL'],['M057 WALI BARU']);

  await raced(()=>change('student_academic_profiles?student_id=eq.'+STUDENT,
    {guardian_name:'M057 WALI BARU',version:2}));
  const updated=await createReportDraftArchive(STUDENT,MONTH);
  assert.notEqual(updated.hash,baseline.hash);
  const newer=await getReportDraftArchive(updated.id);
  exportContains(newer.snapshot,['M057 WALI BARU'],['M057 WALI AWAL']);
  assert.equal((await getReportDraftArchive(baseline.id)).hash,baseline.hash);

  await raced(()=>change('student_monthly_attitudes?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01',{kerajinan:'D',version:2}));
  await raced(()=>change('journal_students?id=eq.'+JOURNAL,
    {academic_note:'M057 CATATAN KBM BARU'}));
  await raced(()=>change('journal_students?id=eq.'+JOURNAL,{attendance:'Izin'}));
  await raced(()=>change('journals?id=eq.30000000-0000-4000-8000-000000000072',
    {material:'M057 MATERI BARU'}));
  // Append a real activity to another existing October journal. It must be
  // detected as a source change, not masked by an unchanged pagination cursor.
  await raced(()=>change('journal_students',{
    journal_id:'30000000-0000-4000-8000-000000000073',
    student_id:STUDENT,attendance:'Izin',
  },'POST'));

  const last=await createReportDraftArchive(STUDENT,MONTH);
  assert.equal(last.reused,false);
  const verified=await getReportDraftArchive(last.id);
  assert.equal(verified.snapshot.activities.length,2);
  assert.equal(verified.snapshot.journalEntryCounts.Izin,2);
  assert.equal(verified.snapshot.profile.guardianName,'M057 WALI BARU');
  assert.equal(verified.snapshot.attitudes.kerajinan,'D');
  exportContains(verified.snapshot,['M057 WALI BARU','M057 MATERI BARU'],
    ['M057 WALI AWAL']);

  const rows=await rest('student_report_draft_archives?student_id=eq.'+STUDENT
    +'&report_month=eq.'+MONTH+'-01'
    +'&select=id,snapshot_hash,snapshot_data,status');
  assert.equal(rows.status,200);
  assert.equal(rows.body.length,archiveCountBefore+3,
    'six rejected mid-read snapshots must NOT create phantom archive rows');
  assert.ok(rows.body.some(row=>row.id===baseline.id));
  assert.ok(rows.body.some(row=>row.id===updated.id));
  assert.ok(rows.body.some(row=>row.id===last.id));
  for(const row of rows.body){
    assert.equal(row.snapshot_hash,snapshotDigest(row.snapshot_data));
    assert.equal(row.status,'draft');
    assert.equal(row.snapshot_data.issuable,false);
  }
});
test('M-057 anonymous access cannot fetch student activity or private archived reports',async()=>{
  for(const path of ['student_report_draft_archives?select=id',
    'student_monthly_attitudes?select=version','student_academic_profiles?select=version',
    'journal_students?select=id']){
    const r=await nativeFetch(base+'/'+path);
    assert.ok([401,403,404].includes(r.status),path+' '+r.status);
  }
});
