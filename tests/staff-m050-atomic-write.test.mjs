import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeAcademicObjectScopeStore}
  from '../server/api/_lib/staffAcademicObjectScope.js';

const digest='a'.repeat(64);
const studentId='20000000-0000-4000-8000-000000000071';
const body={studentId,revision:2,status:'created'};
function adapter(value){
  let calls=0,request=null;
  const store=makeAcademicObjectScopeStore({
    rest:async(path,options)=>{
      calls++;request={path,options};
      return {ok:true,status:200,json:async()=>value};
    },
  });
  return {store,calls:()=>calls,request:()=>request};
}
test('M-050 adapter calls only approved atomic, optimistic DB RPC',async()=>{
  const a=adapter(body);
  const result=await a.store.saveNoteOnce(digest,studentId,
    'm050-unit-123456',1,'Synthetic note');
  assert.deepEqual(result,body);
  assert.ok(Object.isFrozen(result));
  const {path,options}=a.request();
  assert.equal(path,'rpc/m050_save_synthetic_note_once');
  assert.equal(options.method,'POST');
  const sent=JSON.parse(options.body);
  assert.deepEqual(sent,{
    p_session_digest:digest,p_student_id:studentId,
    p_request_id:'m050-unit-123456',p_expected_revision:1,p_note:'Synthetic note',
  });
  assert.equal(a.calls(),1);
});

test('M-050 adapter rejects invalid input before database connection',async()=>{
  const a=adapter(body);
  for(const args of [
    ['x',studentId,'m050-unit-123456',1,'A'],
    [digest,'bad','m050-unit-123456',1,'A'],
    [digest,studentId,'x',1,'A'],
    [digest,studentId,'m050-unit-123456',-1,'A'],
    [digest,studentId,'m050-unit-123456',1.5,'A'],
    [digest,studentId,'m050-unit-123456',1,''],
    [digest,studentId,'m050-unit-123456',1,'x'.repeat(2001)],
  ])await assert.rejects(a.store.saveNoteOnce(...args),
    /M049_OBJECT_SCOPE_UNAVAILABLE/);
  assert.equal(a.calls(),0);
});

test('M-050 fail-closed response shape, transport failure and SQL conflict',async()=>{
  for(const invalid of [
    {studentId:'20000000-0000-4000-8000-000000000072',revision:2,status:'created'},
    {studentId,revision:2,status:'forbidden'},
    {studentId,revision:1,status:'created'},
    {studentId,revision:'2',status:'created'},
    {studentId,revision:2,status:'created',accessToken:'leak'},
    [],
    false,
  ]){
    const a=adapter(invalid);
    await assert.rejects(a.store.saveNoteOnce(digest,studentId,
      'm050-unit-123456',1,'A'),/M049_OBJECT_SCOPE_UNAVAILABLE/);
  }
  assert.equal(await adapter(null).store.saveNoteOnce(digest,studentId,
    'm050-unit-123456',1,'A'),null);
  const offline=makeAcademicObjectScopeStore({
    rest:async()=>{throw Error('DB is offline');},
  });
  await assert.rejects(offline.saveNoteOnce(digest,studentId,
    'm050-unit-123456',1,'A'),/M049_OBJECT_SCOPE_UNAVAILABLE/);
});

test('M-050 synthetic write remains disconnected from live academic handlers',()=>{
  for(const path of [
    '../server/api/admin/login.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/student-report-preview.js',
    '../server/api/admin/student-profiles/[id].js',
    '../server/api/admin/student-attitudes.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ]){
    const source=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/m050_save_synthetic_note_once|saveNoteOnce/,
      'M-050 must never modify an active school academic route');
  }
});
