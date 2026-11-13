// M-088: local-only preview metadata consistency; bypass is intentional.
// Never run against school DB or expose these RPCs outside disposable Docker.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const base=process.env.JG_M077_TEST_BASE;
const secret=process.env.JG_M077_JWT_SECRET;
if(base!=='http://m077-rest:3001'||!secret||secret.length<32||
   process.env.SUPABASE_URL||process.env.SUPABASE_SECRET_KEY||
   process.env.PGHOST||process.env.PGPASSWORD){
  throw Error('M088_DISPOSABLE_INTERNAL_DOCKER_ONLY');
}
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const time=Math.floor(Date.now()/1000);
const signed=enc({alg:'HS256',typ:'JWT'})+'.'+
  enc({role:'service_role',iat:time,exp:time+1800});
const jwt=signed+'.'+crypto.createHmac('sha256',secret)
  .update(signed).digest('base64url');
const student='20000000-0000-4000-8000-000000000071';
const period='2026-05-01';
const warnings=[
  'Pratinjau internal, BUKAN laporan final untuk orang tua.',
  'Kehadiran berikut dihitung per baris jurnal siswa, BUKAN jumlah sesi resmi; aturan kehadiran dalam sesi belum ditetapkan.',
  'Belum ada nomor sesi pada database jurnal. Skype/Independence juga tidak tercatat sebagai status absensi.',
  'Arti skala sikap A–D dan ketentuan tanda tangan belum disahkan. Nilai kosong tidak diisi otomatis.',
];
const missing=[
  'NIS belum diisi',
  'Kelas belum diisi',
  'Nama orang tua/wali belum diisi',
  'Program akademik belum diisi',
  'Tempat/tanggal lahir belum lengkap',
  'Kontak/alamat wali belum lengkap',
  'Belum ada laporan konselor yang dikirim',
  'Belum ada catatan jurnal untuk siswa dan bulan ini',
  'Enam aspek sikap belum lengkap',
];
async function req(path,{method='GET',data,anonymous=false}={}){
  const response=await fetch(base+'/'+path,{
    method,redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{...(!anonymous?{Authorization:'Bearer '+jwt}:{}),
      ...(data?{'Content-Type':'application/json'}:{})},
    ...(data?{body:JSON.stringify(data)}:{}),
  });
  return {status:response.status,body:await response.json().catch(()=>null)};
}
const rpc=(name,data)=>req('rpc/'+name,{method:'POST',data});
const april='student_report_draft_archives?student_id=eq.'+student+
  '&report_month=eq.2026-04-01&select=snapshot_data,snapshot_hash';
const may='student_report_draft_archives?student_id=eq.'+student+
  '&report_month=eq.'+period+
  '&select=snapshot_data,snapshot_hash,status&order=snapshot_hash.asc';
const archive=data=>rpc('m088_archive_with_metadata_guard',{
  p_student_id:student,p_month:period,p_snapshot:data,
});
let valid=null;
async function read(path){
  const r=await req(path);
  assert.equal(r.status,200,JSON.stringify(r));
  assert.ok(Array.isArray(r.body));
  return r.body;
}

test('M-088 metadata rules match preview policy; guarded DB-origin archive creates and reuses',async()=>{
  const before=await read(april);
  assert.equal(before.length,3,'M088_REQUIRES_M087_THREE_APRIL_ARCHIVES');
  const original=before.find(x=>Array.isArray(x.snapshot_data?.warnings)
    && x.snapshot_data.warnings.length===1);
  assert.ok(original,'M088_ORIGINAL_SNAPSHOT_NOT_FOUND');
  valid=structuredClone(original.snapshot_data);
  valid.month='2026-05';
  valid.attitudes.month='2026-05';
  valid.missing=[...missing];
  valid.warnings=[...warnings];

  const expected=await rpc('m088_expected_metadata',{p_snapshot:valid});
  assert.equal(expected.status,200,JSON.stringify(expected));
  assert.deepEqual(expected.body,{success:true,missing,warnings},
    'M088_PREVIEW_METADATA_POLICY_PARITY_FAILED');

  const created=await archive(valid);
  assert.equal(created.status,200,JSON.stringify(created));
  assert.equal(created.body.success,true,JSON.stringify(created));
  assert.equal(created.body.status,'created');
  assert.match(created.body.snapshotHash,/^[a-f0-9]{64}$/);

  const again=await archive(valid);
  assert.equal(again.status,200,JSON.stringify(again));
  assert.equal(again.body.status,'reused');
  assert.equal(again.body.id,created.body.id);
  const stored=await read(may);
  assert.equal(stored.length,1);
  assert.equal(stored[0].snapshot_hash,created.body.snapshotHash);
  assert.deepEqual(stored[0].snapshot_data,valid);
});

test('M-088 rejects invented/reordered metadata, while direct M-086 remains bypassable',async()=>{
  assert.ok(valid,'prior M-088 create test required');
  const invented=structuredClone(valid);
  invented.warnings.push('M088 invented metadata accepted only via bypass');
  invented.missing.push('M088 invented missing field');
  const blocked=await archive(invented);
  assert.equal(blocked.status,200,JSON.stringify(blocked));
  assert.deepEqual(blocked.body,{success:false,code:'METADATA_MISMATCH'});

  const reordered=structuredClone(valid);
  reordered.missing.reverse();
  const rejectedOrder=await archive(reordered);
  assert.equal(rejectedOrder.status,200,JSON.stringify(rejectedOrder));
  assert.deepEqual(rejectedOrder.body,{success:false,code:'METADATA_MISMATCH'});

  const unprotected=await rpc('m086_archive_with_db_digest',{
    p_student_id:student,p_month:period,p_snapshot:invented,
  });
  assert.equal(unprotected.status,200,JSON.stringify(unprotected));
  assert.equal(unprotected.body.success,true,JSON.stringify(unprotected));
  assert.equal(unprotected.body.status,'created');
  const stored=await read(may);
  assert.equal(stored.length,2,'M088_UNGUARDED_METADATA_BYPASS_NOT_REPRODUCED');
  assert.notEqual(stored[0].snapshot_hash,stored[1].snapshot_hash);
  assert.deepEqual(stored.find(x=>x.snapshot_hash===unprotected.body.snapshotHash)
    .snapshot_data,invented);
});

test('M-088 source tamper, malformed metadata sources and anonymous access rejected',async()=>{
  assert.ok(valid,'prior M-088 create test required');
  const wrongStudent=structuredClone(valid);
  wrongStudent.student.name='M088 UNTRUSTED STUDENT';
  const studentReject=await archive(wrongStudent);
  assert.equal(studentReject.status,200,JSON.stringify(studentReject));
  assert.deepEqual(studentReject.body,{success:false,code:'STUDENT_CHANGED'});

  const bad=await rpc('m088_expected_metadata',{p_snapshot:[]});
  assert.equal(bad.status,200,JSON.stringify(bad));
  assert.deepEqual(bad.body,{success:false,code:'INVALID_SNAPSHOT'});

  const unexpected=structuredClone(valid);
  unexpected.warnings=[{not:'text'}];
  const shape=await archive(unexpected);
  assert.equal(shape.status,200,JSON.stringify(shape));
  assert.deepEqual(shape.body,{success:false,code:'METADATA_MISMATCH'});

  for(const path of ['rpc/m088_expected_metadata',
    'rpc/m088_archive_with_metadata_guard']){
    const anon=await req(path,{method:'POST',data:{},anonymous:true});
    assert.ok([401,403,404].includes(anon.status),
      'M088_ANON_METADATA_RPC_ALLOWED: '+path+' '+anon.status);
  }
  assert.equal((await read(may)).length,2);
});
