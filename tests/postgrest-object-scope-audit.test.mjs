import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {makeStaffSessionStore} from '../server/api/_lib/staffSessionStore.js';
import {makeAcademicObjectScopeStore}
  from '../server/api/_lib/staffAcademicObjectScope.js';
const base=String(process.env.JG_POSTGREST_TEST_BASE||'');
const key=String(process.env.JG_POSTGREST_TEST_JWT_SECRET||'');
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||key.length<32)
  throw Error('M049_ONLY_EPHEMERAL_POSTGREST');
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const signed=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',iat:now,exp:now+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',key).update(signed).digest('base64url');
const rest=(path,options={})=>fetch(base+'/'+path,{
  ...options,redirect:'manual',headers:{...options.headers,Authorization:'Bearer '+jwt},
});
const sessions=makeStaffSessionStore({rest});
const scopes=makeAcademicObjectScopeStore({rest});
const A='20000000-0000-4000-8000-000000000071';
const B='20000000-0000-4000-8000-000000000072';
const ADMIN='47000000-0000-4000-8000-000000000001';
const AUDITOR='47000000-0000-4000-8000-000000000002';
const ARC_A='49000000-0000-4000-8000-000000000001';
const ARC_B='49000000-0000-4000-8000-000000000002';
const digest=()=>crypto.randomBytes(32).toString('hex');
test('M049 real DB enforces object ownership and distinct staff grants',async()=>{
  const admin=digest(),auditor=digest();
  assert.equal(await sessions.issue(admin,ADMIN),true);
  assert.equal(await sessions.issue(auditor,AUDITOR),true);
  assert.equal(await scopes.authorize(admin,'student',A,'read'),true);
  assert.equal(await scopes.authorize(admin,'student',B,'read'),false);
  assert.equal(await scopes.authorize(auditor,'student',B,'read'),true);
  assert.equal(await scopes.authorize(auditor,'student',B,'write'),false);
  assert.equal(await scopes.authorize(admin,'draft_archive',ARC_A,'export'),true);
  assert.equal(await scopes.authorize(admin,'draft_archive',ARC_B,'export'),false);
  assert.equal(await scopes.authorize(auditor,'draft_archive',ARC_B,'export'),false);
  assert.equal((await scopes.readNote(admin,A)).note,'M049_TEST_ONLY_A');
  assert.equal(await scopes.readNote(admin,B),null);
  assert.equal((await scopes.readNote(auditor,B)).note,'M049_TEST_ONLY_B');
  assert.equal(await scopes.saveNote(admin,B,'m049-reject-student','DENY'),null);
  assert.equal(await scopes.saveNote(auditor,B,'m049-reject-auditor','DENY'),null);
  assert.equal(await sessions.revoke(admin),true);
  assert.equal(await scopes.authorize(admin,'student',A,'read'),false);
  assert.equal(await sessions.revoke(auditor),true);
});
