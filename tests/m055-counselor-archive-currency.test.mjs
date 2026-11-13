import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  assessCounselorArchiveFreshness,checkCounselorArchiveFreshness,
  buildCounselorFreshnessQuery,CounselorArchiveFreshnessError,
} from '../server/api/_lib/counselorArchiveFreshness.js';
import {assertCounselorCurrencyResult,counselorCurrencyLabel,
  requiresHistoricalArchiveWarning}
  from '../src/features/admin/reports/archiveCounselorCurrency.js';

const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const REPORT='50000000-0000-4000-8000-000000000071';
const OTHER='50000000-0000-4000-8000-000000000072';
const ARCHIVE='49000000-0000-4000-8000-000000000001';
const archive={
  id:ARCHIVE,studentId:A,month:'2026-08',status:'draft',
  hash:'a'.repeat(64),createdAt:'2026-10-27T00:00:00.123456Z',
  snapshot:{reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:A},month:'2026-08',
    counselor:{id:REPORT,status:'submitted',version:2,
      behaviorDescription:'M055 PRIVATE',followUpPlan:'M055 PRIVATE FOLLOWUP'},
  },
};
const current=(status='submitted',version=2,id=REPORT)=>({
  id,student_id:A,report_month:'2026-08-01',status,version,
});
test('M-055 distinguishes matching, withdrawn, newer and unknown version WITHOUT note PII',()=>{
  const cases=[
    [current(), 'current',2,2],
    [current('draft',3),'withdrawn',2,3],
    [current('revision_requested',3),'withdrawn',2,3],
    [current('submitted',5),'outdated',2,5],
    [current('verified',7),'outdated',2,7],
    [current('submitted',2,OTHER),'outdated',2,2],
    [null,'source_missing',2,null],
  ];
  for(const [record,state,archivedVersion,currentVersion] of cases){
    const result=assessCounselorArchiveFreshness(archive.snapshot,record);
    assert.equal(result.state,state);
    assert.equal(result.archivedVersion,archivedVersion);
    assert.equal(result.currentVersion,currentVersion);
    assert.equal(JSON.stringify(result).includes('M055 PRIVATE'),false);
    assert.ok(Object.isFrozen(result));
    assert.equal(requiresHistoricalArchiveWarning(result),state!=='current');
  }
  const noNotes={...archive.snapshot,counselor:null};
  assert.equal(assessCounselorArchiveFreshness(noNotes,null).state,'no_report');
  assert.equal(assessCounselorArchiveFreshness(noNotes,current()).state,'outdated');
  const legacy={...archive.snapshot,counselor:{
    status:'verified',behaviorDescription:'OLD NO VERSION'}};
  const unknown=assessCounselorArchiveFreshness(legacy,current('verified',7));
  assert.equal(unknown.state,'unknown');
  assert.equal(unknown.archivedVersion,null);
  assert.equal(requiresHistoricalArchiveWarning(unknown),true);
  assert.equal(requiresHistoricalArchiveWarning(null),true);
  for(const state of ['withdrawn','outdated','source_missing','unknown']){
    assert.match(counselorCurrencyLabel({state,archivedVersion:2,currentVersion:5}),
      /versi|Arsip|ditarik|sumber/i);
  }
});
test('M-055 status read uses exact DB student, month and minimal columns',async()=>{
  const query=buildCounselorFreshnessQuery(A,'2026-08');
  const url=new URL('https://ci.invalid/'+query);
  assert.equal(url.searchParams.get('student_id'),'eq.'+A);
  assert.equal(url.searchParams.get('report_month'),'eq.2026-08-01');
  assert.equal(url.searchParams.get('limit'),'2');
  assert.equal(url.searchParams.get('select'),'id,student_id,report_month,status,version');
  assert.doesNotMatch(query,/behavior_description|follow_up_plan/);
  let calls=0;
  const result=await checkCounselorArchiveFreshness(archive,{rest:async(path,opts)=>{
    calls++;assert.equal(path,query);assert.equal(opts.method,'GET');
    return {ok:true,status:200,json:async()=>[current('draft',3)]};
  }});
  assert.equal(calls,1);
  assert.equal(result.state,'withdrawn');
});
test('M-055 fails closed on cross-student, corrupt or ambiguous report-source responses',async()=>{
  const wrong=[
    [current('submitted',2,REPORT),current('verified',3,OTHER)],
    [{...current(),student_id:B}],
    [{...current(),report_month:'2026-09-01'}],
    [{...current(),version:'2'}],
    [{...current(),status:'unapproved'}],
    'invalid',{anything:true},
  ];
  for(const data of wrong)await assert.rejects(
    checkCounselorArchiveFreshness(archive,{
      rest:async()=>({ok:true,status:200,json:async()=>data}),
    }),CounselorArchiveFreshnessError);
  for(const badArchive of [
    {...archive,studentId:B},
    {...archive,snapshot:{...archive.snapshot,student:{id:B}}},
    {...archive,status:'verified'},
    {...archive,snapshot:{...archive.snapshot,issuable:true}},
  ])await assert.rejects(
    checkCounselorArchiveFreshness(badArchive,{rest:async()=>{throw Error('should not call');}}),
    CounselorArchiveFreshnessError);
  await assert.rejects(
    checkCounselorArchiveFreshness(archive,{rest:async()=>{throw Error('DB_DOWN');}}),
    CounselorArchiveFreshnessError);
  await assert.rejects(
    checkCounselorArchiveFreshness(archive,{rest:async()=>({
      ok:false,status:500,json:async()=>[],
    })}),CounselorArchiveFreshnessError);
  assert.throws(()=>assessCounselorArchiveFreshness(
    {...archive.snapshot,counselor:{status:'draft',behaviorDescription:'hidden'}},current()),
    CounselorArchiveFreshnessError);
});
test('M-055 browser refuses forged status and stale cross-student archive metadata',()=>{
  const known=assessCounselorArchiveFreshness(archive.snapshot,current('draft',3));
  const valid={success:true,counselorCurrency:known,archive:{
    id:ARCHIVE,studentId:A,month:'2026-08',hash:archive.hash,status:'draft',
  }};
  assert.deepEqual(assertCounselorCurrencyResult(valid,archive,A,'2026-08'),known);
  for(const fake of [
    {...valid,archive:{...valid.archive,studentId:B}},
    {...valid,archive:{...valid.archive,id:OTHER}},
    {...valid,archive:{...valid.archive,month:'2026-09'}},
    {...valid,counselorCurrency:{...known,currentVersion:'3'}},
    {...valid,counselorCurrency:{...known,privateNote:'PII'}},
    {...valid,counselorCurrency:{...known,state:'invented'}},
    {...valid,counselorCurrency:{...known,currentStatus:'untrusted'}},
  ])assert.throws(()=>assertCounselorCurrencyResult(fake,archive,A,'2026-08'));
});
test('M-055 check is optional, authenticated, privacy bounded and repeated on every download',()=>{
  const route=readFileSync(new URL(
    '../server/api/admin/report-draft-archives/[id].js',import.meta.url),'utf8');
  const panel=readFileSync(new URL(
    '../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.match(route,/requireAcademicSession/);
  assert.match(route,/enforceRateLimit/);
  assert.match(route,/getReportDraftArchive\(req.query\?\.id\)/);
  assert.match(route,/checkCounselorArchiveFreshness\(archive\)/);
  assert.match(route,/const \{snapshot,\.\.\.metadata\}=archive/);
  assert.match(panel,/Periksa Versi Konselor/);
  assert.match(panel,/checkFreshness=1/);
  assert.match(panel,/requiresHistoricalArchiveWarning\(currency\)/);
  assert.match(panel,/fetchDraftArchiveFile/);
  assert.match(panel,/window\.confirm\(counselorCurrencyLabel\(currency\)/);
  assert.match(panel,/selectionRef.current.current\(ticket\)/);
  assert.match(panel,/versionTask.current\?\.abort\(\)/);
});
