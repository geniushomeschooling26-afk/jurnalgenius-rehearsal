// M-135 synthetic request/response harness. Never routes to a real provider.
// Tests exercise each actual handler with its DEFAULT limiter and REST adapter.
import assert from 'node:assert/strict';
import {executePreviewStaffStudentMutation} from '../../server/api/_lib/staffStudentPreviewCutover.js';
import {executePreviewStaffStudentM127Mutation} from '../../server/api/_lib/staffStudentMutationM127.js';
import {executePreviewStaffStudentM128Read} from '../../server/api/_lib/staffStudentReadM128.js';
import {executePreviewStaffStudentM129List} from '../../server/api/_lib/staffStudentListM129.js';
import {makeStaffSessionCsrfToken,STAFF_SESSION_COOKIE} from '../../server/api/_lib/staffIndividualSession.js';

export const ORIGIN='https://staff.jurnal.example',SECRET='M135-synthetic-student-csrf-secret-'.repeat(2);
export const DB='https://jbalmcdlclnipljkurpe.supabase.co';
export const A='20000000-0000-4000-8000-000000000071';
export const RATE='rpc/consume_api_rate_limit';
export const ENV={
  VERCEL_ENV:'preview',JG_STAFF_STUDENT_CUTOVER:'preview',
  JG_STAFF_STUDENT_MUTATION_MODE:'preview',JG_STAFF_STUDENT_READ_MODE:'preview',
  JG_STAFF_STUDENT_LIST_MODE:'preview',JG_STAFF_OIDC_MODE:'preview',
  JG_STAFF_OIDC_APP_ORIGIN:ORIGIN,JG_STAFF_STUDENT_ORIGIN:ORIGIN,
  JG_STAFF_STUDENT_CSRF_SECRET:SECRET,SUPABASE_URL:DB,
  SUPABASE_SECRET_KEY:'sb_secret_'+'M'.repeat(40),
  SUPABASE_WEBHOOK_SECRET:'m135-disposable-rate-key-secret',
};
const create={name:'M135 Synthetic',code:'M135-SYNTHETIC',level:'SD',category:'Independent',displayAll:false};
export const OPERATIONS=[
  {name:'create',handler:executePreviewStaffStudentMutation,method:'POST',url:'/api/admin/students',
    query:{},body:create,scope:'m125-staff-student-create',limit:30,source:'rpc/m125_student_create_with_row',denial:'STAFF_CREATE_DENIED'},
  {name:'update',handler:executePreviewStaffStudentM127Mutation,method:'PATCH',url:'/api/admin/students/'+A,
    query:{id:A},body:{...create,expectedRevision:4},scope:'m127-staff-student-update',limit:30,source:'rpc/m126_guarded_student_mutate',denial:'STAFF_SCOPE_DENIED'},
  {name:'status',handler:executePreviewStaffStudentM127Mutation,method:'PATCH',url:'/api/admin/students/'+A+'/status',
    query:{id:A},body:{isActive:false,expectedRevision:4},scope:'m127-staff-student-status',limit:30,source:'rpc/m126_guarded_student_mutate',denial:'STAFF_SCOPE_DENIED'},
  {name:'detail',handler:executePreviewStaffStudentM128Read,method:'GET',url:'/api/admin/students/'+A,
    query:{id:A},scope:'m128-staff-student-read',limit:90,source:'rpc/m128_scoped_student_read',denial:'STAFF_SCOPE_DENIED'},
  {name:'list',handler:executePreviewStaffStudentM129List,method:'GET',url:'/api/admin/students?limit=20',
    query:{limit:'20'},scope:'m129-staff-student-list',limit:60,source:'rpc/m129_scoped_student_list',denial:'STAFF_SCOPE_DENIED'},
];
export function request(op,{ip='192.0.2.135',n=46}={}){
  const req={method:op.method,url:op.url,query:{...op.query},
    headers:{host:'staff.jurnal.example',origin:ORIGIN,'sec-fetch-site':'same-origin',
      'x-jg-student-mode':'preview','x-real-ip':ip,cookie:STAFF_SESSION_COOKIE+'='+Buffer.alloc(32,n).toString('base64url')}};
  if(op.body){req.body={...op.body};req.headers['content-type']='application/json';}
  req.headers['x-jg-staff-csrf']=makeStaffSessionCsrfToken(req,{secret:SECRET});
  return req;
}
export function response(){
  const headers=new Map();
  return {statusCode:200,body:null,headersSent:false,writableEnded:false,writes:0,
    setHeader(k,v){headers.set(k.toLowerCase(),v);},getHeader(k){return headers.get(k.toLowerCase());},
    status(n){assert.equal(this.headersSent,false,'duplicate response status');this.statusCode=n;return this;},
    json(v){assert.equal(this.headersSent,false,'duplicate response body');this.body=v;
      this.headersSent=true;this.writableEnded=true;this.writes++;return this;}};
}
export function json(value,status=200){
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
}
export async function invoke(op,{transport,req=request(op),overrides={}}={}){
  const config={...ENV,...overrides},saved=Object.fromEntries(Object.keys(config).map(k=>[k,process.env[k]]));
  const original=globalThis.fetch,calls=[],res=response();
  try{
    for(const [k,v] of Object.entries(config)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
    globalThis.fetch=async(url,options)=>{
      const u=new URL(url);assert.equal(u.origin,DB,'unexpected destination');
      assert.ok(u.pathname.startsWith('/rest/v1/rpc/'),'only RPC allowed');
      assert.equal(options.method,'POST');
      const path=u.pathname.slice('/rest/v1/'.length),body=JSON.parse(options.body);
      calls.push({path,body});
      return transport({path,body,options,original});
    };
    await op.handler(req,res,{env:config}); // no injected limiter or REST stub
    return {res,calls};
  }finally{
    globalThis.fetch=original;
    for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  }
}
export function assertRateCall(op,calls){
  assert.equal(calls[0].path,RATE);
  assert.deepEqual(Object.keys(calls[0].body).sort(),['p_key','p_limit','p_window_seconds']);
  assert.equal(calls[0].body.p_limit,op.limit);
  assert.equal(calls[0].body.p_window_seconds,60);
  const key=calls[0].body.p_key;
  assert.equal(key.split(':')[0],op.scope);
  assert.match(key.split(':')[1],/^[a-f0-9]{32}$/);
}
export function assertDenied(op,result,code=503){
  const {res,calls}=result;
  assertRateCall(op,calls);
  assert.deepEqual(calls.map(x=>x.path),[RATE]);
  assert.equal(res.statusCode,code,op.name+' '+JSON.stringify(res.body));
  assert.equal(res.body.success,false);
  assert.equal(res.body.error.code,code===429?'RATE_LIMITED':'STAFF_STUDENT_RATE_UNAVAILABLE');
  assert.equal(res.writes,1);
  assert.equal(res.getHeader('Cache-Control'),'no-store, private');
  if(code===503)assert.equal(res.getHeader('X-RateLimit-Degraded'),'1');
  else assert.equal(res.getHeader('X-RateLimit-Degraded'),undefined);
}
