// M-085: canonical JSON bytes vs PostgreSQL JSONB serialization; Docker-only.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {referenceCanonical,referenceDigest} from './m085-js-canonical-reference.mjs';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M085_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const raw=enc({alg:'HS256',typ:'JWT'})+'.'
  +enc({role:'service_role',iat:now,exp:now+1800});
const token=raw+'.'+crypto.createHmac('sha256',secret).update(raw).digest('base64url');
async function rpc(name,data,{anonymous=false}={}){
  const r=await fetch(base+'/rpc/'+name,{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json',
      ...(!anonymous?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(data),
  });
  return {status:r.status,body:await r.json().catch(()=>null)};
}
const source={
  text:'Rapor internal — contoh résumé 🎓 日本語',
  student:{id:'20000000-0000-4000-8000-000000000071',
    code:'M085-FAKE',name:'Siswa Fiktif'},
  readings:[{score:91.5,attendance:'Hadir'},{score:null,attendance:'Izin'}],
  finalized:false,revision:2,
};
const pg=doc=>rpc('m084_postgres_snapshot_digest',{
  p_snapshot:doc,p_claimed_hash:null,
});
const transport=(doc,serialized,hash,options)=>rpc('m085_transport_digest_check',{
  p_snapshot:doc,p_serialized:serialized,p_claimed_hash:hash,
},options);

test('M-085 same JSON value has different Node canonical vs PostgreSQL JSONB text hashes',async()=>{
  const result=await pg(source);
  assert.equal(result.status,200,JSON.stringify(result));
  assert.equal(result.body.success,true,JSON.stringify(result));
  const canonical=referenceCanonical(source);
  const digest=referenceDigest(source);
  assert.equal(crypto.createHash('sha256').update(canonical,'utf8').digest('hex'),digest);
  assert.notEqual(canonical,result.body.serialized,
    'M085_UNEXPECTED_BYTE_EQUALITY');
  assert.notEqual(digest,result.body.hash,
    'M085_CROSS_RUNTIME_HASH_GAP_NOT_REPRODUCED');
  assert.equal(Buffer.byteLength(canonical,'utf8')>canonical.length,true,
    'M085_UNICODE_BYTES_NOT_TESTED');

  const nodeClaim=await rpc('m084_postgres_snapshot_digest',{
    p_snapshot:source,p_claimed_hash:digest,
  });
  assert.equal(nodeClaim.status,200,JSON.stringify(nodeClaim));
  assert.deepEqual(nodeClaim.body,{success:false,code:'HASH_MISMATCH'});
});

test('M-085 PostgreSQL can verify transported Node canonical bytes and JSON equivalence',async()=>{
  const canonical=referenceCanonical(source),digest=referenceDigest(source);
  const verified=await transport(source,canonical,digest);
  assert.equal(verified.status,200,JSON.stringify(verified));
  assert.deepEqual(verified.body,{
    success:true,hash:digest,bytes:Buffer.byteLength(canonical,'utf8'),
    canonicalEnforced:false,
  });
  const invalidHash=await transport(source,canonical,'0'.repeat(64));
  assert.equal(invalidHash.status,200,JSON.stringify(invalidHash));
  assert.deepEqual(invalidHash.body,{success:false,code:'HASH_MISMATCH'});
  const changed={...source,revision:3};
  const stale=await transport(changed,canonical,digest);
  assert.equal(stale.status,200,JSON.stringify(stale));
  assert.deepEqual(stale.body,{success:false,code:'CONTENT_MISMATCH'});
});

test('M-085 transport verification accepts noncanonical JSON: intentional security gap',async()=>{
  const canonical=referenceCanonical(source);
  const pretty=JSON.stringify(source,null,2);
  assert.notEqual(pretty,canonical);
  const alternateHash=crypto.createHash('sha256').update(pretty,'utf8').digest('hex');
  assert.notEqual(alternateHash,referenceDigest(source));
  const accepted=await transport(source,pretty,alternateHash);
  assert.equal(accepted.status,200,JSON.stringify(accepted));
  assert.deepEqual(accepted.body,{
    success:true,hash:alternateHash,bytes:Buffer.byteLength(pretty,'utf8'),
    canonicalEnforced:false,
  });
  // A caller can choose multiple byte spellings for the same JSON value.
  // Do not infer trusted canonicalization from the positive verification above.
});

test('M-085 malformed transported JSON and anonymous calls are rejected',async()=>{
  const malformed=await transport(source,'{"bad":',referenceDigest(source));
  assert.equal(malformed.status,200,JSON.stringify(malformed));
  assert.deepEqual(malformed.body,{success:false,code:'INVALID_SERIALIZED_JSON'});
  const missing=await transport(source,null,referenceDigest(source));
  assert.equal(missing.status,200,JSON.stringify(missing));
  assert.deepEqual(missing.body,{success:false,code:'INVALID_INPUT'});
  for(const name of ['m084_postgres_snapshot_digest','m085_transport_digest_check']){
    const denied=await rpc(name,{}, {anonymous:true});
    assert.ok([401,403,404].includes(denied.status),
      'M085_ANON_DIGEST_RPC_ALLOWED '+name+' HTTP '+denied.status);
  }
});
