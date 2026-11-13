// M-121: an opt-in, single-RPC staff + epoch bootstrap. No school DB/IdP.
// This suite uses the real Preview handler and in-memory SQL response stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  executePreviewStaffMasterBootstrap,
} from '../server/api/_lib/staffMasterPreviewBootstrap.js';
import {
  STAFF_SESSION_COOKIE,makeStaffSessionCsrfToken,
  staffSessionDigestFromRequest,
} from '../server/api/_lib/staffIndividualSession.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ORIGIN='https://staff.jurnal.example';
const TOKEN=Buffer.alloc(32,121).toString('base64url');
const STAFF='47000000-0000-4000-8000-000000000001';
const SECRET='A'.repeat(48);
const env={
  JG_STAFF_MASTER_CUTOVER:'preview',JG_STAFF_OIDC_MODE:'preview',
  JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,JG_STAFF_MASTER_ORIGIN:ORIGIN,
  JG_STAFF_MASTER_BOOTSTRAP_MODE:'atomic-preview',
  VERCEL_ENV:'preview',
  SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',
  SUPABASE_SECRET_KEY:'sb_secret_'+'z'.repeat(40),
  JG_STAFF_MASTER_CSRF_SECRET:SECRET,
};
function req(cookie=STAFF_SESSION_COOKIE+'='+TOKEN){
  return {method:'GET',url:'/api/admin/staff-master-bootstrap',headers:{
    host:'staff.jurnal.example','sec-fetch-site':'same-origin',cookie,
  }};
}
function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;this.headersSent=true;this.writableEnded=true;return this;},
  };
}
const good={actorId:STAFF,role:'academic_admin',masterEpoch:7};
function harness({config={},row=good,status=200,rate=true,throwRpc=false}={}){
  const calls={rest:[],rate:0,options:[]};
  const rest=async(path,options)=>{
    calls.rest.push(path);
    calls.options.push(options);
    if(throwRpc)throw Error('M121_SYNTHETIC_DB_UNAVAILABLE');
    if(path==='rpc/m121_master_bootstrap_for_staff'){
      assert.deepEqual(JSON.parse(options.body),{
        p_session_digest:staffSessionDigestFromRequest(req()),
      });
      assert.equal(options.method,'POST');
      return {status,ok:status===200,json:async()=>row};
    }
    // M-115's original two-call behavior is retained when M-121 is unset.
    if(path==='rpc/m112_resolve_staff_session')
      return {status:200,ok:true,json:async()=>({
        staffId:STAFF,role:'academic_admin',
      })};
    if(path==='m082_master_epoch?id=eq.1&select=revision')
      return {status:200,ok:true,json:async()=>[{revision:7}]};
    throw Error('M121_UNEXPECTED_RPC');
  };
  const limiter=async(request,res,options)=>{
    calls.rate++;calls.rateOptions=options;return rate;
  };
  const run=async(request=req())=>{
    const result=response();
    await executePreviewStaffMasterBootstrap(request,result,{
      env:{...env,...config},rest,limiter,
    });
    return result;
  };
  return {run,calls};
}

test('M-121 explicit atomic mode returns CSRF and epoch from exactly one scoped RPC',async()=>{
  const h=harness(),request=req(),r=await h.run(request);
  assert.equal(r.statusCode,200,JSON.stringify(r.body));
  assert.deepEqual(r.body,{
    success:true,role:'academic_admin',expectedEpoch:7,
    csrfToken:makeStaffSessionCsrfToken(request,{secret:SECRET}),
  });
  assert.deepEqual(h.calls.rest,['rpc/m121_master_bootstrap_for_staff']);
  assert.equal(h.calls.rate,1);
  assert.equal(h.calls.rateOptions.failClosed,true);
  assert.equal(r.getHeader('Cache-Control'),'no-store, private');
  assert.doesNotMatch(JSON.stringify(r.body),new RegExp(TOKEN));
  assert.doesNotMatch(JSON.stringify(r.body),/actorId|sessionDigest|staffId/);
});

test('M-121 missing, malformed and denied DB replies never fall back to M-115 reads',async()=>{
  const broken=[
    null,{},[],{...good,role:'academic_auditor'},
    {...good,actorId:'not-a-uuid'},
    {...good,masterEpoch:'7'},
    {...good,masterEpoch:-1},
    {...good,masterEpoch:9007199254740991},
    {...good,extra:'unsafe'},
  ];
  for(const row of broken){
    const h=harness({row}),r=await h.run();
    assert.equal(r.statusCode,row===null?401:503,JSON.stringify(row));
    assert.deepEqual(h.calls.rest,['rpc/m121_master_bootstrap_for_staff']);
    assert.equal(h.calls.rate,1);
  }
  for(const options of [{status:500},{throwRpc:true},{rate:false}]){
    const h=harness(options),r=await h.run();
    assert.equal(r.statusCode,503);
    assert.equal(h.calls.rest.includes('rpc/m112_resolve_staff_session'),false);
    assert.equal(h.calls.rest.includes(
      'm082_master_epoch?id=eq.1&select=revision'),false);
    if(options.rate===false)assert.equal(h.calls.rest.length,0);
  }
});

test('M-121 invalid mode, missing OIDC and wrong Preview host fail before database',async()=>{
  const configs=[
    {JG_STAFF_MASTER_BOOTSTRAP_MODE:'typo'},
    {JG_STAFF_MASTER_BOOTSTRAP_MODE:'true'},
    {JG_STAFF_OIDC_MODE:''},
    {JG_STAFF_OIDC_APP_ORIGIN:'https://other.example'},
    {VERCEL_ENV:'production'},
    {SUPABASE_URL:'https://production.example'},
    {JG_STAFF_MASTER_CUTOVER:''},
  ];
  for(const config of configs){
    const h=harness({config}),r=await h.run();
    assert.equal(r.statusCode,503,JSON.stringify(config));
    assert.deepEqual(h.calls.rest,[]);
    assert.equal(h.calls.rate,0);
  }
});

test('M-121 absent/empty mode leaves already-tested M-115 legacy Preview branch unchanged',async()=>{
  for(const mode of [undefined,'']){
    const h=harness({config:{JG_STAFF_MASTER_BOOTSTRAP_MODE:mode}});
    const r=await h.run();
    assert.equal(r.statusCode,200,JSON.stringify(r.body));
    assert.equal(r.body.expectedEpoch,7);
    assert.deepEqual(h.calls.rest,[
      'rpc/m112_resolve_staff_session',
      'm082_master_epoch?id=eq.1&select=revision',
    ]);
    assert.equal(h.calls.rateOptions.failClosed,undefined);
  }
});

test('M-121 SQL contract is isolated; 10 writer and 14 archive gates remain false',()=>{
  const code=read('../server/api/_lib/staffMasterPreviewBootstrap.js');
  const sql=read('./fixtures/m121-atomic-master-bootstrap.sql');
  assert.match(code,/JG_STAFF_MASTER_BOOTSTRAP_MODE/);
  assert.match(code,/rpc\/m121_master_bootstrap_for_staff/);
  assert.match(code,/return fail\(res,503,'STAFF_MASTER_ATOMIC_DB_UNAVAILABLE'\)/);
  assert.match(sql,/NEVER DEPLOY/);
  assert.match(sql,/security definer/);
  assert.match(sql,/for share of t,s/);
  assert.match(sql,/for share;/);
  assert.match(sql,/security invoker/);
  assert.match(sql,/m108_master_owner/);
  const writer=JSON.parse(read('./fixtures/m095-source-writer-cutover-gates.json'));
  const archive=JSON.parse(read('./fixtures/m090-archive-security-release-gates.json'));
  assert.equal(writer.activateWriters,false);
  assert.equal(writer.surfaceGates.filter(x=>x.productionApproved===false).length,10);
  assert.equal(Object.values(archive.releaseGates).filter(x=>x===false).length,14);
  assert.ok(JSON.parse(read('../package.json')).scripts['qa:offline']
    .includes('tests/m121-atomic-master-bootstrap.test.mjs'));
  assert.ok(read('../docs/counselor-reports/m121-atomic-master-bootstrap.md')
    .includes('Production tetap BLOCKED'));
});
