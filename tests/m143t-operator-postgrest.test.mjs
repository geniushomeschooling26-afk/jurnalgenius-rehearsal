import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {enforceRateLimit} from '../server/api/_lib/rateLimit.js';
import {executeOperatorHealthM143,validOperatorHealth} from '../server/api/_lib/operatorHealthM143.js';
import {staffSessionDigestFromRequest} from '../server/api/_lib/staffIndividualSession.js';
import {env,req,response,token,other} from './m143t-operator-harness.mjs';
const base=process.env.JG_M143_TEST_BASE,secret=process.env.JG_M143_JWT_SECRET;assert.equal(base,'http://m143-rest:3001');assert.ok(secret?.length>=32);
for(const k of ['SUPABASE_URL','SUPABASE_SECRET_KEY','DATABASE_URL','PGHOST','PGPASSWORD','VERCEL_ENV'])assert.ok(!process.env[k],k);
function jwt(role){const a=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),b=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return a+'.'+b+'.'+createHmac('sha256',secret).update(a+'.'+b).digest('base64url');}
const rest=(path,o={},role='service_role')=>fetch(base+'/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt(role)},body:o.body,signal:AbortSignal.timeout(15000),redirect:'error'});
async function call(q){const r=response();await executeOperatorHealthM143(q,r,{env,rest,limiter:(q,r,o)=>enforceRateLimit(q,r,o,{consumeRateLimitImpl:async(_q,scope,limit,windowSeconds)=>{const z=await rest('rpc/consume_api_rate_limit',{body:JSON.stringify({p_key:'m143t:'+scope,p_limit:limit,p_window_seconds:windowSeconds})});assert.equal(z.status,200);return z.json();}})});return r;}
test('M-143E3C4B actual PostgREST authorized aggregate, ungranted and revoked denial',async()=>{
 const b=await call(req(token,true));assert.equal(b.statusCode,200,JSON.stringify(b.body));assert.equal((await call(req(other,true))).statusCode,403);
 const q=req(),r=await call(q);assert.equal(r.statusCode,200,JSON.stringify(r.body));assert.equal(validOperatorHealth(r.body.health),true);assert.equal((await call(req(other))).statusCode,403);
 for(const role of ['anon','authenticated'])assert.ok((await rest('rpc/m143_operator_health',{body:JSON.stringify({p_digest:staffSessionDigestFromRequest(q),p_action:'health'})},role)).status>=400);
 const revoked=await rest('rpc/m138_revoke_staff_session',{body:JSON.stringify({p_session_digest:staffSessionDigestFromRequest(q)})});assert.equal(revoked.status,200);assert.equal((await call(q)).statusCode,403);
});
