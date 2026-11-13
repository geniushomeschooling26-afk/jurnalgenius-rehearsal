import {validateDestination} from './sheetSlotM143.js';
// Single iteration only. Caller must supply isolated authorized RPC and receiver transports.
// No HTTP route, scheduler, live GAS fallback, secret logging, or automatic retry.
import {sheetWorkerDigest,envelopeFromClaim,validReceipt,validFinish,safeDenial} from './sheetProjectionM143.js';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
async function receiptBody(r){
 if(!r||r.status!==200||r.ok!==true||r.redirected===true||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(r.headers?.get('content-type')||'')||!r.body?.getReader)return null;
 const reader=r.body.getReader();let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return null;}chunks.push(Buffer.from(value));}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return null;}finally{reader.releaseLock();}
}
export async function runSheetDeliveryOnce({workerToken,journalId=null,rpc,deliver,reserveDestination=false}){
 if(typeof reserveDestination!=='boolean'||typeof rpc!=='function'||typeof deliver!=='function'||(journalId!==null&&(typeof journalId!=='string'||!uuid.test(journalId))))throw Error('SHEET_WORKER_CONFIG_INVALID');
 const digest=sheetWorkerDigest(workerToken);
 const args={p_digest:digest,p_action:'claim',p_journal:journalId,p_job:null,p_lease:null,p_revision:null,p_payload_digest:null,p_receipt:null,p_error:null};
 let claimed;try{claimed=await rpc('m143_sheet_worker',args);}catch{return {state:'claim_unknown'};}
 const denied=safeDenial(claimed);if(denied)return {state:'denied',code:denied};
 if(!exact(claimed,'job,success')||claimed.success!==true)return {state:'claim_unknown'};
 if(claimed.job===null)return {state:'idle'};
 let envelope;try{envelope=envelopeFromClaim(claimed.job);if(journalId!==null&&envelope.journalId!==journalId)throw Error('TARGET');}catch{return {state:'claim_unknown'};}
 let destination=null;
 if(reserveDestination){
  let reserved;try{reserved=await rpc('m143_sheet_reserve',{p_digest:digest,p_journal:envelope.journalId,p_job:envelope.jobId,p_lease:claimed.job.lease,p_revision:envelope.revision,p_payload_digest:envelope.digest});}catch{return {state:'reservation_unknown'};}
  const denial=safeDenial(reserved);if(denial)return {state:'denied',code:denial};
  if(exact(reserved,'code,success')&&reserved.success===false&&['SHEET_DESTINATION_UNCONFIGURED','SHEET_DESTINATION_FULL'].includes(reserved.code))return {state:'destination_blocked',code:reserved.code};
  try{destination=validateDestination(reserved,envelope);}catch{return {state:'reservation_unknown'};}
 }
 let error=null;try{
  const r=await deliver(Object.freeze({...envelope}),destination===null?undefined:Object.freeze({...destination}));
  if(r?.status!==200||r.ok!==true||r.redirected===true)error='RECEIVER_REJECTED';
  else if(!validReceipt(await receiptBody(r),envelope))error='INVALID_RECEIPT';
 }catch{error='TRANSPORT_UNKNOWN';}
 const action=error?'fail':'ack',state=error?'retry':'delivered';
 let result;try{result=await rpc('m143_sheet_worker',{...args,p_action:action,p_journal:envelope.journalId,p_job:envelope.jobId,p_lease:claimed.job.lease,p_revision:envelope.revision,p_payload_digest:envelope.digest,p_receipt:error?null:envelope.jobId,p_error:error});}catch{return {state:'finish_unknown'};}
 const d=safeDenial(result);if(d)return {state:'denied',code:d};
 if(!validFinish(result,envelope,state))return {state:'finish_unknown'};
 return {state,jobId:envelope.jobId,journalId:envelope.journalId,revision:envelope.revision};
}
