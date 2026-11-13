import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminSessionToken,verifyAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {createAcademicToken,verifyAcademicToken,hasAcademicSession} from '../server/api/_lib/academicAuth.js';
import {createCounselorSessionToken} from '../server/api/_lib/counselorSession.js';
import academicSession from '../server/api/admin/academic-session.js';
import preview from '../server/api/admin/student-report-preview.js';
import profile from '../server/api/admin/student-profiles/[id].js';
import attitudes from '../server/api/admin/student-attitudes.js';
import drafts from '../server/api/admin/report-draft-archives.js';
import exportDraft from '../server/api/admin/report-draft-archives/[id]/export.js';
import review from '../server/api/admin/counselor-reports/[id]/review.js';
import counselorReports from '../server/api/counselor/reports.js';
import counselorSession from '../server/api/counselor/session.js';

const oldEnv={...process.env};
const oldFetch=globalThis.fetch;
process.env.ADMIN_SESSION_SECRET='m040-isolated-admin-secret-0123456789abcdef';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='m040-isolated-academic-secret-0123456789abcdef';
process.env.COUNSELOR_SESSION_SECRET='m040-isolated-counselor-secret-0123456789abcdef';
process.env.COUNSELOR_TEACHER_CODE='M040-COUNSELOR';
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='synthetic-only';
test.after(()=>{process.env=oldEnv;globalThis.fetch=oldFetch;});
const STUDENT='20000000-0000-4000-8000-000000000040';
const REPORT='30000000-0000-4000-8000-000000000040';
const TEACHER='10000000-0000-4000-8000-000000000040';
function response(){
  const headers=new Map();
  return {
    statusCode:200,payload:null,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.payload=v;return this;},
    send(v){this.payload=v;return this;},
  };
}
function request(cookie='',method='GET'){
  return {method,query:{studentId:STUDENT,id:REPORT,month:'2026-10',format:'pdf'},
    headers:{host:'staging.example.test','x-forwarded-proto':'https',
      ...(cookie?{cookie}:{})}};
}
function cookieSet(){
  const adminA=createAdminSessionToken();
  const adminB=createAdminSessionToken();
  const academicA=createAcademicToken(Date.now(),adminA);
  const academicB=createAcademicToken(Date.now(),adminB);
  const counselor=createCounselorSessionToken(TEACHER);
  return {
    adminA,adminB,academicA,academicB,counselor,
    matching:'jg_admin_session='+adminA+'; jg_academic_session='+academicA,
    mismatched:'jg_admin_session='+adminB+'; jg_academic_session='+academicA,
    adminOnly:'jg_admin_session='+adminA,
    academicOnly:'jg_academic_session='+academicA,
    counselorOnly:'jg_counselor_session='+counselor,
  };
}
test('M-040 primary admin login nonce prevents same-second second-factor reuse',()=>{
  const c=cookieSet();
  assert.notEqual(c.adminA,c.adminB,'two same-second logins must have independent tokens');
  assert.equal(verifyAdminSessionToken(c.adminA),true);
  assert.equal(verifyAdminSessionToken(c.adminB),true);
  assert.equal(verifyAcademicToken(c.academicA,Date.now(),c.adminA),true);
  assert.equal(verifyAcademicToken(c.academicA,Date.now(),c.adminB),false);
  assert.equal(verifyAcademicToken(c.academicA,Date.now()),false);
  assert.equal(verifyAcademicToken(c.academicB,Date.now(),c.adminB),true);
  assert.equal(hasAcademicSession(request(c.matching)),true);
  assert.equal(hasAcademicSession(request(c.mismatched)),false);
  assert.equal(hasAcademicSession(request(c.adminOnly)),false);
  assert.equal(hasAcademicSession(request(c.academicOnly)),false);
});

test('M-040 denied admin role matrix blocks all private routes BEFORE any DB access',async()=>{
  const c=cookieSet(),calls=[];
  globalThis.fetch=async url=>{calls.push(url);throw new Error('No DB reads for forbidden roles');};
  const routes=[
    ['preview',preview,'GET'],['profile',profile,'GET'],['attitudes',attitudes,'GET'],
    ['draft-list',drafts,'GET'],['draft-create',drafts,'POST'],
    ['export',exportDraft,'GET'],['counselor-review',review,'POST'],
  ];
  for(const [label,handler,method] of routes){
    for(const [cookie,code] of [
      ['', 'ADMIN_UNAUTHORIZED'],
      [c.counselorOnly,'ADMIN_UNAUTHORIZED'],
      [c.academicOnly,'ADMIN_UNAUTHORIZED'],
      [c.adminOnly,'ACADEMIC_UNAUTHORIZED'],
      [c.mismatched,'ACADEMIC_UNAUTHORIZED'],
    ]){
      const res=response();
      await handler(request(cookie,method),res);
      assert.equal(res.statusCode,401,label+' '+code);
      assert.equal(res.payload?.error?.code,code,label);
      assert.equal(Buffer.isBuffer(res.payload),false,label+' never streams a document');
    }
  }
  assert.equal(calls.length,0);
});

test('M-040 only matching admin and second-factor pair passes academic-session GET',async()=>{
  const c=cookieSet();
  for(const [cookie,code,authenticated] of [
    [c.matching,null,true],[c.adminOnly,null,false],
    [c.mismatched,null,false],
    [c.academicOnly,'ADMIN_UNAUTHORIZED',undefined],
    [c.counselorOnly,'ADMIN_UNAUTHORIZED',undefined],
  ]){
    const res=response();
    await academicSession(request(cookie),res);
    assert.equal(res.statusCode,code?401:200);
    assert.equal(res.payload?.error?.code,code||undefined);
    assert.equal(res.payload?.authenticated,authenticated);
  }
});

test('M-040 administrator cookies are not counselor credentials and teacher deactivation fails closed',async()=>{
  const c=cookieSet(),queries=[];
  globalThis.fetch=async url=>{
    const u=new URL(url);queries.push(u.pathname);
    if(u.pathname.endsWith('/teachers'))return {ok:true,status:200,json:async()=>[]};
    throw new Error('Unexpected private database query');
  };
  for(const cookie of ['',c.matching,c.adminOnly,c.mismatched]){
    const res=response();
    await counselorReports(request(cookie),res);
    assert.equal(res.statusCode,401);
    assert.equal(res.payload.error.code,'COUNSELOR_UNAUTHORIZED');
  }
  assert.equal(queries.length,0,'no active counselor token means no DB call');
  // A still-signed token stops working as soon as the linked teacher is inactive.
  const removed=response();
  await counselorReports(request(c.counselorOnly),removed);
  assert.equal(removed.statusCode,401);
  assert.equal(removed.payload.error.code,'COUNSELOR_UNAUTHORIZED');
  assert.equal(queries.length,1);

  const session=response();
  await counselorSession(request(c.counselorOnly),session);
  assert.equal(session.statusCode,200);
  assert.equal(session.payload.authenticated,false);
});
