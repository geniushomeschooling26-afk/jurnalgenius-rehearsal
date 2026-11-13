import test from 'node:test';
import assert from 'node:assert/strict';
import {academicConsentConfig,parseAcademicAuthorization,validateAcademicDetails,validateAcademicCallback,createAcademicConsentFlow,SUPABASE_AUTH_ORIGIN,ACADEMIC_PREVIEW_ORIGIN,CONSENT_PATH,CALLBACK_PATH} from '../src/features/admin/auth/supabaseAcademicConsent.js';
const env={VITE_JG_ACADEMIC_AUTH_UI_MODE:'preview',VITE_JG_STAFF_OIDC_UI_MODE:'preview',VITE_JG_STAFF_STUDENT_UI_MODE:'preview',VITE_JG_ACADEMIC_AUTH_PROVIDER:SUPABASE_AUTH_ORIGIN,VITE_JG_ACADEMIC_AUTH_APP_ORIGIN:ACADEMIC_PREVIEW_ORIGIN,VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'fixture-client-id',VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'A'.repeat(24)};
const config=academicConsentConfig(env,ACADEMIC_PREVIEW_ORIGIN);
const id='01234567-89ab-cdef-0123-456789abcdef';
const userId='47000000-0000-4000-8000-000000000001';
const details={user:{id:userId,email:'admin@example.test'},authorization_id:id,client:{id:config.clientId,name:'Synthetic'},redirect_uri:config.callback,scope:'openid'};
const url=config.callback+'?code=synthetic-code&state='+'A'.repeat(43);
const location={origin:config.origin,pathname:CONSENT_PATH,hash:'',search:'?authorization_id='+id};
test('S2A off by default, exact origin/provider, public key only',()=>{
 assert.equal(academicConsentConfig({},config.origin),null);
 for(const [key,value] of Object.entries(env))assert.equal(academicConsentConfig({...env,[key]:undefined},config.origin),null,key);
 assert.equal(academicConsentConfig(env,'https://evil.example'),null);
 for(const key of ['sb_secret_'+'A'.repeat(40),'eyJ.abc.def'])assert.equal(academicConsentConfig({...env,VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:key},config.origin),null);
 assert.equal(academicConsentConfig({...env,VITE_JG_ACADEMIC_AUTH_PROVIDER:'https://evil.example'},config.origin),null);
 assert.equal(config.callback,config.origin+CALLBACK_PATH);
});
test('S2A authorization query admits only exact single authorization_id',()=>{
 assert.equal(parseAcademicAuthorization(location,config),id);
 for(const extra of ['&authorization_id='+id,'&next=https://evil.example','&state=evil','&code=x','&role=academic_admin'])assert.throws(()=>parseAcademicAuthorization({...location,search:location.search+extra},config));
 for(const change of [{hash:'#token'},{pathname:'/auth/staff-login'},{origin:'https://evil.example'},{search:'?authorization_id=%0A'},{search:''}])assert.throws(()=>parseAcademicAuthorization({...location,...change},config));
});
test('S2A exact request/client/scope/redirect; preconsent redirect fails closed',()=>{
 assert.equal(validateAcademicDetails(details,id,config,userId).scope,'openid');
 for(const change of [{client:{id:'foreign-client'}},{scope:'openid email'},{scope:'openid openid'},{redirect_uri:config.callback+'/'},{authorization_id:'other-auth-id-1234'},{redirect_url:url},{user:{id:'47000000-0000-4000-8000-000000000002'}}])assert.throws(()=>validateAcademicDetails({...details,...change},id,config,userId));
 assert.throws(()=>validateAcademicDetails({redirect_url:url},id,config,userId));
});
test('S2A exact callback and query allowlist; no redirect or token injection',()=>{
 assert.equal(validateAcademicCallback(url,config,'approve'),url);
 for(const bad of [url+'&code=again',url+'&next=/admin',url+'&access_token=x',url+'#token',url.replace(config.origin,'https://evil.example'),url.replace(CALLBACK_PATH,CALLBACK_PATH+'/'),url+'&iss=https://evil.example',config.callback+'?code=x',url.replace('https://','https://user@')])assert.throws(()=>validateAcademicCallback(bad,config,'approve'));
 assert.throws(()=>validateAcademicCallback(url,config,'deny'));
 assert.equal(validateAcademicCallback(config.callback+'?error=access_denied&state='+'B'.repeat(43),config,'deny').includes('access_denied'),true);
});
function fixture(overrides={}){
 const calls=[];
 const auth={
  async signInWithPassword(input){calls.push(['login',Object.keys(input)]);return {data:{session:{access_token:'synthetic'}},error:null};},
  async getUser(){return {data:{user:{id:userId,is_anonymous:false,user_metadata:{role:'academic_admin'}}},error:null};},
  oauth:{
   async getAuthorizationDetails(value){calls.push(['details',value]);return {data:details,error:null};},
   async approveAuthorization(value,options){calls.push(['approve',value,options]);return {data:{redirect_url:url},error:null};},
   async denyAuthorization(value,options){calls.push(['deny',value,options]);return {data:{redirect_url:config.callback+'?error=access_denied&state='+'A'.repeat(43)},error:null};},
   ...overrides.oauth,
  },...overrides.auth,
 };
 const createClient=(provider,key,options)=>{assert.equal(provider,config.provider);assert.equal(key,config.publishableKey);assert.deepEqual(options.auth,{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'pkce'});return {auth};};
 return {calls,flow:createAcademicConsentFlow({config,authorizationId:id,createClient})};
}
test('S2A synthetic password login, fresh consent, explicit approval; no role/session returned',async()=>{
 const {flow,calls}=fixture();assert.deepEqual(calls,[]);
 await assert.rejects(()=>flow.decide('approve'));
 const result=await flow.login('admin@example.test','synthetic-password');
 assert.deepEqual(Object.keys(result).sort(),['authorizationId','clientId','scope']);
 assert.deepEqual(await flow.decide('approve'),{redirect:url});
 assert.equal(calls.filter(c=>c[0]==='details').length,2);
 assert.deepEqual(calls.at(-1),['approve',id,{skipBrowserRedirect:true}]);
 await assert.rejects(()=>flow.decide('approve'));
});
test('S2A unknown/anonymous or failed provider login never reads consent',async()=>{
 for(const auth of [{getUser:async()=>({data:{user:{id:'x',is_anonymous:true}}})},{signInWithPassword:async()=>({error:{message:'private'}})},{getUser:async()=>({error:{message:'private'}})}]){
  const {flow,calls}=fixture({auth});await assert.rejects(()=>flow.login('admin@example.test','synthetic'),/ACADEMIC_CONSENT_REJECTED/);
  assert.equal(calls.filter(c=>c[0]==='details').length,0);
 }
});
test('S2A explicit denial never navigates to callback; stale consent blocks approval',async()=>{
 const denied=fixture();await denied.flow.login('admin@example.test','synthetic');assert.deepEqual(await denied.flow.decide('deny'),{denied:true});
 let reads=0;const stale=fixture({oauth:{getAuthorizationDetails:async()=>({data:++reads===1?details:{...details,scope:'openid email'}})}});
 await stale.flow.login('admin@example.test','synthetic');await assert.rejects(()=>stale.flow.decide('approve'));assert.equal(stale.calls.some(c=>c[0]==='approve'),false);
});
test('S2A concurrent decision only invokes provider once and malicious result rejected',async()=>{
 let count=0;const {flow}=fixture({oauth:{approveAuthorization:async()=>{count++;return {data:{redirect_url:'https://evil.example/?code=x'}};}}});
 await flow.login('admin@example.test','synthetic');
 const results=await Promise.allSettled([flow.decide('approve'),flow.decide('approve')]);
 assert.equal(count,1);assert.ok(results.every(r=>r.status==='rejected'));
});

test('S2B changed verified provider identity blocks consent before provider decision',async()=>{
 let reads=0;const x=fixture({auth:{getUser:async()=>({data:{user:{id:++reads===1?userId:'47000000-0000-4000-8000-000000000002',is_anonymous:false}}})}});
 await x.flow.login('admin@example.test','synthetic');await assert.rejects(()=>x.flow.decide('approve'));assert.equal(x.calls.some(c=>c[0]==='approve'),false);
});
