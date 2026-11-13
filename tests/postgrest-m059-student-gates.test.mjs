import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';

const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const key=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||key.length<32
  ||process.env.PGHOST!=='localhost'||process.env.PGUSER!=='postgres'
  ||process.env.PGDATABASE!=='postgres')
  throw Error('M059_RUN_ONLY_ON_ISOLATED_CI_POSTGRES');
const e=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const iat=Math.floor(Date.now()/1000);
const jwtHead=e({alg:'HS256',typ:'JWT'})+'.'+e({role:'service_role',iat,exp:iat+1800});
const token=jwtHead+'.'+crypto.createHmac('sha256',key).update(jwtHead).digest('base64url');
const STUDENT_A='20000000-0000-4000-8000-000000000071';
const STUDENT_B='20000000-0000-4000-8000-000000000072';
async function rpc(path,payload){
  const r=await fetch(base+'/rpc/'+path,{
    method:'POST',redirect:'manual',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(payload),
  });
  const data=await r.json().catch(()=>null);
  assert.equal(r.status,200,JSON.stringify({status:r.status,data}));
  return data;
}
const write=(id,name)=>rpc('m059_cooperative_write',{
  p_student_id:id,p_kind:'student',p_month:null,p_value:name,
});
test('M-059 cooperative writers serialize per student but not across different students',async()=>{
  const proc=spawn('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1'],
    {env:process.env,stdio:['pipe','pipe','pipe']});
  let output='',errors='';
  proc.stdout.on('data',b=>{output+=b;});
  proc.stderr.on('data',b=>{errors+=b;});
  proc.stdin.write('BEGIN;\n'
    +"SELECT public.m059_take_student_gate('"+STUDENT_A+"');\n"
    +"SELECT 'M059_GATE_A_HELD';\n");
  let closed=false;
  const release=async()=>{
    if(!closed){closed=true;proc.stdin.end('COMMIT;\n');}
    if(proc.exitCode===null)await new Promise(resolve=>proc.once('exit',resolve));
  };
  try{
    let acquired=false;
    for(let t=0;t<90;t++){
      if(output.includes('M059_GATE_A_HELD')){acquired=true;break;}
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.ok(acquired,'test lock did not start: '+errors);
    let aFinished=false;
    const blockedA=write(STUDENT_A,'M059_A_STUDENT_LOCKED')
      .then(v=>{aFinished=true;return v;});
    const freeB=await write(STUDENT_B,'M059_B_UNBLOCKED');
    assert.equal(freeB.success,true);
    assert.equal(aFinished,false,'student A must wait while B proceeds');
    // NEGATIVE CONTROL: legacy direct writes do not acquire the student gate.
    // This is the explicit reason the prototype must not go to Production.
    const bypass=await fetch(base+'/students?id=eq.'+STUDENT_A,{
      method:'PATCH',signal:AbortSignal.timeout(3000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
        Prefer:'return=representation'},
      body:JSON.stringify({name:'M059_UNCOORDINATED_WRITER'}),
    });
    assert.equal(bypass.status,200,'noncooperative school writer bypasses gate');
    const changed=await bypass.json();
    assert.deepEqual(changed.map(({id,name})=>({id,name})),[
      {id:STUDENT_A,name:'M059_UNCOORDINATED_WRITER'},
    ],'the bypass MUST really modify student A before its cooperative writer commits');
    assert.equal(aFinished,false,'cooperative writer remains blocked');
    await release();
    const savedA=await blockedA;
    assert.equal(savedA.success,true);
    assert.equal(aFinished,true);
    const listing=await fetch(base+'/m059_student_write_gates?'
      +'select=student_id,revision&order=student_id.asc',{
      headers:{Authorization:'Bearer '+token},
    });
    assert.equal(listing.status,200);
    const gates=await listing.json();
    assert.equal(gates.length,2);
    assert.ok(gates.every(x=>x.revision===1));
  }finally{await release();}
});
test('M-059 anonymous callers cannot use student-gate RPCs or see receipt rows',async()=>{
  for(const [path,method,body] of [
    ['/m059_student_write_gates?select=student_id','GET',null],
    ['/rpc/m059_take_student_gate','POST',{p_student_id:STUDENT_A}],
    ['/rpc/m059_cooperative_write','POST',{
      p_student_id:STUDENT_A,p_kind:'student',p_month:null,p_value:'spoofed'}],
  ]){
    const r=await fetch(base+path,{
      method,headers:body?{'Content-Type':'application/json'}:{},
      ...(body?{body:JSON.stringify(body)}:{}),
    });
    assert.ok([401,403,404].includes(r.status),path+' '+r.status);
  }
});
test('M-059 stays dormant; existing school writers have not adopted the gate',()=>{
  const gate=readFileSync(new URL('./fixtures/m059-student-write-gates.sql',import.meta.url),'utf8');
  assert.match(gate,/CI-ONLY/);
  assert.match(gate,/DO NOT DEPLOY/);
  for(const path of [
    '../server/api/_lib/studentReportDraftArchives.js',
    '../server/api/_lib/adminAcademicData.js',
    '../server/api/_lib/counselorReports.js',
    '../server/api/admin/student-attitudes.js',
  ]){
    const contents=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(contents,/m059_take_student_gate|m059_cooperative_write/,
      'do not activate a partial writer protocol');
  }
});
