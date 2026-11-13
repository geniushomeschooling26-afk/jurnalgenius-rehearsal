import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {setTimeout as delay} from 'node:timers/promises';
import {workerToken,workerDigest,payload} from './m143n-sheet-transport-data.mjs';
import {staffDigest} from './m143o-sheet-seed.mjs';
import {model,delivery,spreadsheetId,sheetId} from './m143o-sheet-model.mjs';
import {runBudgetedSheetDeliveryOnce} from '../server/api/_lib/sheetSchedulerM143.js';
import {envelopeFromClaim} from '../server/api/_lib/sheetProjectionM143.js';
import {latestSheetProjections} from '../server/api/_lib/sheetSlotM143.js';
const base=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;assert.equal(base,'http://m143-rest:3001');assert.ok(secret?.length>=32);
for(const k of ['SUPABASE_URL','SUPABASE_SECRET_KEY','DATABASE_URL','PGHOST','PGPASSWORD','VERCEL_ENV','GAS_WEB_APP_URL','GAS_API_SECRET'])assert.ok(!process.env[k],k);
function jwt(role){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return a+'.'+b+'.'+createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
const rest=(name,args,role='service_role',signal)=>fetch(base+'/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(role)},body:JSON.stringify(args),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),redirect:'error'});
const rpc=async(name,args,{signal}={})=>{const r=await rest(name,args,'service_role',signal);if(!r.ok)throw Error('RPC_HTTP_'+r.status);return r.json();};
const claim=journalId=>({p_digest:workerDigest,p_action:'claim',p_journal:journalId,p_job:null,p_lease:null,p_revision:null,p_payload_digest:null,p_receipt:null,p_error:null});
const reserve=j=>({p_digest:workerDigest,p_journal:j.journalId,p_job:j.id,p_lease:j.lease,p_revision:j.revision,p_payload_digest:j.digest});
const write=(op,p,rev,req)=>rpc('m104_guarded_journal_write',{p_session_digest:staffDigest,p_operation:op,p_payload:p,p_expected_revision:rev,p_request_id:req});
test('M-143E3B3 actual PostgREST reserve + pinned Sheets API file model, restart recovery, late older delivery, exact latest receipt',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'jg-slot-http-')),file=join(dir,'grid.json');writeFileSync(file,'{}');
 try{
  const p={...payload,sessionKey:'m143o-slot-journal'},created=await write('create',p,0,'m143o-slot-create');assert.equal(created.success,true);const jid=created.journalId;
  let oldEnvelope,oldDestination;const m=model(file);m.lose();
  const lost=await runBudgetedSheetDeliveryOnce({workerToken,journalId:jid,rpc,deliver:async(e,d,opt)=>{oldEnvelope=e;oldDestination=d;return delivery(m)(e,d,opt);}});
  assert.equal(lost.state,'retry');assert.equal(m.count(),1);assert.ok(oldDestination.slot>=0);
  const restarted=model(file);let retry;const deadline=Date.now()+15000;
  do{await delay(400);retry=await runBudgetedSheetDeliveryOnce({workerToken,journalId:jid,rpc,deliver:(e,d,opt)=>{assert.deepEqual(e,oldEnvelope);assert.deepEqual(d,oldDestination);return delivery(restarted)(e,d,opt);}});assert.ok(['idle','delivered'].includes(retry.state),JSON.stringify(retry));}while(retry.state==='idle'&&Date.now()<deadline);
  assert.equal(retry.state,'delivered');assert.equal(restarted.count(),0);
  const p1={...p,originalSessionKey:p.sessionKey,materiPelajaran:'Reserved older',siswa:[p.siswa[0]]};
  assert.equal((await write('replace',p1,0,'m143o-slot-replace')).revision,1);
  const j1=(await rpc('m143_sheet_worker',claim(jid))).job;const a1=reserve(j1);
  for(const role of ['anon','authenticated'])assert.ok((await rest('m143_sheet_reserve',a1,role)).status>=400);
  assert.deepEqual(await rpc('m143_sheet_reserve',{...a1,p_lease:'70000000-0000-4000-8000-000000000143'}),{success:false,code:'SHEET_LEASE_DENIED'});
  const d1=await rpc('m143_sheet_reserve',a1);assert.equal(d1.success,true);assert.deepEqual(await rpc('m143_sheet_reserve',a1),d1);assert.notEqual(d1.slot,oldDestination.slot);
  assert.equal((await write('replace',{...p1,materiPelajaran:'Latest reserved projection'},1,'m143o-slot-latest')).revision,2);
  let d2;const latest=await runBudgetedSheetDeliveryOnce({workerToken,journalId:jid,rpc,deliver:(e,d,opt)=>{d2=d;return delivery(restarted)(e,d,opt);}});assert.equal(latest.state,'delivered');assert.equal(latest.revision,2);assert.notEqual(d2.slot,d1.slot);
  // Simulate a network request admitted before the new revision, completing late.
  await delivery(restarted)(envelopeFromClaim(j1),d1);
  const grid=restarted.load();assert.equal(Object.keys(grid).length,3);
  const view=latestSheetProjections(Object.entries(grid).map(([slot,rows])=>({rows,destination:{spreadsheetId,sheetId,slot:Number(slot)}})));assert.equal(view.length,1);assert.equal(view[0].revision,2);assert.equal(view[0].material,'Latest reserved projection');assert.equal(view[0].students.length,1);
  const stale=await rpc('m143_sheet_worker',{...claim(jid),p_action:'ack',p_job:j1.id,p_lease:j1.lease,p_revision:1,p_payload_digest:j1.digest,p_receipt:j1.id});assert.deepEqual(stale,{success:false,code:'SHEET_SUPERSEDED'});
  assert.deepEqual(await rpc('m143_sheet_reserve',a1),{success:false,code:'SHEET_SUPERSEDED'});
  assert.equal(await rpc('m138_revoke_staff_session',{p_session_digest:staffDigest}),true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
