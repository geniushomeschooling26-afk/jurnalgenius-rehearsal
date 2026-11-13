import {execFileSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),sql=read('db/rehearsal/m143/008-sheet-outbox.sql');
test('E3B1 both guarded journal audits atomically enqueue immutable revision projection, no historical backfill',()=>{
 assert.match(sql,/unique\(journal_id,source_revision\)/);assert.match(sql,/sha256\(convert_to\(payload_text,'UTF8'\)\)/);
 assert.match(sql,/after insert on public\.m104_journal_write_audits/);assert.match(sql,/after insert on public\.m143_teacher_journal_audits/);assert.equal((sql.match(/enable always trigger m143_sheet_enqueue/g)||[]).length,2);
 assert.match(sql,/current_revision<>new\.revision_after/);assert.match(sql,/order by s\.id/);assert.doesNotMatch(sql,/pg_sleep|p_hold_ms|insert into m143_sheet_private\.workers|update public\.journals/i);
 assert.match(sql,/control values\(true,false\)/);
});
test('E3B1 separate worker credential, lease, revision fence and bounded retry without source privileges',()=>{
 assert.match(sql,/for update of o skip locked/);assert.match(sql,/newer\.source_revision>o\.source_revision/);assert.match(sql,/newer\.source_revision>j\.source_revision/);
 assert.match(sql,/j\.lease_worker is distinct from w/);assert.match(sql,/j\.lease_token is distinct from p_lease/);assert.match(sql,/j\.lease_until<=now_at/);assert.match(sql,/p_receipt is distinct from p_job/);assert.match(sql,/j\.digest<>p_payload_digest/);assert.match(sql,/least\(300,5\*least\(j\.attempts,60\)\)/);
 assert.doesNotMatch(sql,/grant (?:select|update).*public\.(?:journals|journal_students|student_report_draft_archives).*to m143_sheet_worker_owner/);
 assert.match(read('tests/m143j-concurrency.mjs'),/sheet worker revoke -> claim/);assert.match(read('scripts/m143-clean-rehearsal.sh'),/m143n-clean-runtime\.sql/);
});

test('E3B1 concurrency harness is syntactically valid before Docker runtime',()=>{execFileSync(process.execPath,['--check',new URL('./m143j-concurrency.mjs',import.meta.url).pathname],{stdio:'pipe'});});
