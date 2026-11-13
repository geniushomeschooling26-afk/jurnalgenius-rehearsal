import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchDraftArchiveFile } from '../src/features/admin/reports/draftArchiveDownload.js';

const ID='30000000-0000-4000-8000-000000000044',month='2026-10';
const pdf=new Uint8Array([37,80,68,70,45,49,46,52,10,37,37,69,79,70]);
const xlsx=new Uint8Array([80,75,3,4,14,0,0,0,0,0,70,73,67,84,85,82,69]);
const MIME={
  pdf:'application/pdf',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const args=(format,fetchImpl,extra={})=>({archiveId:ID,month,format,fetchImpl,...extra});
function good(format,overrides={}){
  return new Response(format==='pdf'?pdf:xlsx,{
    status:200,headers:{
      'Content-Type':MIME[format],
      'Content-Disposition':'attachment; filename="../../PRIVATE-USER-SECRET.pdf"',
      ...overrides,
    },
  });
}

test('M-033 download: same-origin fetch, correct MIME and browser-generated draft filenames',async()=>{
  for(const format of ['pdf','xlsx']){
    let requests=0;
    const file=await fetchDraftArchiveFile(args(format,async(url,opts)=>{
      requests++;
      assert.equal(url,'/api/admin/report-draft-archives/'+ID+'/export?format='+format);
      assert.equal(opts.method,'GET');
      assert.equal(opts.cache,'no-store');
      assert.equal(opts.credentials,'same-origin');
      assert.equal(opts.redirect,'error');
      assert.equal(opts.headers.Accept,MIME[format]);
      return good(format);
    }));
    assert.equal(requests,1);
    assert.equal(file.blob.size,format==='pdf'?pdf.length:xlsx.length);
    assert.equal(file.filename,'JurnalGenius-DRAF-'+month+'-'+ID.slice(0,8)+'.'+format);
    assert.ok(!file.filename.includes('PRIVATE-USER'));
  }
});
test('M-033 download: fail closed before network for invalid IDs, months and formats',async()=>{
  let calls=0;
  const spy=async()=>{calls++;return good('pdf');};
  for(const bad of [
    {archiveId:'../../../api/admin'},
    {month:'2026-13'}, {month:'2026-10/2027'}, {format:'exe'},
  ]){
    await assert.rejects(fetchDraftArchiveFile({...args('pdf',spy),...bad}),
      error=>error.status===422 && error.code==='DOWNLOAD_PARAMETERS_INVALID');
  }
  assert.equal(calls,0);
});
test('M-033 download: expired/forbidden/missing/corrupt/rate-limited/export-unavailable errors',async()=>{
  for(const [status,code,words] of [
    [401,'ACADEMIC_UNAUTHORIZED','Sesi'],
    [403,'ORIGIN_NOT_ALLOWED','Akses'],
    [404,'DRAFT_ARCHIVE_NOT_FOUND','tidak ditemukan'],
    [409,'DRAFT_ARCHIVE_INTEGRITY_ERROR','Integritas'],
    [429,'RATE_LIMITED','Terlalu banyak'],
    [503,'DRAFT_EXPORT_UNAVAILABLE','sementara'],
  ]){
    const fetchImpl=async()=>new Response(JSON.stringify({
      success:false,message:'Raw internal backend detail',
      error:{code},
    }),{status,headers:{'Content-Type':'application/json'}});
    await assert.rejects(fetchDraftArchiveFile(args('pdf',fetchImpl)),error=>{
      assert.equal(error.status,status);
      assert.equal(error.code,code);
      assert.ok(error.message.includes(words));
      assert.ok(!error.message.includes('backend detail'));
      return true;
    });
  }
});
test('M-033 download: refuse HTML login, corrupt PDF/ZIP, JSON disguised as success and empty file',async()=>{
  for(const [format,response,code] of [
    ['pdf',new Response('<html>login page</html>',{
      headers:{'Content-Type':'text/html'}}),'DOWNLOAD_RESPONSE_INVALID'],
    ['pdf',new Response('{"error":"Forbidden"}',{
      headers:{'Content-Type':'application/pdf'}}),'DOWNLOAD_SIGNATURE_INVALID'],
    ['xlsx',new Response('not zip',{
      headers:{'Content-Type':MIME.xlsx}}),'DOWNLOAD_SIGNATURE_INVALID'],
    ['pdf',new Response(null,{
      headers:{'Content-Type':'application/pdf'}}),'DOWNLOAD_EMPTY'],
    ['xlsx',new Response(new Uint8Array([80,75,3,4,0]),{
      headers:{'Content-Type':'application/pdf'}}),'DOWNLOAD_RESPONSE_INVALID'],
  ]){
    await assert.rejects(fetchDraftArchiveFile(args(format,async()=>response)),
      error=>error.code===code);
  }
});
test('M-033 download: network error and cancellation differ',async()=>{
  await assert.rejects(fetchDraftArchiveFile(args('pdf',async()=>{
    throw new TypeError('Failed to fetch');
  })),error=>error.status===0 && error.code==='DOWNLOAD_NETWORK_ERROR');
  const abort=Object.assign(new Error('user changed student'),{name:'AbortError'});
  await assert.rejects(fetchDraftArchiveFile(args('pdf',async()=>{throw abort;})),error=>error===abort);
});
test('M-033 React page uses state-aware buttons instead of links and cancels old downloads',()=>{
  const panel=readFileSync(new URL(
    '../src/features/admin/reports/DraftArchivesPanel.jsx',import.meta.url),'utf8');
  assert.match(panel,/import \{ fetchDraftArchiveFile, saveDraftArchiveFile \}/);
  assert.match(panel,/downloadTask\.current\?\.abort\(\)/);
  assert.match(panel,/if\(e\?\.status===401\)\{onSessionExpired\?\.\(e\);return;\}/);
  assert.match(panel,/aria-busy=\{downloading===item\.id\+':pdf'\}/);
  assert.match(panel,/aria-busy=\{downloading===item\.id\+':xlsx'\}/);
  assert.doesNotMatch(panel,/<a href=\{'\/api\/admin\/report-draft-archives/);
  assert.match(panel,/Unduh PDF Draf/);
  assert.match(panel,/Unduh Excel Draf/);
});
