import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyStagingTarget,checkStagingReadOnly} from '../scripts/check-academic-staging.mjs';

const allowed={
  baseUrl:'https://jurnal-genius-stage.example.net/',
  expectedHost:'jurnal-genius-stage.example.net',
  productionHost:'jurnal-genius.example.net',
};
test('staging runner rejects unset config and attempts to hit production',()=>{
  assert.throws(()=>verifyStagingTarget({}),/EXPLICITLY/);
  assert.throws(()=>verifyStagingTarget({...allowed,baseUrl:'https://jurnal-genius.example.net/'}),/MISMATCH|PRODUCTION/);
  assert.throws(()=>verifyStagingTarget({...allowed,expectedHost:'jurnal-genius.example.net'}),/MISMATCH|PRODUCTION/);
  assert.throws(()=>verifyStagingTarget({...allowed,productionHost:allowed.expectedHost}),/PRODUCTION/);
});
test('staging runner rejects insecure, path-bearing and credential URLs',()=>{
  for(const baseUrl of [
    'http://jurnal-genius-stage.example.net/',
    'https://user:pass@jurnal-genius-stage.example.net/',
    'https://jurnal-genius-stage.example.net/admin',
    'https://jurnal-genius-stage.example.net/?foo=bar',
    'https://jurnal-genius-stage.example.net:8443/',
  ])assert.throws(()=>verifyStagingTarget({...allowed,baseUrl}),/STAGING_/);
});
test('anonymous smoke sends GET only; no credentials or cookies',async()=>{
  const seen=[];
  const result=await checkStagingReadOnly(allowed,{fetchImpl:async(url,options)=>{
    seen.push({url,options});
    return {status:401,headers:{get:()=> 'application/json; charset=utf-8'}};
  }});
  assert.equal(result.tests,8);
  assert.equal(seen.length,8);
  for(const item of seen){
    assert.equal(item.options.method,'GET');
    assert.equal(item.options.redirect,'manual');
    assert.equal(item.options.headers.Cookie,undefined);
    assert.equal(item.options.headers.Authorization,undefined);
    assert.ok(item.url.startsWith('https://jurnal-genius-stage.example.net/api/'));
  }
});
test('smoke fails if unauthenticated private response unexpectedly succeeds',async()=>{
  await assert.rejects(checkStagingReadOnly(allowed,{fetchImpl:async()=>({
    status:200,headers:{get:()=> 'application/json'},
  })}),/PRIVATE_ROUTE_NOT_DENIED/);
});
test('smoke fails if middleware redirects instead of denying protected API',async()=>{
  await assert.rejects(checkStagingReadOnly(allowed,{fetchImpl:async()=>({
    status:302,headers:{get:()=> 'text/html'},
  })}),/PRIVATE_ROUTE_NOT_DENIED/);
});
