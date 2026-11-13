// S2B: browser SDK is an identity client only. No Data API, storage, realtime or refresh.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_AUTH_ORIGIN } from './supabaseAcademicConsent.js';
const ID=/^[A-Za-z0-9_-]{16,256}$/;
function reject(){throw Error('ACADEMIC_AUTH_TRANSPORT_REJECTED');}
export function academicAuthFetch(fetchImpl=globalThis.fetch){
  if(typeof fetchImpl!=='function')reject();
  return async (input,init={})=>{
    if(typeof input!=='string')reject();
    let url;try{url=new URL(input);}catch{reject();}
    if(url.origin!==SUPABASE_AUTH_ORIGIN||url.username||url.password||url.hash||url.href!==input)reject();
    const method=(init.method||'GET').toUpperCase();
    const path=url.pathname;
    const authorization=/^\/auth\/v1\/oauth\/authorizations\/([^/]+)(\/consent)?$/.exec(path);
    const allowed=(method==='POST'&&path==='/auth/v1/token'&&url.search==='?grant_type=password')||
      (method==='GET'&&path==='/auth/v1/user'&&!url.search)||
      (authorization&&ID.test(authorization[1])&&!url.search&&
        ((!authorization[2]&&method==='GET')||(authorization[2]&&method==='POST')));
    if(!allowed)reject();
    return fetchImpl.call(globalThis,input,{...init,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  };
}
export function createAcademicAuthClient(provider,key,options){
  if(provider!==SUPABASE_AUTH_ORIGIN||typeof key!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{16,256}$/.test(key))reject();
  return createClient(provider,key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'pkce'},
    global:{fetch:academicAuthFetch()},
  });
}
