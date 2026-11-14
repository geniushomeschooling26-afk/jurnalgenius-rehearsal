// M-144A3-S2A: source-only consent contract. Never grants JurnalGenius roles.
// The existing server OIDC callback is the sole application session issuer.
export const SUPABASE_AUTH_ORIGIN = 'https://jbalmcdlclnipljkurpe.supabase.co';
export const ACADEMIC_PREVIEW_ORIGIN = 'https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';
export const CONSENT_PATH = '/oauth/consent';
export const LOGIN_PATH = '/auth/staff-login';
export const AUTH_ONLY_PATH = '/staff-preview/session';
export const START_PATH = '/api/admin/staff-oidc/start';
export const CONSENT_BINDING_PATH = '/api/admin/staff-oidc/consent-binding';
export const CALLBACK_PATH = '/api/admin/staff-oidc/callback';
const ID = /^[A-Za-z0-9._:-]{8,128}$/;
const STATE = /^[A-Za-z0-9_-]{43}$/;
const CODE = /^[\x21-\x7e]{1,2048}$/;
const KEY = /^sb_publishable_[A-Za-z0-9_-]{16,256}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{16,256}$/;
function reject(){throw new Error('ACADEMIC_CONSENT_REJECTED');}
export function academicConsentConfig(env={}, locationOrigin=''){
  const authOnly=env.VITE_JG_ACADEMIC_AUTH_ONLY_MODE==='preview';
  if((env.VITE_JG_ACADEMIC_AUTH_ONLY_MODE&&!authOnly)||
     (authOnly&&(env.VITE_JG_STAFF_STUDENT_UI_MODE||env.VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE!=='preview'||['VITE_JG_TEACHER_ADMIN_UI_MODE','VITE_JG_CLEAN_REPORT_UI_MODE','VITE_JG_TEACHER_JOURNAL_UI_MODE','VITE_JG_COUNSELOR_ADMIN_UI_MODE','VITE_JG_COUNSELOR_UI_MODE'].some(k=>env[k])))||env.VITE_JG_ACADEMIC_AUTH_UI_MODE!=='preview' ||
     env.VITE_JG_STAFF_OIDC_UI_MODE!=='preview' ||
     (!authOnly&&env.VITE_JG_STAFF_STUDENT_UI_MODE!=='preview') ||
     env.VITE_JG_ACADEMIC_AUTH_PROVIDER!==SUPABASE_AUTH_ORIGIN ||
     env.VITE_JG_ACADEMIC_AUTH_APP_ORIGIN!==ACADEMIC_PREVIEW_ORIGIN ||
     locationOrigin!==ACADEMIC_PREVIEW_ORIGIN ||
     typeof env.VITE_JG_ACADEMIC_AUTH_CLIENT_ID!=='string' ||
     !ID.test(env.VITE_JG_ACADEMIC_AUTH_CLIENT_ID) ||
     typeof env.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY!=='string' ||
     !KEY.test(env.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY)) return null;
  return Object.freeze({provider:SUPABASE_AUTH_ORIGIN,origin:ACADEMIC_PREVIEW_ORIGIN,
    clientId:env.VITE_JG_ACADEMIC_AUTH_CLIENT_ID,
    publishableKey:env.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY,
    callback:ACADEMIC_PREVIEW_ORIGIN+CALLBACK_PATH,
    ...(authOnly?{authOnly:true}:{}),
    ...(env.VITE_JG_ACADEMIC_REPEAT_CONSENT_MODE==='preview'?{repeatConsent:true}:{})});
}
export function parseAcademicAuthorization(location,config){
  if(!config || !location || location.origin!==config.origin ||
     location.pathname!==CONSENT_PATH || location.hash ||
     typeof location.search!=='string' || location.search.length>512) reject();
  const params=new URLSearchParams(location.search);
  const entries=[...params.entries()];
  if(entries.length!==1 || entries[0][0]!=='authorization_id' ||
     !AUTHORIZATION_ID.test(entries[0][1])) reject();
  return entries[0][1];
}
export function validateAcademicDetails(details,id,config,userId){
  // Detailed first consent must still prove client, scope, redirect and user.
  if(!config || !details || typeof details!=='object' || Array.isArray(details) ||
     details.authorization_id!==id || !AUTHORIZATION_ID.test(id) ||
     details.client?.id!==config.clientId || details.redirect_uri!==config.callback ||
     details.scope!=='openid' || typeof userId!=='string' || !UUID.test(userId) || details.user?.id!==userId || 'redirect_url' in details) reject();
  return Object.freeze({authorizationId:id,clientId:config.clientId,scope:'openid'});
}
export function validateAcademicCallback(raw,config,decision){
  if(!config || typeof raw!=='string' || raw.length>4096 ||
     /[\x00-\x20\x7f\\]/.test(raw)) reject();
  let u;try{u=new URL(raw);}catch{reject();}
  if(u.origin!==config.origin || u.pathname!==CALLBACK_PATH ||
     u.username || u.password || u.hash || !raw.startsWith(config.callback+'?')) reject();
  const entries=[...u.searchParams.entries()];
  const keys=entries.map(([k])=>k);
  if(new Set(keys).size!==keys.length || !STATE.test(u.searchParams.get('state')||'') ||
     (u.searchParams.has('iss') && u.searchParams.get('iss')!==config.provider+'/auth/v1')) reject();
  if(decision==='approve'){
    if(keys.some(k=>!['code','state','iss'].includes(k)) ||
       !CODE.test(u.searchParams.get('code')||'')) reject();
  }else if(decision==='deny'){
    if(keys.some(k=>!['error','error_description','state','iss'].includes(k)) ||
       u.searchParams.get('error')!=='access_denied') reject();
  }else reject();
  return u.href;
}
// Only an explicit user interaction can call login or decision.
// Inject SDK factory for disposable tests; actual SDK integration follows lock review.
export async function readAcademicConsentBinding({authorizationId,config,fetchImpl=globalThis.fetch}={}){
  if(!config?.repeatConsent||!AUTHORIZATION_ID.test(authorizationId||'')||typeof fetchImpl!=='function')reject();
  const r=await fetchImpl.call(globalThis,CONSENT_BINDING_PATH,{method:'GET',credentials:'same-origin',redirect:'error',cache:'no-store',
    headers:{Accept:'application/json','X-JG-Staff-Auth':'preview','X-JG-Authorization-Id':authorizationId}});
  if(!r?.ok||r.redirected===true)reject();
  const v=await r.json();
  if(!v||Object.keys(v).sort().join(',')!=='authorizationId,state,success'||v.success!==true||v.authorizationId!==authorizationId||!STATE.test(v.state||''))reject();
  return Object.freeze({authorizationId:v.authorizationId,state:v.state});
}
export function createAcademicConsentFlow({config,authorizationId,createClient,readBinding=readAcademicConsentBinding}={}){
  if(!config || !AUTHORIZATION_ID.test(authorizationId||'') ||
     typeof createClient!=='function') reject();
  const client=createClient(config.provider,config.publishableKey,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,
      flowType:'pkce'},
  });
  let stage='login',busy=false,proof=null,userId=null,binding=null;
  function boundRedirect(raw,decision){
    const redirect=validateAcademicCallback(raw,config,decision);
    if(config.repeatConsent&&(!binding||new URL(redirect).searchParams.get('state')!==binding.state))reject();
    return redirect;
  }
  async function guarded(expected,fn){
    if(busy || stage!==expected) reject();
    busy=true;
    try{return await fn();}catch{
      stage='closed';proof=null;userId=null;binding=null;
      throw new Error('ACADEMIC_CONSENT_REJECTED');
    }finally{busy=false;}
  }
  return Object.freeze({
    async login(email,password){
      return guarded('login',async()=>{
        if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
           typeof password!=='string'||password.length<1||password.length>1024) reject();
        if(config.repeatConsent){
          if(typeof readBinding!=='function')reject();
          binding=await readBinding({authorizationId,config});
          if(!binding||binding.authorizationId!==authorizationId||!STATE.test(binding.state||''))reject();
        }
        const result=await client.auth.signInWithPassword({email,password});
        if(result?.error||!result?.data?.session) reject();
        const user=await client.auth.getUser();
        if(user?.error||typeof user?.data?.user?.id!=='string'||!UUID.test(user.data.user.id)||user.data.user.is_anonymous!==false) reject();
        userId=user.data.user.id;
        const details=await client.auth.oauth.getAuthorizationDetails(authorizationId);
        if(details?.error) reject();
        if(details?.data&&Object.hasOwn(details.data,'redirect_url')){
          // Only server-bound authorization ID, exact state and exact callback.
          // Browser cannot mint a binding; server callback verifies ticket again.
          if(!config.repeatConsent||!binding||Object.keys(details.data).join(',')!=='redirect_url')reject();
          const redirect=boundRedirect(details.data.redirect_url,'approve');
          stage='closed';userId=null;binding=null;return Object.freeze({redirect});
        }
        proof=validateAcademicDetails(details?.data,authorizationId,config,userId);
        stage='consent';return proof;
      });
    },
    async decide(decision){
      return guarded('consent',async()=>{
        if(!proof||!['approve','deny'].includes(decision)) reject();
        // Re-read server details immediately before acting, never trust stale UI.
        const current=await client.auth.getUser();
        if(current?.error||current?.data?.user?.id!==userId||current.data.user.is_anonymous!==false) reject();
        const fresh=await client.auth.oauth.getAuthorizationDetails(authorizationId);
        if(fresh?.error) reject();
        validateAcademicDetails(fresh?.data,authorizationId,config,userId);
        const method=decision==='approve'?'approveAuthorization':'denyAuthorization';
        const result=await client.auth.oauth[method](authorizationId,{skipBrowserRedirect:true});
        if(result?.error) reject();
        const redirect=boundRedirect(result?.data?.redirect_url,decision);
        proof=null;userId=null;binding=null;stage='closed';
        // No signOut before callback: provider may revoke the authorization code.
        // Memory-only provider session is discarded on full page navigation.
        return decision==='approve'?{redirect}:{denied:true};
      });
    },
  });
}
