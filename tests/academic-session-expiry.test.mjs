import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAdminSessionToken} from '../server/api/_lib/adminSession.js';
import {createAcademicToken} from '../server/api/_lib/academicAuth.js';
import {classifyProtectedUnauthorized} from '../src/features/admin/academic/academicSessionFailure.js';
import academicSessionHandler from '../server/api/admin/academic-session.js';
import reportPreviewHandler from '../server/api/admin/student-report-preview.js';
import draftHistoryHandler from '../server/api/admin/report-draft-archives.js';
import draftExportHandler from '../server/api/admin/report-draft-archives/[id]/export.js';

const previousEnv={...process.env};
const previousFetch=globalThis.fetch;
process.env.ADMIN_SESSION_SECRET='m039-admin-session-secret-0123456789abcdef';
process.env.ACADEMIC_ADMIN_SESSION_SECRET='m039-academic-session-secret-0123456789abcdef';
test.after(()=>{process.env=previousEnv;globalThis.fetch=previousFetch;});
const STUDENT='20000000-0000-4000-8000-000000000094';
const ARCHIVE='30000000-0000-4000-8000-000000000094';
const expired=Date.now()-9*60*60*1000;
function request(method='GET',mode='academic-expired'){
  const admin=mode==='admin-expired'
    ?createAdminSessionToken(expired):createAdminSessionToken();
  const academic=mode==='academic-expired'
    ?createAcademicToken(expired,admin):createAcademicToken(Date.now(),admin);
  return {
    method,query:{studentId:STUDENT,id:ARCHIVE,month:'2026-10',format:'pdf'},
    headers:{host:'app.example.test','x-forwarded-proto':'https',
      cookie:'jg_admin_session='+admin+'; jg_academic_session='+academic},
  };
}
function response(){
  const headers=new Map();
  return {statusCode:200,payload:null,
    setHeader(k,v){headers.set(k.toLowerCase(),v);return this;},
    getHeader(k){return headers.get(k.toLowerCase());},
    status(status){this.statusCode=status;return this;},
    json(value){this.payload=value;return this;},
    send(value){this.payload=value;return this;},
  };
}

test('M-039 401 classification retains admin only for confirmed academic expiry',()=>{
  assert.equal(classifyProtectedUnauthorized({status:401,code:'ACADEMIC_UNAUTHORIZED'}),'academic');
  for(const code of ['ADMIN_UNAUTHORIZED','REQUEST_FAILED',null]){
    assert.equal(classifyProtectedUnauthorized({status:401,code}),'admin');
  }
  assert.equal(classifyProtectedUnauthorized({status:403,code:'ACADEMIC_UNAUTHORIZED'}),null);
  assert.equal(classifyProtectedUnauthorized({status:429,code:'ACADEMIC_UNAUTHORIZED'}),null);
  assert.equal(classifyProtectedUnauthorized(null),null);
});

test('M-039 expired academic vs expired admin access are different 401s, with no data reads',async()=>{
  let dbReads=0;
  globalThis.fetch=async()=>{dbReads++;throw new Error('No private DB access allowed on unauthorized requests');};
  for(const [mode,expected] of [
    ['academic-expired','ACADEMIC_UNAUTHORIZED'],
    ['admin-expired','ADMIN_UNAUTHORIZED'],
  ]){
    for(const handler of [reportPreviewHandler,draftHistoryHandler,draftExportHandler]){
      const res=response();
      await handler(request('GET',mode),res);
      assert.equal(res.statusCode,401,handler.name+' '+mode);
      assert.equal(res.payload?.error?.code,expected);
      assert.equal(res.getHeader('Cache-Control'),'no-store, private');
      assert.equal(Buffer.isBuffer(res.payload),false);
    }
  }
  assert.equal(dbReads,0);
});

test('M-039 academic-session GET distinguishes expired primary login from expired academic gate',async()=>{
  for(const [mode,status,authenticated,code] of [
    ['academic-expired',200,false,undefined],
    ['admin-expired',401,undefined,'ADMIN_UNAUTHORIZED'],
    ['valid',200,true,undefined],
  ]){
    const res=response();
    await academicSessionHandler(request('GET',mode),res);
    assert.equal(res.statusCode,status);
    assert.equal(res.payload?.authenticated,authenticated);
    assert.equal(res.payload?.error?.code,code);
  }
});

test('M-039 gate re-locks secondary access and preserves primary admin navigation',()=>{
  const gate=readFileSync(new URL('../src/features/admin/academic/AcademicAccessGate.jsx',import.meta.url),'utf8');
  const app=readFileSync(new URL('../src/features/admin/AdminApp.jsx',import.meta.url),'utf8');
  const panel=readFileSync(new URL('../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.match(gate,/classifyProtectedUnauthorized\(failure\)/);
  assert.match(gate,/if\(kind==='academic'\)\{/);
  assert.match(gate,/setStatus\('anonymous'\)/);
  assert.match(gate,/epochRef\.current!==sessionEpoch/);
  assert.match(gate,/setInterval\(refreshAcademicSession,60_000\)/);
  assert.match(gate,/window\.addEventListener\('focus',onFocus\)/);
  assert.match(gate,/document\.addEventListener\('visibilitychange',onVisibility\)/);
  assert.match(gate,/if\(result\.authenticated!==true\)/);
  assert.match(gate,/if\(cancelled\|\|epochRef\.current!==expectedEpoch\)return/);
  assert.match(gate,/typeof children==='function'\?children\(protectedRequestUnauthorized\)/);
  assert.match(app,/onSessionExpired=\{onProtectedSessionExpired\}/);
  assert.match(panel,/e\.code=data\.error\?\.code\|\|'REQUEST_FAILED'/);
  assert.match(panel,/onSessionExpired\?\.\(e\)/);
});

test('M-039 academic views forward real 401 errors, rather than untyped logout signals',()=>{
  const paths=[
    '../src/features/admin/reports/AdminStudentReportPreviewPage.jsx',
    '../src/features/admin/academic/AdminAcademicProfilePage.jsx',
    '../src/features/admin/academic/AdminAttitudesPage.jsx',
    '../src/features/admin/counselor/AdminCounselorPage.jsx',
  ];
  for(const path of paths){
    const file=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(file,/onSessionExpired\?\.\(\)/,path);
    assert.match(file,/onSessionExpired\?\.\(err\)/,path);
  }
});
