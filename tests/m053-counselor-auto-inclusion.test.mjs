import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  counselorReadyForParentDraft, includedCounselorNotes,
  COUNSELOR_REPORT_INCLUDED_STATUSES,
} from '../server/api/_lib/counselorParentDraftPolicy.js';
import {buildMonthlyStudentPreview,buildSubmittedCounselorQuery}
  from '../server/api/_lib/studentMonthlyPreview.js';
import {buildDraftReportLayout}
  from '../server/api/_lib/reportDraftLayout.js';

const STUDENT='20000000-0000-4000-8000-000000000071';
function preview(counselor){
  return buildMonthlyStudentPreview({
    student:{id:STUDENT,name:'Siswa Fiktif M053',code:'M053',level:'SD',
      category:'SD',is_active:true},
    month:'2026-10',
    profile:{nis:'FIKTIF',className:'5',guardianName:'Wali Fiktif'},
    attitudes:{kerajinan:'A',kesopanan:'B',kedisiplinan:'B',
      tanggungJawab:'A',toleransi:'B',komunikasi:'A'},
    counselor,
    activity:{rows:[],truncated:false},
  });
}
const notes={
  id:'50000000-0000-4000-8000-000000000071',
  behaviorDescription:'M053_DESKRIPSI_TERKIRIM',
  followUpPlan:'M053_TINDAK_LANJUT_TERKIRIM',
};
test('M-053 policy: submitting counselor report is sufficient, legacy verified remains',()=>{
  assert.deepEqual(COUNSELOR_REPORT_INCLUDED_STATUSES,['submitted','verified']);
  for(const status of ['submitted','verified']){
    const c={...notes,status};
    assert.equal(counselorReadyForParentDraft(c),true);
    assert.equal(includedCounselorNotes(c),c);
    const report=preview(c);
    assert.equal(report.counselor.status,status);
    assert.equal(report.counselor.followUpPlan,notes.followUpPlan);
    assert.equal(report.finalized,false);
    assert.equal(report.issuable,false);
    assert.ok(!report.missing.includes('Belum ada laporan konselor yang dikirim'));
    const sheet=buildDraftReportLayout(report);
    const text=JSON.stringify(sheet.summaryRows);
    assert.ok(text.includes(notes.behaviorDescription));
    assert.ok(text.includes(notes.followUpPlan));
  }
});
test('M-053 drafts, revision requests and unknown statuses cannot enter preview or fallback layout',()=>{
  for(const status of ['draft','revision_requested','unknown','']){
    const bad={...notes,status};
    assert.equal(counselorReadyForParentDraft(bad),false);
    assert.deepEqual(includedCounselorNotes(bad),{});
    const p=preview(bad);
    assert.equal(p.counselor,null);
    assert.ok(p.missing.includes('Belum ada laporan konselor yang dikirim'));
    assert.ok(!JSON.stringify(buildDraftReportLayout(p)).includes(notes.behaviorDescription));
    const forged=buildDraftReportLayout({...preview(null),counselor:bad});
    assert.ok(!JSON.stringify(forged).includes(notes.followUpPlan));
  }
  assert.equal(counselorReadyForParentDraft(null),false);
  assert.equal(counselorReadyForParentDraft([]),false);
});
test('M-053 published report source requires exact student and reporting month with allowed status',()=>{
  const query=buildSubmittedCounselorQuery(STUDENT,'2026-10');
  const url=new URL('https://ci.invalid/'+query);
  assert.equal(url.searchParams.get('student_id'),'eq.'+STUDENT);
  assert.equal(url.searchParams.get('report_month'),'eq.2026-10-01');
  assert.equal(url.searchParams.get('status'),'in.(submitted,verified)');
  assert.equal(url.searchParams.get('limit'),'1');
  assert.ok(url.searchParams.get('select').includes('behavior_description'));
  assert.ok(!query.includes('revision_requested'));
});
test('M-053 admin is read-only and counselor controls explain immediate inclusion',()=>{
  const admin=readFileSync(new URL(
    '../src/features/admin/counselor/AdminCounselorPage.jsx',import.meta.url),'utf8');
  const counselor=readFileSync(new URL(
    '../src/features/counselor/CounselorReportPage.jsx',import.meta.url),'utf8');
  const parent=readFileSync(new URL(
    '../src/features/admin/reports/AdminStudentReportPreviewPage.jsx',import.meta.url),'utf8');
  assert.ok(admin.includes('Tidak perlu persetujuan Admin Akademik'));
  assert.ok(!admin.includes('decideAdminCounselorReport'));
  assert.ok(!admin.includes('Ajukan Verifikasi'));
  assert.ok(!admin.includes('Verifikasi Laporan</button>'));
  assert.ok(counselor.includes('Kirim Laporan</button>'));
  assert.ok(counselor.includes('Tidak perlu verifikasi admin'));
  assert.ok(parent.includes('Otomatis Setelah Dikirim'));
  assert.ok(parent.includes('Belum ada catatan konselor yang dikirim'));
});
