// M-080: only disposable PostgREST over private Docker internal network.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M080_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(path,{method='GET',data}={}){
  const res=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+jwt,
      ...(data?{'Content-Type':'application/json'}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:res.status,body:await res.json().catch(()=>null)};
}
const write=(id,value)=>api('rpc/m059_cooperative_write',{
  method:'POST',data:{
    p_student_id:id,p_kind:'student',p_month:null,p_value:value,
  },
});
test('M-080 scoped gate blocks A, permits B, but direct PATCH bypasses it',async()=>{
  const holder=api('rpc/m080_hold_student_gate',{
    method:'POST',data:{p_student_id:A},
  });
  let lockActive=false;
  for(let n=0;n<65;n++){
    const probe=await api('rpc/m080_gate_holder_active',
      {method:'POST',data:{}});
    assert.equal(probe.status,200,JSON.stringify(probe));
    if(probe.body===true){lockActive=true;break;}
    await sleep(50);
  }
  assert.ok(lockActive,'M080_STUDENT_GATE_NOT_HELD');
  let aDone=false;
  const blocked=write(A,'M080_A_COOPERATIVE').then(x=>{aDone=true;return x;});
  const other=await write(B,'M080_B_UNBLOCKED');
  assert.equal(other.status,200,JSON.stringify(other));
  assert.equal(other.body.success,true,JSON.stringify(other));
  assert.equal(aDone,false,'M080_STUDENT_A_WAS_NOT_BLOCKED');

  // Negative control: existing direct service-role PATCH does not take gate A.
  const bypass=await api('students?id=eq.'+A,{
    method:'PATCH',data:{name:'M080_DIRECT_BYPASS'},
  });
  assert.equal(bypass.status,204,JSON.stringify(bypass));
  const read=await api('students?id=eq.'+A+'&select=name');
  assert.equal(read.status,200,JSON.stringify(read));
  assert.equal(read.body[0].name,'M080_DIRECT_BYPASS');
  assert.equal(aDone,false,'M080_GATE_A_SHOULD_STILL_BLOCK_COOPERATIVE_RPC');
  const before=await api('m059_student_write_gates?student_id=eq.'+A+
    '&select=revision');
  assert.equal(before.status,200,JSON.stringify(before));
  assert.equal(before.body.length,0,
    'M080_NOT_COMMITTED_GATE_ROW_YET');

  const held=await holder;
  assert.equal(held.status,200,JSON.stringify(held));
  assert.deepEqual(held.body,{success:true,status:'gate_released'});
  const finished=await blocked;
  assert.equal(finished.status,200,JSON.stringify(finished));
  assert.equal(finished.body.success,true,JSON.stringify(finished));
  const students=await api('students?id=in.('+A+','+B+')&select=id,name');
  assert.equal(students.status,200,JSON.stringify(students));
  const names=Object.fromEntries(students.body.map(row=>[row.id,row.name]));
  assert.equal(names[A],'M080_A_COOPERATIVE');
  assert.equal(names[B],'M080_B_UNBLOCKED');
  const gates=await api('m059_student_write_gates?select=student_id,revision');
  assert.equal(gates.status,200,JSON.stringify(gates));
  assert.deepEqual(new Map(gates.body.map(x=>[x.student_id,x.revision])),
    new Map([[A,1],[B,1]]));
});
test('M-080 anonymous callers cannot use scoped gate test helper',async()=>{
  for(const rpc of ['m059_cooperative_write','m080_hold_student_gate',
    'm080_gate_holder_active']){
    const res=await fetch(base+'/rpc/'+rpc,{
      method:'POST',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:'{}',
    });
    assert.ok([401,403,404].includes(res.status),
      'M080_ANON_SCOPE_RPC_ALLOWED: '+rpc+' '+res.status);
  }
});
