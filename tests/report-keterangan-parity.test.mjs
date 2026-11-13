import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportActivityRemark as browserRemark } from '../shared/reportActivityRemark.js';
import { reportActivityRemark as serverRemark } from '../server/api/_lib/reportActivityRemark.js';
import { buildMonthlyStudentPreview } from '../server/api/_lib/studentMonthlyPreview.js';
import { buildDraftPdf } from '../server/api/_lib/reportDraftPdf.js';
import { buildDraftXlsx } from '../server/api/_lib/reportDraftXlsx.js';
import { extractPdfUnicodeText } from './pdf-text-extract.mjs';

const studentId='20000000-0000-4000-8000-000000000032';
const cases=[
  [{attendanceNote:'ABSENSI_M032',academicNote:'AKADEMIK_M032'},
    'Absensi: ABSENSI_M032 | Akademik: AKADEMIK_M032'],
  [{attendanceNote:'  ABSENSI_M032  ',academicNote:'  '},'ABSENSI_M032'],
  [{attendanceNote:'',academicNote:'  AKADEMIK_M032  '},'AKADEMIK_M032'],
  [{attendanceNote:' SAMA_M032 ',academicNote:'SAMA_M032'},'SAMA_M032'],
  [{attendanceNote:null,academicNote:undefined},''],
];
function snapshot(notes) {
  const journalRow={
    attendance:'Hadir',attendance_note:notes.attendanceNote,
    academic_note:notes.academicNote,
    journals:{
      id:'00000000-0000-4000-8000-000000000032',
      journal_date:'2026-10-08',material:'Materi fiktif',
      teachers:{name:'Guru Fiktif'},subjects:{name:'Matematika'},
    },
  };
  return buildMonthlyStudentPreview({
    student:{id:studentId,name:'Siswa Fiktif M032',code:'M032',level:'SD',
      category:'SD',is_active:true},
    month:'2026-10',profile:{nis:'NIS-M032'},attitudes:{},
    counselor:null,activity:{rows:[journalRow],truncated:false},
  });
}
test('M-032 preview browser and server exports share one unmodified note policy',()=>{
  assert.strictEqual(browserRemark,serverRemark,
    'browser preview must use the exact server exported pure rule');
  for(const [notes,expected] of cases){
    assert.equal(browserRemark(notes),expected);
    assert.equal(serverRemark(notes),expected);
    const activity=snapshot(notes).activities[0];
    assert.equal(browserRemark(activity),expected,
      'snapshot mapping must retain both source notes');
  }
});
test('M-032 same individual report produces complete PDF and Excel notes',()=>{
  const preview=snapshot(cases[0][0]);
  const expected='Absensi: ABSENSI_M032 | Akademik: AKADEMIK_M032';
  assert.equal(browserRemark(preview.activities[0]),expected);
  const excel=buildDraftXlsx(preview).toString('utf8');
  const pdf=extractPdfUnicodeText(buildDraftPdf(preview));
  for(const marker of ['ABSENSI_M032','AKADEMIK_M032']){
    assert.ok(excel.includes(marker),'XLSX lost '+marker);
    assert.ok(pdf.includes(marker),'PDF lost '+marker);
  }
  assert.ok(excel.includes(expected),'Excel must use identical remark formatting');
});
test('M-032 report preview displays shared combined notes in existing Keterangan cell',()=>{
  const component=readFileSync(
    new URL('../src/features/admin/reports/AdminStudentReportPreviewPage.jsx',import.meta.url),'utf8');
  assert.ok(component.includes("import { reportActivityRemark } from '../../../../shared/reportActivityRemark.js';"),
    'React preview must import browser-safe shared rule');
  assert.ok(component.includes('<td>{show(reportActivityRemark(activity))}</td>'),
    'Existing table Keterangan must use the shared rule');
  assert.ok(!component.includes('activity.attendanceNote||activity.academicNote'),
    'Old fallback discarded one of two source notes');
  assert.ok(component.includes('<th>Keterangan</th>'),
    'Report table headers must remain unchanged');
});
