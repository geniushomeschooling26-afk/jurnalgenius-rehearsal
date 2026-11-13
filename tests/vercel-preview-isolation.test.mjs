import test from 'node:test';
import assert from 'node:assert/strict';
import { supabaseRest } from '../server/api/_lib/supabase.js';
import { getGasConfig, requireGasConfig } from '../server/api/_lib/gasConfig.js';
import { syncSecretIsValid } from '../server/api/_lib/syncAuth.js';

const STAGING='https://jbalmcdlclnipljkurpe.supabase.co';
const PRODUCTION='https://qsrkbfxhlhmwsekwcxkx.supabase.co';
const fakeKey='sb_secret_fixture-only-not-a-real-credential';
async function withEnv(values,fn) {
  const saved=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));
  const oldFetch=globalThis.fetch;
  try {
    for (const [k,v] of Object.entries(values)) {
      if(v===undefined) delete process.env[k]; else process.env[k]=v;
    }
    return await fn();
  } finally {
    for (const [k,v] of Object.entries(saved)) {
      if(v===undefined) delete process.env[k]; else process.env[k]=v;
    }
    globalThis.fetch=oldFetch;
  }
}

test('Vercel Preview rejects production Supabase URL before any fetch', async()=>{
  await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:PRODUCTION,SUPABASE_SECRET_KEY:fakeKey},async()=>{
    let count=0;
    globalThis.fetch=async()=>{count++;throw Error('DO_NOT_FETCH');};
    await assert.rejects(supabaseRest('teachers?select=id'),/SUPABASE_PREVIEW_PROJECT_MISMATCH/);
    assert.equal(count,0);
  });
});

test('Vercel Preview refuses unknown and deceptive project endpoints',async()=>{
  for(const url of [
    'https://unverified-stage.supabase.co',
    'https://jbalmcdlclnipljkurpe.supabase.co.evil.example',
    'http://jbalmcdlclnipljkurpe.supabase.co',
    'https://jbalmcdlclnipljkurpe.supabase.co/rest/v1',
    'https://jbalmcdlclnipljkurpe.supabase.co?mode=prod',
    'https://user@jbalmcdlclnipljkurpe.supabase.co',
  ])await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:url,SUPABASE_SECRET_KEY:fakeKey},async()=>{
    let count=0;
    globalThis.fetch=async()=>{count++;return {ok:true};};
    await assert.rejects(supabaseRest('teachers?select=id'),/SUPABASE_PREVIEW_PROJECT_MISMATCH|SUPABASE_URL_INVALID/);
    assert.equal(count,0);
  });
});

test('Vercel Preview uses only the designated staging endpoint',async()=>{
  await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:STAGING,SUPABASE_SECRET_KEY:fakeKey},async()=>{
    const seen=[];
    globalThis.fetch=async(url,opts)=>{seen.push({url,opts});return {ok:true,status:200};};
    const res=await supabaseRest('teachers?select=id&limit=1');
    assert.equal(res.status,200);
    assert.equal(seen.length,1);
    assert.equal(seen[0].url,STAGING+'/rest/v1/teachers?select=id&limit=1');
    assert.equal(seen[0].opts.headers.Authorization,undefined);
  });
});

test('Preview never sends records to inherited production Google Apps Script',async()=>{
  await withEnv({
    VERCEL_ENV:'preview',
    GAS_WEB_APP_URL:'https://script.google.com/macros/s/production-fixture/exec',
    GAS_API_SECRET:'test-secret-32-characters-minimum-000000',
  },async()=>{
    const gas=getGasConfig();
    assert.equal(gas.configured,false);
    assert.equal(gas.url,'');
    assert.equal(gas.apiSecret,'');
    assert.throws(()=>requireGasConfig(),/GAS_WEB_APP_URL_MISSING/);
  });
});

test('Production behavior remains unchanged by Preview-only checks',async()=>{
  await withEnv({
    VERCEL_ENV:'production',
    SUPABASE_URL:PRODUCTION,
    SUPABASE_SECRET_KEY:fakeKey,
    GAS_WEB_APP_URL:'https://script.google.com/macros/s/fixture/exec',
    GAS_API_SECRET:'test-secret-32-characters-minimum-000000',
  },async()=>{
    let called=false;
    globalThis.fetch=async(url)=>{called=true;assert.equal(url,PRODUCTION+'/rest/v1/teachers?select=id');return {ok:true,status:200};};
    await supabaseRest('teachers?select=id');
    assert.equal(called,true);
    assert.equal(getGasConfig().configured,true);
  });
});

test('modern Supabase sb_secret key authenticates with apikey only, no invalid Bearer',async()=>{
  await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:STAGING,
    SUPABASE_SECRET_KEY:'sb_secret_synthetic-not-a-real-key'},async()=>{
    let called=false;
    globalThis.fetch=async(url,opts)=>{
      called=true;
      assert.equal(url,STAGING+'/rest/v1/teachers?select=id');
      assert.equal(opts.headers.apikey,'sb_secret_synthetic-not-a-real-key');
      assert.equal(opts.headers.Authorization,undefined);
      return {ok:true,status:200};
    };
    await supabaseRest('teachers?select=id');
    assert.equal(called,true);
  });
});

test('publishable keys cannot be substituted for the privileged server credential',async()=>{
  await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:STAGING,
    SUPABASE_SECRET_KEY:'sb_publishable_not-a-server-credential'},async()=>{
    let called=false;
    globalThis.fetch=async()=>{called=true;return {ok:true,status:200};};
    await assert.rejects(supabaseRest('teachers?select=id'),/SUPABASE_SERVER_KEY_INVALID/);
    assert.equal(called,false);
  });
});

test('Vercel Preview rejects staging placeholders before attempting network request',async()=>{
  await withEnv({VERCEL_ENV:'preview',SUPABASE_URL:STAGING,
    SUPABASE_SECRET_KEY:'STAGING_SECRET_KEY_NOT_CONFIGURED'},async()=>{
    let attempts=0;
    globalThis.fetch=async()=>{attempts++;throw new Error('UNEXPECTED_FETCH');};
    await assert.rejects(supabaseRest('teachers?select=id'),/SUPABASE_PREVIEW_CREDENTIAL_INVALID/);
    assert.equal(attempts,0);
  });
});

test('Google Sheets synchronization webhook is rejected in Preview regardless of header',async()=>{
  const sentinel='fixture-only-webhook-password';
  const request={headers:{'x-jurnal-sync-secret':sentinel}};
  await withEnv({VERCEL_ENV:'preview',SUPABASE_WEBHOOK_SECRET:sentinel},async()=>{
    assert.equal(syncSecretIsValid(request),false);
  });
  await withEnv({VERCEL_ENV:'production',SUPABASE_WEBHOOK_SECRET:sentinel},async()=>{
    assert.equal(syncSecretIsValid(request),true);
  });
});
