import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
const base=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;assert.equal(base,'http://m143-rest:3001');assert.ok(secret?.length>=32);
for(const k of ['SUPABASE_URL','SUPABASE_SECRET_KEY','DATABASE_URL','PGHOST','PGPASSWORD','VERCEL_ENV','GAS_WEB_APP_URL','GAS_API_SECRET'])assert.ok(!process.env[k],k);
function jwt(role){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return a+'.'+b+'.'+createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
const rest=role=>fetch(base+'/rpc/m143_sheet_operator_health',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(role)},body:'{}',signal:AbortSignal.timeout(15000),redirect:'error'});
test('M-143E3C1 actual PostgREST operator health exact aggregate and browser denial',async()=>{
 for(const role of ['anon','authenticated'])assert.ok((await rest(role)).status>=400);
 const response=await rest('service_role');assert.equal(response.status,200);const h=await response.json();
 assert.deepEqual(Object.keys(h).sort(),['schema','deliveryEnabled','activeWorkers','destinationConfigured','capacity','usedSlots','remainingSlots','reservedSlots','allocationConsistent','sourceJournals','missingCurrentJobs','pendingCurrent','retryCurrent','leasedCurrent','expiredCurrentLeases','deliveredCurrent','claimableCurrent','oldestOutstandingSeconds','supersededJobs','futureJobs','status'].sort());
 assert.equal(h.schema,'jg-sheet-operator-health-v1');assert.equal(h.capacity,500);assert.equal(h.destinationConfigured,true);assert.equal(h.allocationConsistent,true);assert.equal(h.usedSlots+h.remainingSlots,500);assert.equal(h.usedSlots,h.reservedSlots);assert.ok(h.usedSlots>=3);assert.ok(h.deliveredCurrent>=1);assert.ok(h.supersededJobs>=2);assert.equal(h.futureJobs,0);assert.equal(h.sourceJournals,h.missingCurrentJobs+h.pendingCurrent+h.retryCurrent+h.leasedCurrent+h.deliveredCurrent);
 const again=await rest('service_role');assert.equal(again.status,200);const next=await again.json();for(const k of ['sourceJournals','deliveredCurrent','usedSlots','supersededJobs'])assert.equal(next[k],h[k]);
});
