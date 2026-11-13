import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {makeAcademicObjectScopeStore} from '../server/api/_lib/staffAcademicObjectScope.js';

// Never point concurrency tests to any school database or non-local API.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M050_ONLY_EPHEMERAL_CI_POSTGRES');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const seconds=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({
  role:'service_role',iat:seconds,exp:seconds+1800,
});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
async function rest(path,opts={}){
  return fetch(base+'/'+path,{
    ...opts,redirect:'manual',
    headers:{...opts.headers,Authorization:'Bearer '+jwt},
  });
}
const sessions=makeStaffSessionStore({rest});
const scoped=makeAcademicObjectScopeStore({rest});
const digest=()=>crypto.randomBytes(32).toString('hex');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ADMIN='47000000-0000-4000-8000-000000000001';
const AUDITOR='47000000-0000-4000-8000-000000000002';
async function requestRows(id){
  const r=await rest('m050_synthetic_save_requests?request_id=eq.'+encodeURIComponent(id)
    +'&select=request_id,result_revision');
  assert.equal(r.status,200);
  return r.json();
}

// Hold the transaction that revokes the session or grant open until the
// competing HTTP writer has started. PostgreSQL FOR SHARE must block/recheck.
async function holdPendingMutation(sql){
  const proc=spawn('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],
    {env:process.env,stdio:['pipe','pipe','pipe']});
  let output='',stderr='',resolved=false;
  proc.stdout.on('data',c=>{output+=c.toString();});
  proc.stderr.on('data',c=>{stderr+=c.toString();});
  proc.stdin.write('BEGIN;\n'+sql+";\nSELECT 'M050_LOCK_READY';\n");
  await new Promise((resolve,reject)=>{
    let cleanup=()=>{};
    const poll=setInterval(()=>{
      if(output.includes('M050_LOCK_READY')){
        resolved=true;cleanup();resolve();
      }
    },15);
    const timer=setTimeout(()=>{
      cleanup();reject(Error('M050_LOCK_NOT_READY: '+stderr.slice(-700)));
    },12000);
    const failed=code=>{
      if(!resolved){cleanup();reject(Error('M050_SQL_SESSION_EXIT_'+code+': '+stderr.slice(-700)));}
    };
    cleanup=()=>{
      clearInterval(poll);clearTimeout(timer);proc.off('exit',failed);
    };
    proc.on('exit',failed);
  });
  return {
    async release(){
      proc.stdin.end('COMMIT;\n');
      const code=await new Promise(resolve=>proc.once('exit',resolve));
      assert.equal(code,0,stderr);
    },
    async abort(){
      proc.stdin.end('ROLLBACK;\n');
      const code=await new Promise(resolve=>proc.once('exit',resolve));
      assert.equal(code,0,stderr);
    },
  };
}
async function ensureRequestWaits(task){
  // Explicitly assert the racing RPC is waiting behind a SQL row lock.
  const settled=await Promise.race([
    task.then(()=>true,()=>true),
    new Promise(resolve=>setTimeout(()=>resolve(false),200)),
  ]);
  assert.equal(settled,false,'RPC bypassed the locked authorization row');
}

test('M-050 real concurrent requests are exactly-once and require expected note revision',async()=>{
  const admin=digest(),auditor=digest();
  assert.equal(await sessions.issue(admin,ADMIN),true);
  assert.equal(await sessions.issue(auditor,AUDITOR),true);
  const initial=await scoped.readNote(admin,A);
  assert.equal(initial.revision,1,'synthetic note fixture must be isolated');

  const same=await Promise.all(Array.from({length:12},
    ()=>scoped.saveNoteOnce(admin,A,'m050-concurrent-duplicate',1,'M050_FIRST_ONCE')));
  assert.equal(same.filter(v=>v?.status==='created').length,1);
  assert.equal(same.filter(v=>v?.status==='reused').length,11);
  assert.ok(same.every(x=>x?.revision===2));
  assert.equal((await scoped.readNote(admin,A)).revision,2);
  assert.equal((await requestRows('m050-concurrent-duplicate')).length,1);

  await assert.rejects(scoped.saveNoteOnce(admin,A,
    'm050-concurrent-duplicate',1,'M050_DIFFERENT_NOTE'),
    /M049_OBJECT_SCOPE_UNAVAILABLE/);
  assert.deepEqual(await scoped.saveNoteOnce(admin,B,
    'm050-forbidden-student',1,'M050_DENIED'),null);
  assert.deepEqual(await scoped.saveNoteOnce(auditor,B,
    'm050-forbidden-auditor',1,'M050_DENIED'),null);

  const others=await Promise.allSettled(Array.from({length:8},
    (_,i)=>scoped.saveNoteOnce(admin,A,'m050-cas-'+i,2,'M050_WRITER_'+i)));
  const winners=others.filter(v=>v.status==='fulfilled'&&v.value?.status==='created');
  assert.equal(winners.length,1,'exactly one new request may win revision=2');
  assert.equal(others.filter(v=>v.status==='rejected').length,7);
  assert.equal((await scoped.readNote(admin,A)).revision,3);
  const rows=await rest('m050_synthetic_save_requests?request_id=like.m050-cas-*'
    +'&select=request_id,result_revision');
  assert.equal(rows.status,200);
  assert.equal((await rows.json()).length,1,'loser request claims must roll back');
  assert.equal(await sessions.revoke(auditor),true);

  // A later request with an obsolete revision cannot overwrite new data.
  await assert.rejects(scoped.saveNoteOnce(admin,A,
    'm050-stale-after-race',2,'M050_OBSOLETE'),/M049_OBJECT_SCOPE_UNAVAILABLE/);
  assert.equal((await requestRows('m050-stale-after-race')).length,0);

  // Session is revoked in a separate, deliberately uncommitted transaction.
  // The in-flight write must wait for its row lock then fail closed.
  const blocker=await holdPendingMutation(
    "UPDATE public.m047_staff_sessions SET revoked_at=clock_timestamp() "
      +"WHERE session_digest='"+admin+"'");
  const racing=scoped.saveNoteOnce(admin,A,'m050-session-revocation-race',
    3,'M050_MUST_NOT_COMMIT');
  try{await ensureRequestWaits(racing);}
  finally{await blocker.release();}
  assert.equal(await racing,null);
  assert.equal((await requestRows('m050-session-revocation-race')).length,0);
  assert.equal(await scoped.authorize(admin,'student',A,'read'),false);
  assert.equal(await scoped.saveNoteOnce(admin,A,
    'm050-concurrent-duplicate',1,'M050_FIRST_ONCE'),null,
    'replay after logout must not reveal stored response');

  // Re-enroll with a fresh test-only session, then revoke this student's
  // manage grant while a second save is waiting in the DB.
  const active=digest();
  assert.equal(await sessions.issue(active,ADMIN),true);
  const grantBlocker=await holdPendingMutation(
    "UPDATE public.m049_staff_student_scopes SET grant_kind='read' "
      +"WHERE staff_id='"+ADMIN+"' AND student_id='"+A+"'");
  const deniedRace=scoped.saveNoteOnce(active,A,'m050-grant-revocation-race',
    3,'M050_MUST_NOT_WRITE_AFTER_GRANT_REVOKED');
  try{await ensureRequestWaits(deniedRace);}
  finally{await grantBlocker.release();}
  assert.equal(await deniedRace,null);
  assert.equal((await requestRows('m050-grant-revocation-race')).length,0);
  assert.equal(await scoped.authorize(active,'student',A,'write'),false);
  assert.equal((await scoped.readNote(active,A)).revision,3);
  assert.equal(await sessions.revoke(active),true);
});
