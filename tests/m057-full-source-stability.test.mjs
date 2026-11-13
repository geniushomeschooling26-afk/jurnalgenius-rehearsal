import test from 'node:test';
import assert from 'node:assert/strict';
import {assertPreviewSourcesUnchanged}
  from '../server/api/_lib/reportSourceStability.js';
import {snapshotDigest} from '../server/api/_lib/studentReportDraftArchives.js';

const ID='20000000-0000-4000-8000-000000000071';
function fixture(){
  return {
    reportType:'internal_preview',finalized:false,issuable:false,
    student:{id:ID,name:'Siswa Fiktif',level:'SD',code:'DEMO',isActive:true},
    month:'2026-08',
    profile:{studentId:ID,version:1,guardianName:'Wali Fiktif',className:'5'},
    attitudes:{studentId:ID,month:'2026-08',version:1,kerajinan:'A'},
    counselor:{id:'50000000-0000-4000-8000-000000000071',
      status:'submitted',version:2,behaviorDescription:'Baik',followUpPlan:'Konsisten'},
    activities:[{journalId:'30000000-0000-4000-8000-000000000071',
      date:'2026-08-02',subject:'IPA',teacher:'Guru Fiktif',
      material:'Belajar Perilaku',attendance:'Hadir',score:90,
      academicNote:'Rajin',attitudeNote:'Tertib'}],
    activityTruncated:false,
    journalEntryCounts:{Hadir:1,Sakit:0,Izin:0,Alpa:0},
    journalEntryCount:1,
    missing:[],warnings:['DRAF INTERNAL'],
  };
}
const clone=value=>structuredClone(value);
test('M-057 exact, reordered-key snapshots remain stable and preserve original hash',()=>{
  const before=fixture();
  const after={...clone(before),student:{name:before.student.name,...before.student}};
  assert.equal(assertPreviewSourcesUnchanged(before,after,ID,'2026-08'),true);
  assert.equal(snapshotDigest(before),snapshotDigest(after));
});
test('M-057 rejects stale biodata, academic profile, grades, attendance, journals and notes',()=>{
  const changes=[
    ['student',(x)=>x.student.name='IDENTITAS BERUBAH'],
    ['profile',(x)=>{x.profile.version=2;x.profile.guardianName='WALI BARU';}],
    ['attitudes',(x)=>{x.attitudes.version=2;x.attitudes.kerajinan='B';}],
    ['activities',(x)=>{x.activities[0].material='MATERI DIPERBAIKI';}],
    ['attendance',(x)=>{x.activities[0].attendance='Sakit';}],
    ['journal inserted',(x)=>{x.activities.push({...x.activities[0],journalId:
      '30000000-0000-4000-8000-000000000072',date:'2026-08-03'});x.journalEntryCount=2;}],
    ['journal deleted',(x)=>{x.activities=[];x.journalEntryCount=0;}],
    ['counts',(x)=>x.journalEntryCounts.Hadir=0],
    ['counselor',(x)=>x.counselor.version=3],
    ['missing',(x)=>x.missing.push('Keadaan berubah')],
  ];
  for(const [label,mutate]of changes){
    const first=fixture(),second=clone(first);
    mutate(second);
    assert.throws(()=>assertPreviewSourcesUnchanged(first,second,ID,'2026-08'),
      e=>e.code==='REPORT_SOURCE_CHANGED'&&e.status===409
        &&!e.message.includes('WALI BARU')
        &&!e.message.includes('MATERI DIPERBAIKI'),label);
  }
});
test('M-057 refuse cross-student, month mismatch, untrusted or incomplete re-reads',()=>{
  const base=fixture();
  for(const variant of [
    {...clone(base),student:{...base.student,id:'20000000-0000-4000-8000-000000000072'}},
    {...clone(base),month:'2026-09'},
    {...clone(base),issuable:true},
    {...clone(base),finalized:true},
    {...clone(base),activityTruncated:true},
    {...clone(base),activities:null},
    {...clone(base),missing:'not an array'},
    {...clone(base),journalEntryCount:'1'},
    null,
  ]){
    assert.throws(()=>assertPreviewSourcesUnchanged(base,variant,ID,'2026-08'),
      e=>e.code==='REPORT_SOURCE_UNVERIFIABLE'&&e.status===503);
  }
});
