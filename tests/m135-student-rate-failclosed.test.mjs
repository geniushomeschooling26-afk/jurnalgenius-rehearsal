// M-135 default-limiter integration: synthetic HTTP only, no actual network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {OPERATIONS,RATE,invoke,json,request,response,assertRateCall,assertDenied} from './helpers/m135-student-rate-harness.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('M-135 all five operations deny malformed successful limiter JSON before source RPC',async()=>{
  for(const op of OPERATIONS){
    for(const payload of [{},{allowed:null},{allowed:1},{allowed:0},{allowed:'true'},
      {allowed:'false'},{allowed:{}},{allowed:[]},{allowed:undefined},[],[true],null,true,false,1,'true']){
      const result=await invoke(op,{transport:({path})=>{assert.equal(path,RATE);return json(payload);}});
      assertDenied(op,result);
    }
  }
});
test('M-135 all five operations fail closed on non-2xx, malformed JSON, network rejection or timeout',async()=>{
  const failures=[
    ()=>json({allowed:true},401),()=>json({allowed:true},429),()=>json({allowed:true},503),
    ()=>new Response('not-json',{status:200}),()=>new Response(null,{status:204}),
    ()=>{throw Error('synthetic transport failure');},
    ()=>{throw new DOMException('synthetic request timed out','AbortError');},
  ];
  for(const op of OPERATIONS)for(const fail of failures){
    const result=await invoke(op,{transport:({path})=>{assert.equal(path,RATE);return fail();}});
    assertDenied(op,result);
  }
});
test('M-135 explicit quota denial preserves exactly one 429 with Retry-After and no data RPC',async()=>{
  for(const op of OPERATIONS){
    const result=await invoke(op,{transport:({path})=>{
      assert.equal(path,RATE);return json({allowed:false,limit:op.limit,remaining:0,retryAfterSeconds:23});
    }});
    assertDenied(op,result,429);
    assert.equal(result.res.getHeader('Retry-After'),'23');
    assert.equal(result.res.getHeader('X-RateLimit-Remaining'),'0');
    assert.equal(result.res.getHeader('X-RateLimit-Limit'),String(op.limit));
  }
});
test('M-135 explicit allowed=true reaches exactly one scoped source RPC; DB denial still enforced',async()=>{
  for(const op of OPERATIONS){
    const result=await invoke(op,{transport:({path})=>{
      if(path===RATE)return json({allowed:true,limit:op.limit,remaining:op.limit-1});
      assert.equal(path,op.source);
      return json({success:false,code:op.denial});
    }});
    assertRateCall(op,result.calls);
    assert.deepEqual(result.calls.map(x=>x.path),[RATE,op.source]);
    assert.equal(result.res.statusCode,403,JSON.stringify(result.res.body));
    assert.equal(result.res.body.error.code,'STAFF_STUDENT_SCOPE_DENIED');
    assert.equal(result.res.writes,1);
    assert.equal(result.res.getHeader('X-RateLimit-Degraded'),undefined);
  }
});
test('M-135 default-OFF and hostile origin/CSRF never consume quota or source RPC',async()=>{
  for(const op of OPERATIONS){
    for(const kind of ['off','production','csrf','origin']){
      const req=request(op),overrides={};
      if(kind==='off')overrides.JG_STAFF_STUDENT_CUTOVER=undefined;
      if(kind==='production')overrides.VERCEL_ENV='production';
      if(kind==='csrf')req.headers['x-jg-staff-csrf']='X'.repeat(43);
      if(kind==='origin')req.headers.origin='https://evil.example';
      const result=await invoke(op,{req,overrides,transport:()=>{throw Error('forbidden transport');}});
      assert.equal(result.res.statusCode,['off','production'].includes(kind)?503:403);
      assert.deepEqual(result.calls,[]);
    }
  }
});
test('M-135 keeps existing legacy limiter policy, exact quotas and blocked release review',async()=>{
  // Legacy callers retain their prior behavior; M-136 handles legacy barrier.
  const r=response();
  assert.equal(await enforceRateLimit(request(OPERATIONS[0]),r,{scope:'legacy-test',limit:10},
    {consumeRateLimitImpl:async()=>({})}),true);
  const p=JSON.parse(read('./fixtures/m132-staging-readiness-review.json'));
  assert.equal(p.blockers.find(b=>b.id==='RATE_LIMIT_CONTRACT').state,'source_remediated_hosted_pending');
  assert.equal(p.stagingReady,false);assert.equal(p.productionReady,false);
  const runner=read('../scripts/m077-local-postgrest-smoke.ps1');
  assert.ok(runner.indexOf('M-134 PASS:')<runner.indexOf('M-135 PASS:'));
  assert.ok(runner.indexOf('M-135 PASS:')<runner.indexOf('  # M-111 already restored'));
  assert.ok(runner.includes('m135-student-rate-postgrest.test.mjs'));
  assert.equal(JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json')).activateWriters,false);
  assert.equal(JSON.parse(read('./fixtures/m090-archive-security-release-gates.json')).productionReady,false);
});
