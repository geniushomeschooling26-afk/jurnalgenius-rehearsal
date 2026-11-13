// M-084: test-only trusted PostgreSQL digest provenance via internal PostgREST.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
  process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
  process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M084_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const issued=Math.floor(Date.now()/1000);
const signing=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:issued,exp:issued+1800});
const jwt=signing+'.'+crypto.createHmac('sha256',secret).update(signing).digest('base64url');

async function rpc(snapshot,claimedHash=null,{anonymous=false}={}){
  const response=await fetch(base+'/rpc/m084_postgres_snapshot_digest',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{
      ...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      'Content-Type':'application/json',
    },
    body:JSON.stringify({p_snapshot:snapshot,p_claimed_hash:claimedHash}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}

const snapshot={
  warning:'Draf fiktif — tidak diterbitkan',
  nested:{name:'Siswa uji',month:'2026-03',version:2},
  activities:[{score:87.5,attendance:'Hadir'},{score:null,attendance:'Izin'}],
  label:'é 明日 🌼',
};

test('M-084 PostgreSQL computes SHA-256 of its own serialization, not the caller claim',async()=>{
  const r=await rpc(snapshot);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.body.success,true,JSON.stringify(r));
  assert.equal(r.body.encoding,'postgresql16-jsonb-text');
  assert.match(r.body.hash,/^[a-f0-9]{64}$/);
  const encoded=Buffer.from(r.body.serialized,'utf8');
  assert.equal(encoded.length,r.body.bytes);
  assert.equal(crypto.createHash('sha256').update(encoded).digest('hex'),
    r.body.hash,'M084_DB_HASH_DID_NOT_MATCH_ITS_SERIALIZATION');
  const accepted=await rpc(snapshot,r.body.hash);
  assert.equal(accepted.status,200,JSON.stringify(accepted));
  assert.equal(accepted.body.hash,r.body.hash);
  assert.equal(accepted.body.success,true);
});

test('M-084 reordering JSON keys is stable; changing bytes rejects a forged claim',async()=>{
  const first=await rpc(snapshot);
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(first.body.success,true);
  const reordered={
    label:snapshot.label,
    activities:snapshot.activities.map(x=>({
      attendance:x.attendance,score:x.score,
    })),
    nested:{version:2,month:'2026-03',name:'Siswa uji'},
    warning:snapshot.warning,
  };
  const identical=await rpc(reordered);
  assert.equal(identical.status,200,JSON.stringify(identical));
  assert.equal(identical.body.hash,first.body.hash,
    'M084_JSONB_OBJECT_KEY_ORDER_WAS_NOT_STABLE');

  const modified={...snapshot,nested:{...snapshot.nested,version:3}};
  const mutated=await rpc(modified);
  assert.equal(mutated.status,200,JSON.stringify(mutated));
  assert.notEqual(mutated.body.hash,first.body.hash);
  const spoofed=await rpc(modified,first.body.hash);
  assert.equal(spoofed.status,200,JSON.stringify(spoofed));
  assert.deepEqual(spoofed.body,{success:false,code:'HASH_MISMATCH'});
  const fake=await rpc(snapshot,'f'.repeat(64));
  assert.equal(fake.status,200,JSON.stringify(fake));
  assert.deepEqual(fake.body,{success:false,code:'HASH_MISMATCH'});
});

test('M-084 malformed input and anonymous digest access are rejected',async()=>{
  for(const invalid of [null,[],0,'text']){
    const r=await rpc(invalid);
    assert.equal(r.status,200,JSON.stringify(r));
    assert.deepEqual(r.body,{success:false,code:'INVALID_INPUT'});
  }
  const anonymous=await rpc(snapshot,null,{anonymous:true});
  assert.ok([401,403,404].includes(anonymous.status),
    'M084_ANONYMOUS_DIGEST_RPC_ALLOWED: HTTP '+anonymous.status);
});
