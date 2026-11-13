import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';

// Only run against ephemeral postgres service + local PostgREST.
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const secret=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||secret.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M062_EPHEMERAL_POSTGRES_ONLY');
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=encode({alg:'HS256',typ:'JWT'})+'.'
  +encode({role:'service_role',iat:now,exp:now+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const MONTH='2026-11-01';
const validGrades={kerajinan:'A',kesopanan:'B',kedisiplinan:'C',
  tanggungJawab:'A',toleransi:'B',komunikasi:'A'};
function profile(guardianName){
  return {nis:'M062_FAKE',className:'5',birthPlace:'Bekasi',
    birthDate:'2014-03-02',program:'Reguler',guardianName,
    guardianPhone:'000000',guardianAddress:'ALAMAT_FIKTIF',
    registeredOn:'2026-02-01'};
}
async function request(path,options={}){
  const r=await fetch(base+'/'+path,{
    ...options,redirect:'manual',
    headers:{Authorization:'Bearer '+token,...options.headers},
  });
  const body=await r.json().catch(()=>null);
  return {status:r.status,body};
}
async function rpc(kind,student,expectedVersion,data,month=null){
  const r=await request('rpc/m062_save_academic_with_student_gate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_student_id:student,p_kind:kind,p_month:month,
      p_expected_version:expectedVersion,p_data:data}),
  });
  assert.equal(r.status,200,JSON.stringify(r));
  return r.body;
}
async function rows(path){
  const r=await request(path);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
}
async function version(path){
  const r=await rows(path);
  assert.ok(r.length<=1);
  return r[0]?.version??0;
}
async function gate(id){
  const r=await rows('m059_student_write_gates?student_id=eq.'+id
    +'&select=revision');
  return r[0]?.revision??0;
}
test('M-062 12 concurrent CAS profile saves -> one writer, 11 conflicts, one gate revision',async()=>{
  const old=await version('student_academic_profiles?student_id=eq.'+A
    +'&select=version');
  const before=await gate(A);
  const results=await Promise.all(Array.from({length:12},(_,i)=>
    rpc('profile',A,old,profile('M062_FAKE_GUARDIAN_'+i))));
  assert.equal(results.filter(r=>r.success===true).length,1);
  assert.equal(results.filter(r=>r.success===false
    &&r.code==='VERSION_CONFLICT').length,11);
  assert.equal(await version('student_academic_profiles?student_id=eq.'+A
    +'&select=version'),old+1);
  assert.equal(await gate(A),before+1);
  const visible=await rows('student_academic_profiles?student_id=eq.'+A
    +'&select=guardian_name,version');
  assert.match(visible[0].guardian_name,/^M062_FAKE_GUARDIAN_\d+$/);
  assert.ok(!JSON.stringify(results).includes('M062_FAKE_GUARDIAN_'),
    'RPC returns only status, version and gate revision, never guardian PII');
});
test('M-062 monthly attitudes CAS and malformed input keep gate stable',async()=>{
  const old=await version('student_monthly_attitudes?student_id=eq.'+A
    +'&report_month=eq.'+MONTH+'&select=version');
  const before=await gate(A);
  const results=await Promise.all(Array.from({length:9},(_,i)=>rpc(
    'attitudes',A,old,{...validGrades,komunikasi:i%2?'A':'B'},MONTH)));
  assert.equal(results.filter(r=>r.success).length,1);
  assert.equal(results.filter(r=>r.code==='VERSION_CONFLICT').length,8);
  assert.equal(await gate(A),before+1);
  const latest=await version('student_monthly_attitudes?student_id=eq.'+A
    +'&report_month=eq.'+MONTH+'&select=version');
  assert.equal(latest,old+1);
  assert.equal((await rpc('attitudes',A,latest,
    {...validGrades,kerajinan:'Z'},MONTH)).code,'INVALID_GRADE');
  assert.equal((await rpc('profile',A,latest,profile('Invalid Month'),MONTH))
    .code,'INVALID_INPUT');
  assert.equal(await gate(A),before+1);
  assert.equal(await version('student_monthly_attitudes?student_id=eq.'+A
    +'&report_month=eq.'+MONTH+'&select=version'),latest);
});
test('M-062 committed gate on student A does not delay student B profile CAS',async()=>{
  const aVersion=await version('student_academic_profiles?student_id=eq.'+A
    +'&select=version');
  const bVersion=await version('student_academic_profiles?student_id=eq.'+B
    +'&select=version');
  const aBefore=await gate(A),bBefore=await gate(B);
  const proc=spawn('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],{
    env:process.env,stdio:['pipe','pipe','pipe'],
  });
  let output='',error='',released=false;
  proc.stdout.on('data',x=>{output+=x;});
  proc.stderr.on('data',x=>{error+=x;});
  const release=async()=>{
    if(!released){
      released=true;
      if(!proc.stdin.destroyed)proc.stdin.end('COMMIT;\n');
    }
    if(proc.exitCode===null)await new Promise(resolve=>proc.once('exit',resolve));
  };
  proc.stdin.write('BEGIN;\n'
    +"SELECT public.m059_take_student_gate('"+A+"');\n"
    +"SELECT 'M062_LOCK_HELD';\n");
  try{
    for(let i=0;i<100&&!output.includes('M062_LOCK_HELD');i++)
      await new Promise(resolve=>setTimeout(resolve,20));
    assert.ok(output.includes('M062_LOCK_HELD'),'psql failed to hold gate '+error);

    let finishedA=false;
    const blockedA=rpc('profile',A,aVersion,profile('M062_A_AFTER_LOCK'))
      .then(value=>{finishedA=true;return value;});
    const openB=await rpc('profile',B,bVersion,profile('M062_B_NOT_BLOCKED'));
    assert.equal(openB.success,true,JSON.stringify(openB));
    assert.equal(finishedA,false,'A must wait while B commits');
    assert.equal(await gate(B),bBefore+1);
    await release();
    assert.equal((await blockedA).success,true);
    assert.equal(await gate(A),aBefore+1);
  }finally{await release();}
});
test('M-062 no anonymous execution of candidate RPC',async()=>{
  const r=await fetch(base+'/rpc/m062_save_academic_with_student_gate',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({p_student_id:A,p_kind:'profile',p_month:null,
      p_expected_version:0,p_data:profile('DENIED')}),
  });
  assert.ok([401,403,404].includes(r.status),'anonymous status '+r.status);
});
