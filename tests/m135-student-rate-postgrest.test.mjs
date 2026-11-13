// M-135 actual limiter DB RPC + actual Node handlers, internal M-077 only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {OPERATIONS,RATE,ENV,invoke,json,request,assertDenied,assertRateCall} from './helpers/m135-student-rate-harness.mjs';
const base=process.env.JG_M077_TEST_BASE,secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||typeof secret!=='string'||secret.length<32
  ||process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||process.env.PGHOST||process.env.PGPASSWORD)
  throw Error('M135_DISPOSABLE_INTERNAL_DOCKER_ONLY');
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret).update(signed).digest('base64url');
const actualFetch=globalThis.fetch;
async function internal(path,{method='GET',data,headers={}}={}){
  return actualFetch(base+'/'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+jwt,...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},
    ...(data!==undefined?{body:JSON.stringify(data)}:{})});
}
async function read(path){
  const r=await internal(path);assert.equal(r.status,200,path);return r.json();
}
async function snapshot(){
  return {
    students:await read('students?select=id,code,name,level,category,display_all,is_active,updated_at&order=id'),
    gates:await read('m059_student_write_gates?select=student_id,revision,updated_at&order=student_id'),
    createAudits:await read('m124_student_create_audits?select=request_id,actor_id,student_id&order=request_id'),
    mutationAudits:await read('m126_student_mutation_audits?select=request_id,actor_id,student_id&order=request_id'),
    archives:await read('student_report_draft_archives?select=id&order=id'),
  };
}
const forward=({path,body})=>internal(path,{method:'POST',data:body});
function key(op,ip){
  return op.scope+':'+crypto.createHmac('sha256',ENV.SUPABASE_WEBHOOK_SECRET).update(ip).digest('hex').slice(0,32);
}
test('M-135 real counter returns allowed=true and real scoped list/detail read, no data changes',async()=>{
  const before=await snapshot();
  for(const op of OPERATIONS.filter(x=>['detail','list'].includes(x.name))){
    const ip='192.0.2.201',result=await invoke(op,{req:request(op,{ip}),transport:forward});
    assertRateCall(op,result.calls);
    assert.deepEqual(result.calls.map(x=>x.path),[RATE,op.source]);
    assert.equal(result.res.statusCode,200,JSON.stringify(result.res.body));
    assert.equal(result.res.body.success,true);
    assert.equal(result.res.getHeader('X-RateLimit-Remaining'),String(op.limit-1));
    const rows=await read('api_rate_limits?select=rate_key,request_count&rate_key=eq.'+encodeURIComponent(key(op,ip)));
    assert.equal(rows.length,1,JSON.stringify(rows));assert.equal(rows[0].request_count,1);
  }
  assert.deepEqual(await snapshot(),before);
});
test('M-135 real PostgreSQL quota exhaustion returns 429 for all five operations; no student/gate/audit changes',async()=>{
  const before=await snapshot(),ip='192.0.2.202';
  // Seed fixed disposable counter windows only (previous, current, next) to
  // avoid a wall-clock window rollover changing the expected quota outcome.
  const epoch=Math.floor(Date.now()/60000)*60000;
  const rows=OPERATIONS.flatMap(op=>[-1,0,1].map(offset=>({
    rate_key:key(op,ip),window_started_at:new Date(epoch+offset*60000).toISOString(),
    request_count:op.limit,updated_at:new Date().toISOString(),
  })));
  const seed=await internal('api_rate_limits',{method:'POST',data:rows,
    headers:{Prefer:'return=minimal'}});
  assert.equal(seed.status,201,await seed.text());
  for(const op of OPERATIONS){
    const result=await invoke(op,{req:request(op,{ip}),transport:forward});
    assertDenied(op,result,429);
    const seconds=Number(result.res.getHeader('Retry-After'));
    assert.ok(Number.isInteger(seconds)&&seconds>=1&&seconds<=60);
    assert.equal(result.res.getHeader('X-RateLimit-Remaining'),'0');
    const counters=await read('api_rate_limits?select=request_count&rate_key=eq.'+encodeURIComponent(key(op,ip)));
    assert.equal(counters.length,3);
    assert.equal(counters.filter(r=>r.request_count===op.limit+1).length,1);
  }
  assert.deepEqual(await snapshot(),before);
  assert.equal(before.archives.length,13);
});
test('M-135 actual handlers reject injected malformed limiter reply and outage even with a live source database',async()=>{
  const before=await snapshot();
  for(const op of OPERATIONS){
    for(const mode of ['malformed','outage']){
      const result=await invoke(op,{transport:({path,body})=>{
        if(path!==RATE)return forward({path,body}); // would hit actual DB if guard regressed
        return mode==='malformed'?json({allowed:'true'}):json({allowed:true},503);
      }});
      assertDenied(op,result);
    }
  }
  assert.deepEqual(await snapshot(),before);
});
