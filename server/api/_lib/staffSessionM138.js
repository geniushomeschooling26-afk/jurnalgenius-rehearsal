import {supabaseRest} from './supabase.js';
// M-138: private lifecycle, no M-047 fallback or bulk revocation endpoint.
const DIGEST=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SUBJECT=/^oidc:[a-f0-9]{64}$/;
const ROLES=new Set(['academic_admin','academic_auditor']);
const fail=()=>{throw Error('M138_STAFF_SESSION_STORE_UNAVAILABLE');};
async function rpc(rest,name,payload){
 try{
  const r=await rest('rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),timeoutMs:5000});
  if(r?.status!==200||r.ok!==true)fail();
  return await r.json();
 }catch{fail();}
}
export function makeM138StaffSessionStore({rest=supabaseRest}={}){
 if(typeof rest!=='function')fail();
 return Object.freeze({
  async issue(digest,id,subject,role){
   if(typeof digest!=='string'||!DIGEST.test(digest)||typeof id!=='string'||!UUID.test(id)
    ||typeof subject!=='string'||!SUBJECT.test(subject)||role!=='academic_admin')fail();
   const v=await rpc(rest,'m138_issue_staff_session',{p_session_digest:digest,p_staff_id:id,p_provider_subject:subject,p_expected_role:role});
   if(typeof v!=='boolean')fail();return v;
  },
  async resolve(digest){
   if(typeof digest!=='string'||!DIGEST.test(digest))fail();
   const v=await rpc(rest,'m138_resolve_staff_session',{p_session_digest:digest});
   if(v===null)return null;
   if(!v||Array.isArray(v)||typeof v!=='object'||Object.keys(v).sort().join(',')!=='role,staffId'
    ||typeof v.staffId!=='string'||!UUID.test(v.staffId)||!ROLES.has(v.role))fail();
   return Object.freeze({staffId:v.staffId,role:v.role});
  },
  async revoke(digest){
   if(typeof digest!=='string'||!DIGEST.test(digest))fail();
   const v=await rpc(rest,'m138_revoke_staff_session',{p_session_digest:digest});
   if(typeof v!=='boolean')fail();return v;
  },
 });
}
