import {supabaseRest} from './supabase.js';

// M-047 inactive prototype. The four m047_* RPCs exist ONLY in ephemeral CI.
// No staff login route imports this adapter. Server-only service key required.
const DIGEST=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ROLES=new Set(['academic_admin','academic_auditor']);
function fail(){throw new Error('M047_STAFF_SESSION_STORE_UNAVAILABLE');}
async function rpc(rest,name,payload){
  let result;
  try{
    const response=await rest('rpc/'+name,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),timeoutMs:5000,
    });
    if(response?.status!==200||response.ok!==true)fail();
    result=await response.json();
  }catch{fail();}
  return result;
}
export function makeStaffSessionStore({rest=supabaseRest}={}){
  if(typeof rest!=='function')fail();
  return Object.freeze({
    async issue(sessionDigest,staffId){
      if(!DIGEST.test(String(sessionDigest||''))||!UUID.test(String(staffId||'')))fail();
      const value=await rpc(rest,'m047_issue_staff_session',{
        p_session_digest:sessionDigest,p_staff_id:staffId});
      if(typeof value!=='boolean')fail();
      return value;
    },
    async resolve(sessionDigest){
      if(!DIGEST.test(String(sessionDigest||'')))fail();
      const value=await rpc(rest,'m047_resolve_staff_session',{
        p_session_digest:sessionDigest});
      if(value===null)return null;
      if(!value||Array.isArray(value)||typeof value!=='object'
        ||Object.keys(value).sort().join(',')!=='role,staffId'
        ||!UUID.test(String(value.staffId||''))||!ROLES.has(value.role))fail();
      return Object.freeze({staffId:value.staffId,role:value.role});
    },
    async revoke(sessionDigest){
      if(!DIGEST.test(String(sessionDigest||'')))fail();
      const value=await rpc(rest,'m047_revoke_staff_session',{
        p_session_digest:sessionDigest});
      if(typeof value!=='boolean')fail();
      return value;
    },
    // Only an authenticated AND explicitly authorized administrative workflow
    // may invoke this. No UI/route is wired; never forward browser-provided IDs.
    async revokeAll(staffId){
      if(!UUID.test(String(staffId||'')))fail();
      const value=await rpc(rest,'m047_revoke_all_staff_sessions',{
        p_staff_id:staffId});
      if(!Number.isSafeInteger(value)||value<0)fail();
      return value;
    },
  });
}
