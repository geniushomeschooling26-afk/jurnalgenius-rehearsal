import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import { createAcademicToken } from '../server/api/_lib/academicAuth.js';
import { validateProfile, validateAttitudes, AcademicDataError } from '../server/api/_lib/adminAcademicData.js';
import profileHandler from '../server/api/admin/student-profiles/[id].js';
import attitudeHandler from '../server/api/admin/student-attitudes.js';
import { resolveApiRoute } from '../server/api/router.js';

const ID='20000000-0000-4000-8000-000000000008';
const originalFetch=globalThis.fetch, originalEnv={...process.env};
process.env.ADMIN_SESSION_SECRET='academic-admin-test-0123456789-abcdefgh';
process.env.ACADEMIC_ADMIN_SESSION_SECRET = 'test-only-academic-second-session-secret-abcdefghij';
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='testing-only';
test.after(()=>{globalThis.fetch=originalFetch;process.env=originalEnv;});
const PROFILE={
  expectedVersion:0,nis:'NIS-101',className:'5',birthPlace:'Bekasi',birthDate:'2015-04-21',
  program:'Reguler',guardianName:'Orang Tua Demo',guardianPhone:'081234567',
  guardianAddress:'Alamat Fiktif',registeredOn:'2026-07-01',
};
const ATTITUDE={
  expectedVersion:0,kerajinan:'B',kesopanan:'',kedisiplinan:'A',
  tanggungJawab:'',toleransi:'',komunikasi:'B',
};
function req(method='GET',body,query={},authenticated=true){
  const admin=createAdminSessionToken();
  return { method,body,query,url:'/api/admin/student-profiles/'+ID,
    headers:{host:'app.example.test','x-forwarded-proto':'https','content-type':'application/json',
      ...(authenticated?{cookie:'jg_admin_session='+admin+'; jg_academic_session='+createAcademicToken(Date.now(),admin)}:{})},
  };
}
function res(){
  const headers=new Map();
  return {statusCode:200,payload:null,setHeader(name,value){headers.set(name.toLowerCase(),value);return this;},
    getHeader(name){return headers.get(name.toLowerCase());},
    status(code){this.statusCode=code;return this;},
    json(data){this.payload=data;return this;}};
}
let calls=[];
function fakeDb({conflict=false}={}){
  calls=[];
  globalThis.fetch=async(input,options={})=>{
    const u=new URL(input);
    calls.push({url:u,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
    if(u.pathname.endsWith('/rpc/consume_api_rate_limit')) return {ok:true,status:200,json:async()=>({allowed:true,remaining:10})};
    if(u.pathname.endsWith('/students')) return {ok:true,status:200,json:async()=>[{id:ID}]};
    if(u.pathname.endsWith('/student_academic_profiles')) return {ok:true,status:200,json:async()=>[]};
    if(u.pathname.endsWith('/student_monthly_attitudes')) return {ok:true,status:200,json:async()=>[]};
    if(u.pathname.endsWith('/rpc/admin_save_student_academic_profile')||
       u.pathname.endsWith('/rpc/admin_save_monthly_attitudes')) {
      return {ok:true,status:200,json:async()=>conflict?{success:false,code:'VERSION_CONFLICT'}:{success:true,version:1}};
    }
    throw new Error('Unexpected path '+u.pathname);
  };
}
test('new academic routes exist while teacher journal and IFP routes stay intact',()=>{
  assert.equal(resolveApiRoute('admin/student-profiles/'+ID)?.handler,profileHandler);
  assert.equal(resolveApiRoute('admin/student-attitudes')?.handler,attitudeHandler);
  for(const route of ['journals','submit-fasilitas','admin/students','counselor/reports']){
    assert.ok(resolveApiRoute(route)?.handler);
  }
});
test('profile validation rejects unexpected fields, invalid dates and oversized PII',()=>{
  assert.deepEqual(validateProfile(PROFILE).data.guardianName,'Orang Tua Demo');
  for(const body of [
    {...PROFILE,guardianPhone:'x'.repeat(41)},
    {...PROFILE,birthDate:'2015-02-31'},
    {...PROFILE,extra:'private'},
    {...PROFILE,expectedVersion:-1},
  ]) assert.throws(()=>validateProfile(body),AcademicDataError);
});
test('attitude validation retains blank indicators as null; no fabricated grades',()=>{
  const r=validateAttitudes(ATTITUDE);
  assert.equal(r.grades.kerajinan,'B');
  assert.equal(r.grades.kesopanan,null);
  assert.throws(()=>validateAttitudes({...ATTITUDE,komunikasi:'Z'}),AcademicDataError);
});
test('unauthenticated read and write of private academic data are denied',async()=>{
  fakeDb();
  for(const [handler,query] of [
    [profileHandler,{id:ID}],
    [attitudeHandler,{studentId:ID,month:'2026-10'}],
  ]){
    for(const method of ['GET','PUT']){
      const response=res();
      await handler(req(method,method==='PUT'?PROFILE:undefined,query,false),response);
      assert.equal(response.statusCode,401);
    }
  }
  assert.equal(calls.length,0);
});
test('GET profile returns private blank form without leaking to master data',async()=>{
  fakeDb();
  const response=res();
  await profileHandler(req('GET',undefined,{id:ID}),response);
  assert.equal(response.statusCode,200);
  assert.equal(response.payload.profile.version,0);
  assert.equal(response.payload.profile.guardianName,'');
  assert.ok(calls.some(c=>c.url.pathname.endsWith('/student_academic_profiles')));
});
test('profile save supplies server-generated student id and exact field whitelist',async()=>{
  fakeDb();
  const response=res();
  await profileHandler(req('PUT',{...PROFILE,studentId:'spoofed'},{id:ID}),response);
  assert.equal(response.statusCode,422);
  const okay=res();
  await profileHandler(req('PUT',PROFILE,{id:ID}),okay);
  assert.equal(okay.statusCode,200);
  const rpc=calls.find(c=>c.url.pathname.endsWith('/rpc/admin_save_student_academic_profile'));
  assert.equal(rpc.body.p_student_id,ID);
  assert.equal(rpc.body.p_expected_version,0);
  assert.equal(rpc.body.p_data.guardianName,'Orang Tua Demo');
});
test('monthly attitudes submit only provided six fields for selected month',async()=>{
  fakeDb();
  const response=res();
  await attitudeHandler(req('PUT',ATTITUDE,{studentId:ID,month:'2026-10'}),response);
  assert.equal(response.statusCode,200);
  const rpc=calls.find(c=>c.url.pathname.endsWith('/rpc/admin_save_monthly_attitudes'));
  assert.equal(rpc.body.p_month,'2026-10-01');
  assert.equal(rpc.body.p_grades.kesopanan,null);
  assert.equal(rpc.body.p_grades.kerajinan,'B');
});
test('revision conflict returns 409 and does not claim success',async()=>{
  fakeDb({conflict:true});
  const response=res();
  await attitudeHandler(req('PUT',ATTITUDE,{studentId:ID,month:'2026-10'}),response);
  assert.equal(response.statusCode,409);
  assert.equal(response.payload.error.code,'VERSION_CONFLICT');
});
test('cross-origin PUT is rejected even with admin cookie',async()=>{
  fakeDb();
  const r=req('PUT',PROFILE,{id:ID});
  r.headers.origin='https://attacker.invalid';
  const response=res();
  await profileHandler(r,response);
  assert.equal(response.statusCode,403);
  assert.equal(calls.length,0);
});
