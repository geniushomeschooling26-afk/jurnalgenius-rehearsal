import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

// M-061 is a regression guard over ACTUAL live modules/migrations, not a
// capability toggle. It must never call a school DB or activate M-059.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const file=path=>readFileSync(join(root,path),'utf8');
const exists=path=>existsSync(join(root,path));
const manifest=JSON.parse(file('tests/fixtures/m061-source-writer-manifest.json'));
const SOURCE_TABLES=[
  'students','student_academic_profiles','student_monthly_attitudes',
  'journals','journal_students','teachers','subjects','counselor_reports',
  'student_report_draft_archives',
];
const GATE=/m059_take_student_gate|m059_cooperative_write|m058_multisource_archive_candidate/;
const expected=new Set([
  'student_master','academic_profile','monthly_attitudes',
  'journal_create','journal_replace','counselor_draft_submit',
  'counselor_legacy_review','teacher_shared_master',
  'subject_shared_master','archive_consumer',
]);
function recurse(dir){
  return readdirSync(join(root,dir),{withFileTypes:true})
    .flatMap(e=>e.isDirectory()?recurse(dir+'/'+e.name)
      :[dir+'/'+e.name]);
}

test('M-061 catalog has all snapshot source tables, no fabricated writer or missing handler',()=>{
  assert.equal(manifest.milestone,'M-061');
  assert.equal(manifest.status,'inventory_only_no_live_gate_activation');
  assert.deepEqual([...manifest.sourceTables].sort(),[...SOURCE_TABLES].sort());
  assert.equal(manifest.surfaces.length,expected.size);
  assert.deepEqual(new Set(manifest.surfaces.map(x=>x.id)),expected);
  for(const record of manifest.surfaces){
    assert.ok(exists(record.api),'missing source adapter '+record.api);
    assert.ok(Array.isArray(record.routes)&&record.routes.length,record.id);
    assert.ok(['P0','P1'].includes(record.priority),record.id);
    assert.ok(record.scope&&record.risk?.length>25,record.id);
    const module=file(record.api);
    for(const token of record.writeTokens){
      assert.ok(module.includes(token),'source changed without inventory review: '
        +record.id+' '+record.api+' '+token);
    }
    for(const path of record.routes){
      assert.ok(exists(path),'writer route missing: '+path);
      assert.ok(file(path).includes("export default async function handler"),
        'route changed: '+path);
    }
    if(record.sql){
      assert.ok(exists(record.sql),record.id);
      const sql=file(record.sql).toLowerCase();
      for(const token of record.sqlTokens){
        assert.ok(sql.includes(token.toLowerCase()),
          'SQL mutation changed without M-061 review: '+record.id+' '+token);
      }
    }
  }
});

test('M-061 NEW direct PostgREST academic source writers must be inventoried',()=>{
  const paths=recurse('server/api/_lib').filter(p=>p.endsWith('.js'))
    .concat(['server/api/journals.js']);
  const allow=new Set(manifest.surfaces.map(x=>x.api));
  // Sheet sync only changes transport bookkeeping, not report content.
  const excludes=new Set(manifest.excluded.map(x=>x.path));
  const direct=/(?:students|teachers|subjects|student_academic_profiles|student_monthly_attitudes|counselor_reports|journals|journal_students)\?/;
  const writing=/method\s*:\s*['"](?:POST|PATCH|PUT|DELETE)['"]/;
  for(const path of paths){
    const source=file(path);
    if(!source.includes('supabaseRest')||!writing.test(source)||!direct.test(source))
      continue;
    assert.ok(allow.has(path)||excludes.has(path),
      'Unexpected ungated academic writer: '+path+'; update M-061 inventory');
  }
  for(const entry of manifest.excluded){
    assert.ok(exists(entry.path));
    assert.ok(entry.reason.length>30);
  }
});

test('M-061 SQL writer migrations are identified, including phantom journal replacement',()=>{
  const tracked=new Set(manifest.surfaces.filter(x=>x.sql).map(x=>x.sql));
  const migrations=recurse('supabase/migrations').filter(x=>x.endsWith('.sql'));
  const sourceMutation=/\b(?:insert\s+into|update|delete\s+from)\s+public\.(?:students|teachers|subjects|student_academic_profiles|student_monthly_attitudes|counselor_reports|journals|journal_students)\b/i;
  for(const path of migrations){
    if(sourceMutation.test(file(path))){
      assert.ok(tracked.has(path),
        'New untracked SQL writer to report source table: '+path);
    }
  }
  const update=file('supabase/migrations/20260810000300_update_journal_rpc.sql');
  assert.match(update,/delete from public\.journal_students/i);
  assert.match(update,/insert into public\.journal_students/i);
  assert.match(update,/update public\.journals/i);
  const record=manifest.surfaces.find(x=>x.id==='journal_replace');
  assert.equal(record.scope,'union_old_new_student_sets_and_old_new_months');
});

test('M-061 shared master edits and legacy counselor review are NOT mistaken for safe paths',()=>{
  for(const id of ['teacher_shared_master','subject_shared_master']){
    const entry=manifest.surfaces.find(x=>x.id===id);
    assert.match(entry.scope,/fanout_/);
    assert.equal(entry.priority,'P1');
  }
  const review=manifest.surfaces.find(x=>x.id==='counselor_legacy_review');
  assert.equal(review.priority,'P0');
  assert.ok(review.routes.includes(
    'server/api/admin/counselor-reports/[id]/review.js'));
  assert.match(file(review.routes[0]),/COUNSELOR_REVIEW_RETIRED/);
  assert.doesNotMatch(file(review.routes[0]),/reviewAdminCounselorReport\(req/);
  assert.match(file('server/api/counselor/reports.js'),/executeCounselorWriterM140/);
  assert.match(file('server/api/_lib/studentMonthlyPreview.js'),
    /status=in\.\(submitted,verified\)/);
  // Never reintroduce mandatory academic-admin approval in the parent report.
  assert.match(file('src/features/counselor/CounselorReportPage.jsx'),
    /Kirim Laporan/);
});

test('M-061 does not wire CI-only database gates or publish an internal report',()=>{
  for(const path of [...new Set(manifest.surfaces.flatMap(x=>[x.api,...x.routes]))]){
    assert.doesNotMatch(file(path),GATE,
      'experimental CI-only RPC must not enter active route: '+path);
  }
  const report=file('server/api/_lib/studentReportDraftArchives.js');
  assert.match(report,/assertPreviewSourcesUnchanged/);
  assert.match(report,/assertCounselorSourceMatchesPreview/);
  assert.doesNotMatch(report,/issuable:\s*true|finalized:\s*true/);
  const ci=file('.github/workflows/m061-writer-inventory.yml');
  assert.match(ci,/node --test tests\/m061-writer-surface-inventory\.test\.mjs/);
});
