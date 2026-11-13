import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAdminPasswordHash } from '../server/api/_lib/adminPassword.js';
import {
  createCounselorSessionToken, verifyCounselorSessionToken,
  counselorSessionCookie, currentCounselor, requireCounselorSession,
} from '../server/api/_lib/counselorSession.js';
import login from '../server/api/counselor/login.js';
import session from '../server/api/counselor/session.js';
import { resolveApiRoute } from '../server/api/router.js';
import { hasValidAdminSession } from '../server/api/_lib/adminSession.js';

const ID = '10000000-0000-4000-8000-000000000001';
const PASSWORD = 'Unit-Test-Only-Passphrase';
const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;
process.env.SUPABASE_URL = 'https://supabase.example.test';
process.env.SUPABASE_SECRET_KEY = 'test-only-key';
process.env.COUNSELOR_SESSION_SECRET = 'counselor-test-only-secret-0123456789abcdef';
process.env.COUNSELOR_TEACHER_CODE = 'konselor-demo';
process.env.COUNSELOR_PASSWORD_HASH = createAdminPasswordHash(PASSWORD);
process.env.ADMIN_SESSION_SECRET = 'admin-test-only-secret-0123456789abcdef';
process.env.VERCEL_ENV = 'production';

test.after(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
});

function req(method = 'GET', body = undefined, headers = {}) {
  return {
    method, url: '/api/counselor/login', body,
    headers: { host: 'app.example.test', 'x-forwarded-proto': 'https', 'content-type': 'application/json', ...headers },
  };
}
function res() {
  const headers = new Map();
  return {
    statusCode: 200, payload: null,
    setHeader(k, v) { headers.set(k.toLowerCase(), v); return this; },
    getHeader(k) { return headers.get(k.toLowerCase()); },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.payload = value; return this; },
  };
}
function stub({ teacher = { id: ID, code: 'konselor-demo', name: 'Konselor Demo' }, limiterDown = false, dbDown = false } = {}) {
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/rpc/consume_api_rate_limit')) {
      if (limiterDown) throw new Error('rate limiter offline');
      return { ok: true, status: 200, json: async () => ({ allowed: true, limit: 6, remaining: 5 }) };
    }
    if (path.endsWith('/teachers')) {
      if (dbDown) throw new Error('database offline');
      const query = new URL(url).searchParams;
      assert.equal(query.get('code'), 'eq.konselor-demo');
      assert.equal(query.get('is_active'), 'eq.true');
      return { ok: true, status: 200, json: async () => teacher ? [teacher] : [] };
    }
    throw new Error('Unexpected request');
  };
}

test('rute baru tersedia, rute pengajar dan admin tidak hilang', () => {
  assert.equal(resolveApiRoute('counselor/login')?.handler, login);
  assert.equal(resolveApiRoute('counselor/session')?.handler, session);
  for (const path of ['journals', 'submit-fasilitas', 'export-jurnal', 'admin/login', 'admin/recap']) {
    assert.ok(resolveApiRoute(path)?.handler, path);
  }
});

test('token tamper, expired, dan identitas salah ditolak', () => {
  const now = Date.now();
  const token = createCounselorSessionToken(ID, now);
  assert.equal(verifyCounselorSessionToken(token, now)?.teacherId, ID);
  assert.equal(verifyCounselorSessionToken(token + 'x', now), null);
  assert.equal(verifyCounselorSessionToken(token, now + 14402000), null);
  assert.throws(() => createCounselorSessionToken('invalid-id'));
  assert.equal(hasValidAdminSession(req('GET', null, { cookie: 'jg_counselor_session=' + token })), false);
});

test('M-141 shared-password login is retired even with valid legacy configuration', async()=>{
  let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Unexpected legacy transport');};
  for(const headers of [{},{origin:'https://hostile.example.test'}]){
    const response=res();await login(req('POST',{password:PASSWORD},headers),response);
    assert.equal(response.statusCode,503);assert.equal(response.payload.error.code,'COUNSELOR_SESSION_BLOCKED');
    assert.equal(response.getHeader('Set-Cookie'),undefined);
  }
  assert.equal(calls,0);
});

test('guru nonaktif langsung kehilangan hak akses', async () => {
  stub({ teacher: null });
  const cookie = counselorSessionCookie(req(), ID);
  assert.equal(await currentCounselor(req('GET', undefined, { cookie })), null);
  const response = res();
  await requireCounselorSession(req('GET', undefined, { cookie }), response);
  assert.equal(response.statusCode, 401);
});

test('database otorisasi tidak tersedia: akses ditolak dengan 503', async () => {
  stub({ dbDown: true });
  const cookie = counselorSessionCookie(req(), ID);
  const response = res();
  await requireCounselorSession(req('GET', undefined, { cookie }), response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.payload.error.code, 'COUNSELOR_AUTH_UNAVAILABLE');
});

test('M-141 legacy session and logout cannot bypass revocable session lifecycle',async()=>{
 for(const method of ['GET','DELETE']){const response=res();await session(req(method),response);assert.equal(response.statusCode,410);assert.equal(response.getHeader('Set-Cookie'),undefined);}
});

test('DDL report konselor melindungi tabel dari anon dan authenticated', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261022000100_counselor_report_foundation.sql', import.meta.url), 'utf8');
  assert.match(sql, /alter table public\.counselor_reports enable row level security/i);
  assert.match(sql, /alter table public\.counselor_report_events enable row level security/i);
  assert.match(sql, /revoke all on table public\.counselor_reports, public\.counselor_report_events\s+from public, anon, authenticated/i);
  assert.match(sql, /unique \(student_id, report_month\)/i);
});

