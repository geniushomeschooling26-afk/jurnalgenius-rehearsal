import test from 'node:test';
import assert from 'node:assert/strict';
import {bindProviderAuthorization,verifyConsentBinding,parseConsentBindingCookie,CONSENT_BINDING_PATH} from '../server/api/_lib/staffOidcConsentBinding.js';
import {startPreviewStaffOidc,readPreviewConsentBinding,callbackPreviewStaffOidc} from '../server/api/_lib/staffOidcPreviewRoutes.js';
import {createAcademicConsentFlow,readAcademicConsentBinding} from '../src/features/admin/auth/supabaseAcademicConsent.js';
import {resolveApiRoute} from '../server/api/router.js';
const origin='https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app',issuer='https://jbalmcdlclnipljkurpe.supabase.co/auth/v1',clientId='synthetic-client-id',callback=origin+'/api/admin/staff-oidc/callback';
const config={issuer,authorizationEndpoint:issuer+'/oauth/authorize',clientId,redirectUri:callback};
const binding='B'.repeat(43),state='S'.repeat(43),id='01234567-89ab-cdef-0123-456789abcdef',secret='synthetic-consent-binding-secret-'.repeat(2);
const nowMs=1700000000000;
const url=new URL(config.authorizationEndpoint);for(const [k,v] of Object.entries({response_type:'code',scope:'openid',client_id:clientId,redirect_uri:callback,state,nonce:'N'.repeat(43),code_challenge:'C'.repeat(43),code_challenge_method:'S256'}))url.searchParams.set(k,v);
const loc=origin+'/oauth/consent?authorization_id='+id;
const provider=location=>async(u,o)=>{assert.equal(u,url.href);assert.equal(o.redirect,'manual');assert.equal(o.credentials,'omit');return new Response(null,{status:302,headers:{location}});};
async function ticket(){return bindProviderAuthorization({authorizationUrl:url.href,browserBinding:binding,config,secret,nowMs,fetchImpl:provider(loc)});}
function verify(value,extra={}){return verifyConsentBinding({ticket:parseConsentBindingCookie(value),browserBinding:binding,config,secret,nowMs,authorizationId:id,state,...extra});}
test('S3F server binds exact provider redirect to attempt, cookie, client and expiry',async()=>{
 const r=await ticket();assert.equal(r.redirect,loc);assert.match(r.setCookie,/^__Host-jg_staff_consent=.*; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=300$/);
 assert.deepEqual(verify(r.setCookie),{authorizationId:id,state});
 for(const extra of [{authorizationId:'other-id-12345678'},{state:'X'.repeat(43)},{browserBinding:'X'.repeat(43)},{secret:secret+'x'},{config:{...config,clientId:'other-client'}},{nowMs:nowMs+300000},{nowMs:nowMs-1},{ticket:'forged'},{ticket:parseConsentBindingCookie(r.setCookie).replace(/.$/,'Z')}])assert.throws(()=>verify(r.setCookie,extra));
 assert.equal(parseConsentBindingCookie(r.setCookie+'; '+r.setCookie),null);
});
test('S3F refuses provider redirects to wrong origin/path, duplicate IDs, code or token query',async()=>{
 for(const l of ['https://evil.example/oauth/consent?authorization_id='+id,loc+'&authorization_id='+id,loc+'&code=x',loc+'&next=/admin',loc+'#token',loc.replace('/oauth/consent','/oauth/consent/'),callback+'?code=x&state='+state]){
  await assert.rejects(()=>bindProviderAuthorization({authorizationUrl:url.href,browserBinding:binding,config,secret,nowMs,fetchImpl:provider(l)}));
 }
 for(const key of ['scope','client_id','redirect_uri','code_challenge_method']){
  const u=new URL(url);u.searchParams.set(key,'invalid');await assert.rejects(()=>bindProviderAuthorization({authorizationUrl:u.href,browserBinding:binding,config,secret,nowMs,fetchImpl:async()=>{throw Error('unexpected network');}}));
 }
});
const c={provider:new URL(issuer).origin,origin,clientId,callback,publishableKey:'sb_publishable_'+'A'.repeat(24),repeatConsent:true};
const good=callback+'?code=real-code&state='+state;
const user={id:'47000000-0000-4000-8000-000000000001',is_anonymous:false};
function flow({redirect=good,readBinding=async()=>({authorizationId:id,state}),details=null}={}){
 let calls=0;
 const createClient=()=>({auth:{signInWithPassword:async()=>{calls++;return {data:{session:{}}};},getUser:async()=>({data:{user}}),oauth:{getAuthorizationDetails:async()=>({data:details||{redirect_url:redirect}})}}});
 return {instance:createAcademicConsentFlow({config:c,authorizationId:id,createClient,readBinding}),calls:()=>calls};
}
test('S3F repeat consent accepts only server-bound ID and state; no SDK call on invalid binding',async()=>{
 const x=flow();assert.deepEqual(await x.instance.login('admin@example.test','synthetic'),{redirect:good});await assert.rejects(()=>x.instance.decide('approve'));
 for(const readBinding of [async()=>null,async()=>({authorizationId:'other-id',state}),async()=>({authorizationId:id,state:'bad'}),async()=>{throw Error('denied');}]){
  const x=flow({readBinding});await assert.rejects(()=>x.instance.login('admin@example.test','synthetic'));assert.equal(x.calls(),0);
 }
 for(const redirect of [good.replace(state,'X'.repeat(43)),good+'&state='+state,good.replace(origin,'https://evil.example'),good+'&access_token=x']){
  await assert.rejects(()=>flow({redirect}).instance.login('admin@example.test','synthetic'));
 }
 await assert.rejects(()=>flow({details:{redirect_url:good,scope:'email'}}).instance.login('admin@example.test','synthetic'));
});
test('S3F browser binding request is exact same-origin, response schema strict',async()=>{
 const res=await readAcademicConsentBinding({authorizationId:id,config:c,fetchImpl:async(p,o)=>{assert.equal(p,CONSENT_BINDING_PATH);assert.equal(o.credentials,'same-origin');assert.equal(o.headers['X-JG-Authorization-Id'],id);return Response.json({success:true,authorizationId:id,state});}});
 assert.deepEqual(res,{authorizationId:id,state});
 await assert.rejects(()=>readAcademicConsentBinding({authorizationId:id,config:c,fetchImpl:async()=>Response.json({success:true,authorizationId:id,state,token:'bad'})}));
});
function response(){const h=new Map();return {headersSent:false,writableEnded:false,statusCode:200,setHeader(k,v){h.set(k.toLowerCase(),v);},getHeader(k){return h.get(k.toLowerCase());},status(n){this.statusCode=n;return this;},json(v){this.body=v;this.writableEnded=true;return this;},end(){this.writableEnded=true;return this;}};}
const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://jbalmcdlclnipljkurpe.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_'+'Q'.repeat(40),JG_STAFF_MASTER_CSRF_SECRET:secret,JG_STAFF_OIDC_MODE:'preview',JG_STAFF_OIDC_REPEAT_CONSENT_MODE:'preview',JG_STAFF_OIDC_APP_ORIGIN:origin,JG_STAFF_OIDC_ISSUER:issuer,JG_STAFF_OIDC_CLIENT_ID:clientId,JG_STAFF_OIDC_AUTHORIZATION_ENDPOINT:config.authorizationEndpoint,JG_STAFF_OIDC_TOKEN_ENDPOINT:issuer+'/oauth/token',JG_STAFF_OIDC_PINNED_JWKS_JSON:'{"keys":[{}]}'};
const limiter=async()=>true, rest=async()=>{throw Error('unexpected rest');};
const req=(url,cookie='',extra={})=>({method:'GET',url,query:{},headers:{host:new URL(origin).host,'sec-fetch-site':'same-origin','x-jg-staff-auth':'preview','x-jg-authorization-id':id,cookie,...extra}});
test('S3F exact route default OFF, actual start issues paired cookies, binding read and callback precheck fail closed',async()=>{
 assert.ok(resolveApiRoute('admin/staff-oidc/consent-binding')?.handler);
 let r=response();await readPreviewConsentBinding(req(CONSENT_BINDING_PATH),r,{env:{...env,JG_STAFF_OIDC_REPEAT_CONSENT_MODE:undefined},limiter});assert.equal(r.statusCode,503);
 let record;const attemptStore={createIfAbsent:async v=>{record=v;return true;},consumeOnce:async()=>{throw Error('must not consume invalid ticket');}};
 r=response();await startPreviewStaffOidc(req('/api/admin/staff-oidc/start'),r,{env,rest,limiter,attemptStore,nowMs,fetchImpl:async(u,o)=>{assert.equal(new URL(u).searchParams.get('client_id'),clientId);assert.equal(o.redirect,'manual');return new Response(null,{status:302,headers:{location:loc}});}});
 assert.equal(r.statusCode,302);assert.equal(r.getHeader('Location'),loc);
 const cookies=r.getHeader('Set-Cookie').map(x=>x.split(';')[0]).join('; ');assert.equal(r.getHeader('Set-Cookie').length,2);
 r=response();await readPreviewConsentBinding(req(CONSENT_BINDING_PATH,cookies),r,{env,limiter,nowMs});assert.equal(r.statusCode,200);assert.equal(r.body.authorizationId,id);assert.equal(r.body.state.length,43);
 for(const [cookie,headers] of [['',{}],[cookies,{'x-jg-authorization-id':'other-id-12345678'}],[cookies,{'sec-fetch-site':'cross-site'}],[cookies,{'sec-fetch-mode':'navigate'}]]){
  const out=response();await readPreviewConsentBinding(req(CONSENT_BINDING_PATH,cookie,headers),out,{env,limiter,nowMs});assert.ok([401,403].includes(out.statusCode));
 }
 let consumed=0;const out=response();await callbackPreviewStaffOidc(req('/api/admin/staff-oidc/callback?code=x&state='+'X'.repeat(43),cookies),out,{env,rest,limiter,nowMs,attemptStore:{consumeOnce:async()=>{consumed++;return null;}},fetchImpl:async()=>{throw Error('unexpected exchange');}});assert.equal(out.statusCode,401);assert.equal(consumed,0);
 assert.ok(record);
});
