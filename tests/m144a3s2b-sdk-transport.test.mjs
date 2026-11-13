import test from 'node:test';
import assert from 'node:assert/strict';
import {academicAuthFetch} from '../src/features/admin/auth/academicAuthSdk.js';
import {SUPABASE_AUTH_ORIGIN as origin} from '../src/features/admin/auth/supabaseAcademicConsent.js';
const id='01234567-89ab-cdef-0123-456789abcdef';
test('S2B actual SDK transport permits only password/user/consent on exact provider, hardens fetch',async()=>{
 const calls=[];const f=academicAuthFetch(async(u,o)=>{calls.push([u,o]);return new Response('{}');});
 for(const [path,method] of [['/auth/v1/token?grant_type=password','POST'],['/auth/v1/user','GET'],['/auth/v1/oauth/authorizations/'+id,'GET'],['/auth/v1/oauth/authorizations/'+id+'/consent','POST']])await f(origin+path,{method,redirect:'follow',credentials:'include',cache:'default'});
 assert.equal(calls.length,4);
 for(const [,o] of calls)assert.deepEqual([o.redirect,o.credentials,o.cache,o.referrerPolicy],['error','omit','no-store','no-referrer']);
});
test('S2B transport denies refresh, signup, recovery, data API, alternate hosts and malformed requests before fetch',async()=>{
 let n=0;const f=academicAuthFetch(async()=>{n++;});
 for(const [u,method] of [[origin+'/auth/v1/token?grant_type=refresh_token','POST'],[origin+'/auth/v1/signup','POST'],[origin+'/auth/v1/recover','POST'],[origin+'/rest/v1/students','GET'],[origin+'/storage/v1/object','GET'],[origin+'/auth/v1/user','POST'],[origin+'/auth/v1/user?x=y','GET'],['https://evil.example/auth/v1/user','GET'],[origin+'/auth/v1/oauth/authorizations/a/consent','POST'],[origin+'/auth/v1/oauth/authorizations/'+id+'/consent','GET'],[origin+'/auth/v1/user#x','GET']])await assert.rejects(()=>f(u,{method}),/ACADEMIC_AUTH_TRANSPORT_REJECTED/);
 assert.equal(n,0);
});
