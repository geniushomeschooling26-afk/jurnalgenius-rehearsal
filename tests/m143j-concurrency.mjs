// M-143D4B: actual interactive psql transactions. No sleep-based proof or test hooks in SQL pack.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {student,teacher,subject,staffId,counselorLogin,login} from './m143i-fullstack-data.mjs';
import {adminId as eAdmin,teacherId as eTeacher,login as eLogin,provider as eProvider} from './m143l-teacher-admin-data.mjs';
const pg=process.env.JG_M143_CONCURRENCY_CONTAINER;
assert.match(pg||'',/^jg-m143-upgrade-[a-f0-9]{10}$/);
for(const key of ['SUPABASE_URL','SUPABASE_SECRET_KEY','DATABASE_URL','PGHOST','PGPASSWORD','VERCEL_ENV'])assert.ok(!process.env[key],key);
const inspect=JSON.parse(execFileSync('docker',['inspect',pg],{encoding:'utf8',timeout:5000}))[0];
// Exact profile match, not an arbitrary allowed-image list. Preserve all isolation checks.
const dbProfile=process.env.JG_M144_PG17??'0';
assert.ok(dbProfile==='0'||dbProfile==='1','M144B1 invalid disposable profile');
assert.equal(inspect.Config.Image,dbProfile==='1'?'postgres:17':'postgres:16');assert.equal(inspect.HostConfig.AutoRemove,true);assert.deepEqual(inspect.HostConfig.PortBindings||{},{});assert.match(inspect.HostConfig.NetworkMode,/^jg-m143-net-[a-f0-9]{10}$/);
assert.equal(JSON.parse(execFileSync('docker',['network','inspect',inspect.HostConfig.NetworkMode],{encoding:'utf8',timeout:5000}))[0].Internal,true);
const args=['exec','-i',pg,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'];
const q=v=>v===null?'null':typeof v==='number'?String(v):"'"+String(v).replaceAll("'","''")+"'";
const json=v=>q(JSON.stringify(v))+'::jsonb';
const sql=s=>execFileSync('docker',[...args,'-c',s],{encoding:'utf8',timeout:20000}).trim();
const scalar=s=>sql('select '+s);
// Verify the actual connected server and migration session, not only the Docker tag.
assert.equal(scalar("current_setting('server_version_num')::int/10000"),dbProfile==='1'?'17':'16');
if(dbProfile==='1'){
 assert.equal(scalar("current_user='postgres' and session_user='postgres' and not rolsuper and rolcreaterole and rolcreatedb and rolbypassrls and current_setting('createrole_self_grant')='' from pg_roles where rolname=current_user"),'t','PG17 non-superuser migration context');
}
console.log('M-144B1 concurrency profile verified: '+(dbProfile==='1'?'pg17 non-superuser':'pg16'));
// psql -At emits native booleans as t/f and SQL NULL as an empty field.
const parse=s=>s==='t'?true:s==='f'?false:s===''?null:JSON.parse(s);
const sessions=new Set();
let serial=0,proofs=0;
class Session{
 constructor(role='service_role'){
  this.child=spawn('docker',args,{stdio:['pipe','pipe','pipe']});sessions.add(this);this.buf='';this.err='';this.lines=[];this.done=false;
  this.child.stdout.setEncoding('utf8');this.child.stderr.setEncoding('utf8');
  this.child.stdout.on('data',x=>{this.buf+=x;let n;while((n=this.buf.indexOf('\n'))>=0){this.lines.push(this.buf.slice(0,n));this.buf=this.buf.slice(n+1);}});
  this.child.stderr.on('data',x=>this.err+=x);this.child.on('exit',code=>{this.done=true;this.exitCode=code;});this.child.stdin.on('error',()=>{});
  this.role=role;
 }
 async command(s){
  const marker='M143J_END_'+(++serial),at=this.lines.length;
  this.child.stdin.write(s+';\n\\echo '+marker+'\n');
  const until=Date.now()+25000;
  while(Date.now()<until){const i=this.lines.indexOf(marker,at);if(i>=0)return this.lines.slice(at,i).filter(Boolean).join('\n');if(this.done)throw Error('psql exited '+this.exitCode+': '+this.err);await delay(15);}
  throw Error('psql command timeout: '+this.err);
 }
 async init(){this.pid=Number(await this.command("set statement_timeout='20s'; set lock_timeout='18s'; set application_name='m143d4b-"+(++serial)+"'; select pg_backend_pid()"));assert.ok(Number.isInteger(this.pid)&&this.pid>0);await this.command('begin isolation level read committed; set local role '+this.role);return this;}
 async end(commit=true){await this.command(commit?'commit':'rollback');this.child.stdin.end('\\q\n');sessions.delete(this);}
 async rpc(s){return parse(await this.command('select '+s));}
}
const open=async role=>new Session(role).init();
async function blocked(waiter,holder,pending,label){
 let settled=false;pending.then(()=>settled=true,()=>settled=true);
 const deadline=Date.now()+15000;
 while(Date.now()<deadline){if(settled)throw Error(label+' finished before actual lock was observed');
  const status=scalar("exists(select 1 from pg_stat_activity where pid="+waiter.pid+" and wait_event_type='Lock' and "+holder.pid+"=any(pg_blocking_pids(pid)))");
  if(status==='t'){proofs++;console.log('LOCK PASS '+label+' waiter='+waiter.pid+' blocker='+holder.pid);return;}await delay(40);
 }
 throw Error(label+' missing exact blocking PID');
}
const other='20000000-0000-4000-8000-000000001433';
const sessionDigest=label=>createHash('sha256').update('m143j-disposable-concurrency:'+label).digest('hex');
const month='2027-10-01',date='2027-10-07',d=sessionDigest('staff-a'),d2=sessionDigest('staff-b'),td=sessionDigest('teacher'),cd=sessionDigest('counselor'),expd=sessionDigest('expiring-counselor');
const assignment="teacher_id="+q(teacher)+" and student_id="+q(student)+" and subject_id="+q(subject)+" and report_month="+q(month);
const secondStaff="47000000-0000-4000-8000-000000001440", secondProvider="oidc:"+createHash("sha256").update("m143j-independent-staff-b").digest("hex");
const staffIssue=(x,actor=staffId,provider="oidc:"+"9".repeat(64))=>"public.m138_issue_staff_session("+q(x)+","+q(actor)+","+q(provider)+",'academic_admin')";
const teacherIssue=x=>"public.m143_teacher_session('issue',"+q(login)+",(public.m143_teacher_session('lookup',"+q(login)+",null,null)->>'passwordHash'),"+q(x)+")";
const counselorIssue=x=>"public.m141_session('issue',"+q(counselorLogin)+",(public.m141_session('lookup',"+q(counselorLogin)+",null,null)->>'passwordHash'),"+q(x)+")";
const arch=(action,request=null,digest=d,target=student)=>"public.m143_archive_access("+[q(digest),q(action),q(target),q(month),'null','null','null','null',q(request)].join(',')+")";
const write=(operation,payload,revision,request)=>"public.m143_teacher_write("+[q(td),q(operation),json(payload),revision,q(request),q(subject)].join(',')+")";
const counselor=(action,payload,request,digest=cd)=>"public.m140_guarded_counselor_write("+[q(digest),q(action),json(payload),q(request)].join(',')+")";
const profile=(v,name,request,digest=d)=>"public.m101_guarded_academic_write("+[q(digest),q(student),q('profile'),'null',v,json({nis:'143',className:'X',birthPlace:'',birthDate:null,program:'SMA',guardianName:name,guardianPhone:'',guardianAddress:'',registeredOn:null}),q(request)].join(',')+")";
const attitudes=(v,grade,request,digest=d)=>"public.m101_guarded_academic_write("+[q(digest),q(student),q('attitudes'),q(month),v,json({kerajinan:grade,kesopanan:'B',kedisiplinan:'A',tanggungJawab:'B',toleransi:'A',komunikasi:'B'}),q(request)].join(',')+")";
const lesson={sessionKey:'m143j-concurrent',tanggal:date,materiPelajaran:'M143J first journal',siswa:[{id:'M143-S',kategori:'SMA',status:'Hadir',nilai:'92',catatanAkademis:'Concurrent note',catatanSikap:'Concurrent attitude'}]};
const replace={...lesson,originalSessionKey:lesson.sessionKey,materiPelajaran:'M143J updated journal'};
const ok=x=>{assert.equal(x.success,true,JSON.stringify(x));return x;};
const deny=(x,code)=>assert.equal(x.code,code,JSON.stringify(x));
const gate=()=>Number(scalar("revision from public.m059_student_write_gates where student_id="+q(student)));
const auditCount=()=>Number(scalar("count(*) from public.m101_academic_write_audits where request_id like 'm143j-%'"));
const call=x=>parse(sql('set role service_role; select '+x));
try{
 sql("begin; insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values ("+[q(secondStaff),q(secondProvider),q("academic_admin"),"true"].join(",")+"); insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values ("+[q(secondStaff),q(student),q("manage")].join(",")+"); insert into public.m049_staff_student_scopes(staff_id,student_id,grant_kind) values ("+[q(staffId),q(other),q('manage')].join(',')+"); insert into m143_teacher_private.assignments(teacher_id,student_id,subject_id,report_month,enabled) values ("+[q(teacher),q(student),q(subject),q(month),'true'].join(',')+"); insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values ("+[q(teacher),q(student),q(month),'true'].join(',')+"); update m140_counselor_private.control set writes_open=true where singleton; commit;");
 assert.equal(call(staffIssue(d)),true,'fresh staff A session issuance');assert.equal(call(staffIssue(d2,secondStaff,secondProvider)),true,'fresh staff B session issuance');assert.equal(call(teacherIssue(td)).issued,true);assert.equal(call(counselorIssue(cd)).issued,true);assert.equal(call(counselorIssue(expd)).issued,true);
 // 1. Actual journal transaction holds student gate; archive must wait and see committed source.
 let a=await open(),b=await open();let j=ok(await a.rpc(write('create',lesson,0,'m143j-journal-create')));
 let pending=b.rpc(arch('create','m143j-archive-journal'));await blocked(b,a,pending,'journal -> archive');await a.end();let archive=ok(await pending).archive;await b.end();
 assert.equal(scalar("snapshot_data#>>'{activities,0,material}' from public.student_report_draft_archives where id="+q(archive.id)),lesson.materiPelajaran);
 // 2. Archive holds shared student gate. A replacement must wait; old archive remains unchanged.
 a=await open();b=await open();let prior=ok(await a.rpc(arch('create','m143j-archive-before-edit'))).archive;assert.equal(prior.id,archive.id);
 pending=b.rpc(write('replace',replace,0,'m143j-journal-replace'));await blocked(b,a,pending,'archive -> journal replace');await a.end();assert.equal(ok(await pending).revision,1);await b.end();
 assert.equal(scalar("snapshot_hash from public.student_report_draft_archives where id="+q(archive.id)),archive.hash);
 assert.equal(ok(call(arch('preview'))).preview.activities[0].material,replace.materiPelajaran);
 // 3. Profile actual writer, followed by archive; unrelated student preview must not wait.
 let version=Number(scalar("version from public.student_academic_profiles where student_id="+q(student)));
 a=await open();b=await open();ok(await a.rpc(profile(version,'M143J committed guardian','m143j-profile')));
 pending=b.rpc(arch('create','m143j-archive-profile'));await blocked(b,a,pending,'profile -> archive');
 const independent=await open();await independent.command("set local statement_timeout='3s'");assert.equal(ok(await independent.rpc(arch('preview',null,d,other))).preview.student.id,other);await independent.end();console.log('INDEPENDENT STUDENT PASS while primary student gate locked');
 await a.end();let profileArchive=ok(await pending).archive;await b.end();
 assert.equal(scalar("snapshot_data#>>'{profile,guardianName}' from public.student_report_draft_archives where id="+q(profileArchive.id)),'M143J committed guardian');
 // 4. Counselor draft excluded, actual submit then archive waits and includes submitted version.
 let c=ok(call(counselor('create',{studentId:student,month,behaviorDescription:'M143J submitted note',followUpPlan:'M143J plan'},'m143j-counselor-create'))).data;
 assert.equal(ok(call(arch('preview'))).preview.counselor,null);
 a=await open();b=await open();ok(await a.rpc(counselor('submit',{reportId:c.id,expectedVersion:1},'m143j-counselor-submit')));
 pending=b.rpc(arch('create','m143j-archive-counselor'));await blocked(b,a,pending,'counselor submit -> archive');await a.end();const ca=ok(await pending).archive;await b.end();
 assert.equal(scalar("snapshot_data#>>'{counselor,status}' from public.student_report_draft_archives where id="+q(ca.id)),'submitted');
 // 5. Two staff sessions same CAS version, winner commits and loser sees conflict.
 let g=gate(),n=auditCount();a=await open();b=await open();ok(await a.rpc(attitudes(0,'A','m143j-cas-winner',d)));
 pending=b.rpc(attitudes(0,'B','m143j-cas-loser',d2));await blocked(b,a,pending,'academic CAS winner -> loser');await a.end();deny(await pending,'VERSION_CONFLICT');await b.end();assert.equal(gate(),g+1);assert.equal(auditCount(),n+1);
 assert.equal(ok(call(arch('preview'))).preview.attitudes.kerajinan,'A');
 assert.equal(scalar("actor_id from public.m101_academic_write_audits where request_id='m143j-cas-winner'"),staffId);assert.equal(scalar("count(*) from public.m101_academic_write_audits where actor_id="+q(secondStaff)+" and request_id='m143j-cas-loser'"),'0');
 // 6. Rollback after actual late audit violation: the waiting archive must see the old committed state.
 g=gate();n=auditCount();a=await open();b=await open();
 await a.command('savepoint late_audit');let error=await a.command("do $m143j_audit$ declare constraint_hit text; begin perform "+attitudes(1,'D','m143j-cas-winner')+"; raise exception 'M143J_EXPECTED_UNIQUE'; exception when unique_violation then get stacked diagnostics constraint_hit=CONSTRAINT_NAME; if constraint_hit<>'m101_academic_write_audits_pkey' then raise; end if; end; $m143j_audit$");assert.equal(error,'');
 const unchanged=ok(await a.rpc("public.m143_academic_read("+[q(d),q(student),q('attitudes'),q(month)].join(',')+")"));assert.equal(unchanged.record.version,1);assert.equal(unchanged.record.kerajinan,'A');assert.equal(unchanged.gateRevision,g);
 // The failed subtransaction rolls back its mutation. A second actual write holds the gate until outer transaction rollback.
 ok(await a.rpc(attitudes(1,'D','m143j-rolled-back')));
 pending=b.rpc(arch('create','m143j-archive-rollback'));await blocked(b,a,pending,'rolled back writer -> archive');await a.end(false);let rb=ok(await pending).archive;await b.end();
 assert.equal(gate(),g);assert.equal(auditCount(),n);assert.equal(scalar("snapshot_data#>>'{attitudes,kerajinan}' from public.student_report_draft_archives where id="+q(rb.id)),'A');
 // 7. Revocation first: writer blocks on exact assignment and must deny, with no audit/gate changes.
 g=gate();a=await open('postgres');b=await open();await a.command('update m143_teacher_private.assignments set enabled=false where '+assignment);
 pending=b.rpc(write('replace',{...replace,materiPelajaran:'Denied revision'},1,'m143j-denied-grant'));await blocked(b,a,pending,'assignment revoke -> teacher');await a.end();deny(await pending,'TEACHER_SCOPE_DENIED');await b.end();assert.equal(gate(),g);
 sql('update m143_teacher_private.assignments set enabled=true where '+assignment);
 // 8. Writer first: revoke waits for writer commit; subsequent replay denied.
 a=await open();b=await open('postgres');ok(await a.rpc(write('replace',{...replace,materiPelajaran:'Admitted before revoke'},1,'m143j-admitted')));
 pending=b.command('update m143_teacher_private.assignments set enabled=false where '+assignment);await blocked(b,a,pending,'teacher -> assignment revoke');await a.end();await pending;await b.end();
 deny(call(write('replace',replace,2,'m143j-replay-grant')),'TEACHER_SCOPE_DENIED');
 // 9. Archive first: session revoke must wait for the admitted create; replay after revocation denied.
 a=await open();b=await open();ok(await a.rpc(arch('create','m143j-archive-admitted',d2)));
 pending=b.rpc("public.m138_revoke_staff_session("+q(d2)+")");await blocked(b,a,pending,'archive -> staff revoke');await a.end();assert.equal(await pending,true);await b.end();deny(call(arch('preview',null,d2)),'STAFF_SCOPE_DENIED');
 // 10. Staff revoke first: archive must wait and deny, no receipt.
 a=await open();b=await open();assert.equal(await a.rpc("public.m138_revoke_staff_session("+q(d)+")"),true);
 pending=b.rpc(arch('create','m143j-denied-archive'));await blocked(b,a,pending,'staff revoke -> archive');await a.end();deny(await pending,'STAFF_SCOPE_DENIED');await b.end();
 assert.equal(scalar("count(*) from m042_audit_prototype.academic_action_events where request_id='m143j-denied-archive'"),'0');
 // 11. Session expires while counselor writer waits for the actual student gate.
 const expiryMonth='2027-11-01';g=gate();
 sql("insert into m140_counselor_private.grants(teacher_id,student_id,report_month,enabled) values ("+[q(teacher),q(student),q(expiryMonth),'true'].join(',')+")");
 a=await open('postgres');b=await open();await a.command("select revision from public.m059_student_write_gates where student_id="+q(student)+" for share");
 sql("update m140_counselor_private.sessions set expires_at=clock_timestamp()+interval '5 seconds' where digest="+q(expd));
 pending=b.rpc(counselor('create',{studentId:student,month:expiryMonth,behaviorDescription:'Expired',followUpPlan:'Expired'},'m143j-expired',expd));await blocked(b,a,pending,'counselor expiry while gate held');
 const until=Date.now()+10000;while(scalar("expires_at<=clock_timestamp() from m140_counselor_private.sessions where digest="+q(expd))!=='t'){assert.ok(Date.now()<until,'expiry deadline');await delay(30);}
 await a.end();deny(await pending,'COUNSELOR_SCOPE_DENIED');await b.end();assert.equal(scalar("count(*) from public.counselor_reports where student_id="+q(student)+" and report_month="+q(expiryMonth)),'0');
 assert.equal(gate(),g);assert.equal(scalar("count(*) from public.m140_counselor_write_audits where request_id='m143j-expired'"),'0');
 assert.equal(call("public.m143_teacher_session('revoke',null,null,"+q(td)+")").revoked,true);assert.equal(call("public.m141_session('revoke',null,null,"+q(cd)+")").revoked,true);
 assert.equal(proofs,11);console.log('M-143D4B CONCURRENCY PASS: '+proofs+' exact blocking relationships, source/archives, CAS, rollback, revocation and expiry');
 // E2 admin RPC concurrency uses a separate browser-provisioned teacher and operator.
 // Browser observer has already verified the original six audit rows and revoked sessions.
 const ed=sessionDigest('teacher-admin-operator'),et=sessionDigest('teacher-admin-old'),et2=sessionDigest('teacher-admin-new');
 const em='2028-02-01',edate='2028-02-05';
 const manage=(action,{enabled=null,expected=null,request=null,hash=null,grant=false}={})=>"public.m143_teacher_admin("+[q(ed),q(action),q(eTeacher),q(grant?student:null),q(grant?subject:null),q(grant?em:null),'null',q(hash),enabled===null?'null':String(enabled),q(expected),q(request)].join(',')+")";
 const issueTeacher=(digest,hash=null)=>"public.m143_teacher_session('issue',"+q(eLogin)+","+(hash?q(hash):"(public.m143_teacher_session('lookup',"+q(eLogin)+",null,null)->>'passwordHash')")+","+q(digest)+")";
 const ew=(digest,op,payload,rev,request)=>"public.m143_teacher_write("+[q(digest),q(op),json(payload),rev,q(request),q(subject)].join(',')+")";
 const ej={...lesson,sessionKey:'m143l-admin-race',tanggal:edate,materiPelajaran:'E2 admitted teacher journal'};
 const er={...ej,originalSessionKey:ej.sessionKey,materiPelajaran:'E2 updated teacher journal'};
 const ah='scrypt-v1:16384:8:1:'+'C'.repeat(22)+':'+'D'.repeat(86),ah2='scrypt-v1:16384:8:1:'+'E'.repeat(22)+':'+'F'.repeat(86);
 sql("update m143_teacher_admin_private.control set enabled=true where singleton");
 assert.equal(call(staffIssue(ed,eAdmin,eProvider)),true);assert.equal(call(issueTeacher(et)).issued,true);
 ok(call(manage('assignment',{grant:true,enabled:true,expected:-1,request:'m143l-race-grant'})));
 // Writer wins assignment race: actual admin revoke must wait for existing writer.
 a=await open();b=await open();ok(await a.rpc(ew(et,'create',ej,0,'m143l-race-create')));
 pending=b.rpc(manage('assignment',{grant:true,enabled:false,expected:0,request:'m143l-race-revoke'}));await blocked(b,a,pending,'teacher -> admin assignment revoke');await a.end();assert.equal(ok(await pending).revision,1);await b.end();
 deny(call(ew(et,'replace',er,0,'m143l-race-denied')),'TEACHER_SCOPE_DENIED');
 ok(call(manage('assignment',{grant:true,enabled:true,expected:1,request:'m143l-race-regrant'})));
 // Admin revoke wins: the actual teacher writer waits and is denied after commit.
 g=gate();a=await open();b=await open();ok(await a.rpc(manage('assignment',{grant:true,enabled:false,expected:2,request:'m143l-race-revoke-first'})));
 pending=b.rpc(ew(et,'replace',er,0,'m143l-race-denied-first'));await blocked(b,a,pending,'admin assignment revoke -> teacher');await a.end();deny(await pending,'TEACHER_SCOPE_DENIED');await b.end();assert.equal(gate(),g);
 ok(call(manage('assignment',{grant:true,enabled:true,expected:3,request:'m143l-race-regrant2'})));
 // Writer wins reset race: admin trigger must wait on the teacher session, then revoke it atomically.
 a=await open();b=await open();assert.equal(ok(await a.rpc(ew(et,'replace',er,0,'m143l-race-replace'))).revision,1);
 pending=b.rpc(manage('reset',{hash:ah,expected:3,request:'m143l-race-reset'}));await blocked(b,a,pending,'teacher -> admin reset');await a.end();const resetResult=ok(await pending);assert.equal(resetResult.enabled,false);assert.equal(resetResult.revision,4);await b.end();
 deny(call(ew(et,'replace',er,1,'m143l-race-old-session')),'TEACHER_SCOPE_DENIED');
 assert.equal(call("public.m143_teacher_session('lookup',"+q(eLogin)+",null,null)"),null);
 ok(call(manage('status',{enabled:true,expected:4,request:'m143l-race-enable'})));assert.equal(call(issueTeacher(et2,ah)).issued,true);
 // Reset wins: actual writer must wait on session row, then deny without changing gate or journal.
 g=gate();a=await open();b=await open();ok(await a.rpc(manage('reset',{hash:ah2,expected:5,request:'m143l-race-reset-first'})));
 pending=b.rpc(ew(et2,'replace',{...er,materiPelajaran:'Must not commit'},1,'m143l-race-reset-denied'));await blocked(b,a,pending,'admin reset -> teacher');await a.end();deny(await pending,'TEACHER_SCOPE_DENIED');await b.end();
 assert.equal(gate(),g);assert.equal(scalar("material from public.journals where session_key="+q(ej.sessionKey)),er.materiPelajaran);
 assert.equal(scalar("count(*) from public.m143_teacher_admin_audits where teacher_id="+q(eTeacher)+" and request_id like 'm143l-race-%'"),'8');
 assert.equal(scalar("count(*) from public.m143_teacher_journal_audits where actor_teacher_id="+q(eTeacher)+" and request_id like 'm143l-race-%'"),'2');
 assert.equal(scalar("count(*) from m143_teacher_private.sessions where teacher_id="+q(eTeacher)+" and revoked_at is null"),'0');
 assert.equal(call("public.m138_revoke_staff_session("+q(ed)+")"),true);
 sql("update m143_teacher_admin_private.control set enabled=false where singleton");
 assert.equal(proofs,15);console.log('M-143E2 ADMIN CONCURRENCY PASS: 4 exact wrapper lock relationships, reset/assignment both orders');
 {
 // E3B1: actual SKIP LOCKED queue claims, rollback and revocation lock.
 const wa=sessionDigest('sheet-worker-a'),wb=sessionDigest('sheet-worker-b');
 sql("insert into m143_sheet_private.workers(digest,enabled,expires_at) values ("+q(wa)+",true,clock_timestamp()+interval '1 hour'),("+q(wb)+",true,clock_timestamp()+interval '1 hour'); update m143_sheet_private.control set enabled=true where singleton");
 const ja=scalar("id from public.journals where session_key="+q(ej.sessionKey)),jb=scalar("id from public.journals where session_key="+q(lesson.sessionKey));
 const claim=(w,j)=>"public.m143_sheet_worker("+[q(w),q('claim'),q(j),'null','null','null','null','null','null'].join(',')+")";
 a=await open();b=await open();const first=ok(await a.rpc(claim(wa,ja))).job;assert.ok(first?.id);
 assert.equal(ok(await b.rpc(claim(wb,ja))).job,null);const independent=ok(await b.rpc(claim(wb,jb))).job;assert.ok(independent?.id);assert.notEqual(first.id,independent.id);
 await b.end(false);await a.end(false);const reclaimed=ok(call(claim(wb,ja))).job;assert.equal(reclaimed.id,first.id);assert.equal(reclaimed.attempt,first.attempt);assert.notEqual(reclaimed.lease,first.lease);
 a=await open('postgres');b=await open();await a.command("update m143_sheet_private.workers set enabled=false where digest="+q(wa));
 pending=b.rpc(claim(wa,jb));await blocked(b,a,pending,'sheet worker revoke -> claim');await a.end();deny(await pending,'SHEET_WORKER_DENIED');await b.end();
 sql("update m143_sheet_private.workers set enabled=false; update m143_sheet_private.control set enabled=false where singleton");
 assert.equal(proofs,16);console.log('M-143E3B1 CONCURRENCY PASS: SKIP LOCKED same job, independent job, claim rollback, actual worker revocation lock');
 // E3B3: allocator row serialization, rollback and exhausted capacity.
 const w3=sessionDigest('sheet-slot-worker-a'),w4=sessionDigest('sheet-slot-worker-b');
 sql("insert into m143_sheet_private.workers(digest,enabled,expires_at) values ("+q(w3)+",true,clock_timestamp()+interval '1 hour'),("+q(w4)+",true,clock_timestamp()+interval '1 hour'); update m143_sheet_private.control set enabled=true where singleton; update m143_sheet_private.outbox set lease_until=clock_timestamp()-interval '1 second' where id="+q(reclaimed.id));
 const x=ok(call(claim(w3,ja))).job,y=ok(call(claim(w4,jb))).job;
 const reserve=(w,j)=>"public.m143_sheet_reserve("+[q(w),q(j.journalId),q(j.id),q(j.lease),j.revision,q(j.digest)].join(',')+")";
 deny(call(reserve(w3,x)),'SHEET_DESTINATION_UNCONFIGURED');
 sql("insert into m143_sheet_private.destination(singleton,spreadsheet_id,sheet_id) values(true,'synthetic-only-sheet-000000000001',123456)");
 a=await open();b=await open();assert.equal(ok(await a.rpc(reserve(w3,x))).slot,0);
 pending=b.rpc(reserve(w4,y));await blocked(b,a,pending,'sheet slot allocator -> concurrent reservation');await a.end(false);
 const allocated=ok(await pending);assert.equal(allocated.slot,0);await b.end();
 const allocated2=ok(call(reserve(w3,x)));assert.equal(allocated2.slot,1);assert.deepEqual(call(reserve(w3,x)),allocated2);
 assert.equal(scalar("count(*) from m143_sheet_private.reservations"),'2');assert.equal(scalar("next_slot from m143_sheet_private.destination where singleton"),'2');
 // Exhaustion is fail-closed; existing reservations still return unchanged.
 a=await open('postgres');await a.command("update m143_sheet_private.destination set next_slot=500 where singleton");await a.command("set local role service_role");
 assert.deepEqual(await a.rpc(reserve(w3,x)),allocated2);
 const extra=ok(await a.rpc(claim(w3,null))).job;
 assert.ok(extra?.id&&extra.id!==x.id&&extra.id!==y.id);
 deny(await a.rpc(reserve(w3,extra)),'SHEET_DESTINATION_FULL');await a.end(false);
 assert.equal(scalar("next_slot from m143_sheet_private.destination where singleton"),'2');
 sql("update m143_sheet_private.workers set enabled=false; update m143_sheet_private.control set enabled=false where singleton");
 assert.equal(proofs,17);console.log('M-143E3B3 CONCURRENCY PASS: actual allocator lock, rollback without slot leak, distinct destinations and capacity fence');

 }


}finally{
 for(const s of sessions){s.child.stdin.destroy();s.child.kill();} 
}
