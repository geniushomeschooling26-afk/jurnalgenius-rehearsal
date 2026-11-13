import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import { createAdminPasswordHash } from '../server/api/_lib/adminPassword.js';
import { createAcademicToken, verifyAcademicToken, hasAcademicSession } from '../server/api/_lib/academicAuth.js';
import academicSession from '../server/api/admin/academic-session.js';
import adminLogout from '../server/api/admin/session.js';
import profileHandler from '../server/api/admin/student-profiles/[id].js';
import previewHandler from '../server/api/admin/student-report-preview.js';
import { resolveApiRoute } from '../server/api/router.js';

const old={...process.env}, oldFetch=globalThis.fetch;
process.env.ADMIN_SESSION_SECRET='unit-admin-session-secret-0123456789abcdef';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='unit-academic-session-secret-0123456789abcdef';
process.env.ACADEMIC_ADMIN_PASSWORD_HASH=createAdminPasswordHash('Sample-academic-password-456');
process.env.SUPABASE_URL='https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY='fake-only';
test.after(()=>{process.env=old;globalThis.fetch=oldFetch;});

function response() {
  const headers=new Map();
  return { statusCode:200,payload:null,
    setHeader(name,value){headers.set(name.toLowerCase(),value);return this;},
    getHeader(name){return headers.get(name.toLowerCase());},
    status(value){this.statusCode=value;return this;},
    json(value){this.payload=value;return this;},
  };
}
function request(method='GET',body,academic=false) {
  const adminToken=createAdminSessionToken();
  const admin='jg_admin_session='+adminToken;
  return {method,body,query:{id:'20000000-0000-4000-8000-000000000008',studentId:'20000000-0000-4000-8000-000000000008',month:'2026-10'},
    headers:{host:'app.example.test','x-forwarded-proto':'https','content-type':'application/json',
      cookie:admin+(academic?'; jg_academic_session='+createAcademicToken(Date.now(),adminToken):'')},
  };
}
const calls=[];
function fakeRateLimiter(){
  calls.length=0;
  globalThis.fetch=async (url)=>{
    calls.push(new URL(url).pathname);
    return {ok:true,status:200,json:async()=>({allowed:true,remaining:4})};
  };
}
test('academic auth route is registered without replacing admin routes',()=>{
  assert.equal(resolveApiRoute('admin/academic-session')?.handler,academicSession);
  assert.ok(resolveApiRoute('admin/students')?.handler);
  assert.ok(resolveApiRoute('journals')?.handler);
  assert.ok(resolveApiRoute('submit-fasilitas')?.handler);
});
test('academic cookie cannot be forged and expires after four hours',()=>{
  const now=Date.now(),adminToken=createAdminSessionToken(now);
  const token=createAcademicToken(now,adminToken);
  assert.equal(verifyAcademicToken(token,now,adminToken),true);
  assert.equal(verifyAcademicToken(token+'x',now,adminToken),false);
  assert.equal(verifyAcademicToken(token,now+4*60*60*1000+1000,adminToken),false);
});
test('regular admin cannot read private student profile or report preview',async()=>{
  fakeRateLimiter();
  assert.equal(hasAcademicSession(request()),false);
  for(const handler of [profileHandler,previewHandler]){
    const res=response();
    await handler(request(),res);
    assert.equal(res.statusCode,401);
    assert.equal(res.payload.error.code,'ACADEMIC_UNAUTHORIZED');
  }
  assert.equal(calls.length,0);
});
test('both cookies required to read private academic data',()=>{
  const req=request('GET',undefined,true);
  assert.equal(hasAcademicSession(req),true);
  req.headers.cookie='jg_academic_session='+createAcademicToken(Date.now(),createAdminSessionToken());
  assert.equal(hasAcademicSession(req),false);
});
test('academic login requires existing admin login and separate password',async()=>{
  fakeRateLimiter();
  const missingAdmin=request('POST',{password:'Sample-academic-password-456'});
  delete missingAdmin.headers.cookie;
  const r1=response();await academicSession(missingAdmin,r1);
  assert.equal(r1.statusCode,401);
  const bad=response();await academicSession(request('POST',{password:'wrong'}),bad);
  assert.equal(bad.statusCode,401);
  assert.equal(bad.getHeader('Set-Cookie'),undefined);
  const success=response();
  await academicSession(request('POST',{password:'Sample-academic-password-456'}),success);
  assert.equal(success.statusCode,200);
  assert.match(success.getHeader('Set-Cookie'),/HttpOnly/);
  assert.match(success.getHeader('Set-Cookie'),/SameSite=Strict/);
  assert.match(success.getHeader('Set-Cookie'),/Secure/);
});
test('academic logout clears only academic cookie',async()=>{
  const res=response();await academicSession(request('DELETE',undefined,true),res);
  assert.equal(res.statusCode,200);
  assert.match(res.getHeader('Set-Cookie'),/Max-Age=0/);
});
test('admin logout clears academic and general cookies at once',async()=>{
  const res=response();await adminLogout(request('DELETE',undefined,true),res);
  assert.equal(res.statusCode,200);
  assert.equal(Array.isArray(res.getHeader('Set-Cookie')),true);
  assert.equal(res.getHeader('Set-Cookie').length,2);
});
test('cross-origin academic login is rejected before password checks',async()=>{
  fakeRateLimiter();
  const req=request('POST',{password:'Sample-academic-password-456'});
  req.headers.origin='https://attacker.example.invalid';
  const res=response();await academicSession(req,res);
  assert.equal(res.statusCode,403);
  assert.equal(calls.length,0);
});
