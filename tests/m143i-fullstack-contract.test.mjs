import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('M-143D4 isolated real PostgREST browser server, not fixture RPC replies',()=>{
 const s=read('tests/m143i-fullstack-server.mjs');assert.match(s,/remote!=='http:\/\/m143-rest:3001'/);assert.match(s,/fetch\(remote\+'\/'\+path/);assert.match(s,/rpc\/consume_api_rate_limit/);assert.doesNotMatch(s,/limiter:async\(\)=>true|json:async\(\)=>|mockRest|simulated RPC/);for(const n of ['executeTeacherJournalM143','executeCleanReports','executeCounselorLifecycleM141','executeCounselorWriterM140','executePreviewStaffStudentM129List'])assert.ok(s.includes(n));assert.match(s,/\.listen\(4178,'127\.0\.0\.1'\)/);
});
test('M-143D4 browser acceptance isolated from hosted secrets and production gates',()=>{
 const r=read('scripts/m143-clean-rehearsal.sh');assert.match(r,/docker network create --driver bridge --internal/);assert.match(r,/--network "\$network" --shm-size=1g/);assert.match(r,/mcr\.microsoft\.com\/playwright:v1\.56\.1-noble/);assert.match(r,/m143i-fullstack-postcheck\.sql/);assert.doesNotMatch(r,/--publish|-p 3001/);
 const m=JSON.parse(read('db/rehearsal/m143/manifest.json'));for(const k of ['productionReady','stagingReady','activateWriters','approvedHostedDeployment'])assert.equal(m[k],false);
});
