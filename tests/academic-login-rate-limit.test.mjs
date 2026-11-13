import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAcademicRetryAfter, formatAcademicWait } from '../src/features/admin/academic/academicRateLimitMessage.js';
import { createAdminPasswordHash } from '../server/api/_lib/adminPassword.js';
import { createAdminSessionToken } from '../server/api/_lib/adminSession.js';
import handler from '../server/api/admin/academic-session.js';

function response() {
  const headers=new Map();
  return {
    statusCode:200,payload:null,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(v){this.statusCode=v;return this;},
    json(v){this.payload=v;return this;},
  };
}

test('client honors Retry-After and renders a clear duration',()=>{
  assert.equal(parseAcademicRetryAfter('247'),247);
  assert.equal(formatAcademicWait(247),'4 menit 07 detik');
  assert.equal(formatAcademicWait(45),'45 detik');
  assert.equal(parseAcademicRetryAfter('0'),60);
  assert.equal(parseAcademicRetryAfter('not-a-time'),60);
  assert.equal(parseAcademicRetryAfter(null),60);
  assert.equal(parseAcademicRetryAfter('999999'),3600);
});

test('sixth academic password attempt receives 429 and a server Retry-After',async()=>{
  const oldEnv={...process.env};
  const originalFetch=globalThis.fetch;
  try{
    process.env.ADMIN_SESSION_SECRET='academic-rate-limiter-test-admin-0123456789';
    process.env.ACADEMIC_ADMIN_SESSION_SECRET='academic-rate-limiter-test-academic-0123456789';
    process.env.ACADEMIC_ADMIN_PASSWORD_HASH=createAdminPasswordHash('academic-unit-test-secret-12345');
    process.env.SUPABASE_URL='https://supabase.example.test';
    process.env.SUPABASE_SECRET_KEY='unit-test-key';
    process.env.VERCEL_ENV='production';
    let attempts=0;
    globalThis.fetch=async(url)=>{
      assert.equal(new URL(url).pathname,'/rest/v1/rpc/consume_api_rate_limit');
      attempts++;
      return {ok:true,status:200,json:async()=>({
        allowed:attempts<=5,limit:5,remaining:Math.max(0,5-attempts),
        retryAfterSeconds:247,resetAt:'2026-10-23T07:45:00Z',
      })};
    };
    const req={
      method:'POST',body:{password:'incorrect'},
      headers:{
        host:'staging.example.test','x-forwarded-proto':'https',
        'content-type':'application/json',
        cookie:'jg_admin_session='+createAdminSessionToken(),
        'x-real-ip':'192.0.2.8',
      },
    };
    for(let index=0;index<5;index++){
      const res=response();
      await handler(req,res);
      assert.equal(res.statusCode,401);
      assert.equal(res.payload?.error?.code,'ACADEMIC_CREDENTIALS_INVALID');
      assert.equal(res.getHeader('Set-Cookie'),undefined);
    }
    const blocked=response();
    await handler(req,blocked);
    assert.equal(blocked.statusCode,429);
    assert.equal(blocked.payload?.error?.code,'RATE_LIMITED');
    assert.equal(blocked.getHeader('Retry-After'),'247');
    assert.equal(blocked.getHeader('X-RateLimit-Remaining'),'0');
    assert.equal(blocked.getHeader('Set-Cookie'),undefined);
    assert.equal(attempts,6);
  } finally {
    process.env=oldEnv;
    globalThis.fetch=originalFetch;
  }
});
