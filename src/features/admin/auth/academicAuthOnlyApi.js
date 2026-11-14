// Authentication-only UI: no Data API, no student requests, no stored tokens.
import {academicConsentConfig,AUTH_ONLY_PATH} from './supabaseAcademicConsent.js';
const options={credentials:'same-origin',cache:'no-store',redirect:'error'};
const headers={Accept:'application/json','X-JG-Staff-Auth':'preview','X-JG-Staff-Auth-Only':'preview'};
const fail=()=>{throw Error('AUTH_ONLY_SESSION_UNCONFIRMED');};
export function authOnlyUiEnabled(env={},location={}){
 return academicConsentConfig(env,location.origin)?.authOnly===true&&location.pathname===AUTH_ONLY_PATH&&!location.search&&!location.hash;
}
async function json(r){
 if(!r?.ok||r.redirected===true)fail();
 const v=await r.json();if(!v||v.success!==true)fail();return v;
}
async function proof(env,location,fetchImpl){
 if(!authOnlyUiEnabled(env,location)||typeof fetchImpl!=='function')fail();
 const p=await json(await fetchImpl.call(globalThis,'/api/admin/staff-oidc/logout-bootstrap',{...options,method:'GET',headers}));
 if(Object.keys(p).sort().join(',')!=='csrfToken,success'||typeof p.csrfToken!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(p.csrfToken))fail();
 return p.csrfToken;
}
export async function checkAuthOnlySession({env,location,fetchImpl=globalThis.fetch}={}){
 await proof(env,location,fetchImpl);return true;
}
export async function logoutAuthOnlySession({env,location,fetchImpl=globalThis.fetch}={}){
 const csrf=await proof(env,location,fetchImpl);
 const v=await json(await fetchImpl.call(globalThis,'/api/admin/staff-oidc/logout',{...options,method:'POST',headers:{...headers,'X-JG-Staff-CSRF':csrf}}));
 if(Object.keys(v).sort().join(',')!=='authenticated,success'||v.authenticated!==false)fail();
 return true;
}
