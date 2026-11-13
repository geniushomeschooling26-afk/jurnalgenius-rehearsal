// E3C4C candidate: one bounded tick, no hosted scheduler or credential discovery.
import {performance} from 'node:perf_hooks';
import {runSheetDeliveryOnce} from './sheetWorkerM143.js';
import {createGoogleSheetDelivery} from './sheetSlotM143.js';
export const SHEET_BUDGET=Object.freeze({tickMs:50000,claimMs:5000,reserveMs:5000,deliveryMs:30000,finishMs:5000,marginMs:5000,leaseMs:60000});
const B=SHEET_BUDGET;
const mono=()=>performance.now();
const err=()=>Error('SHEET_EXECUTION_BUDGET');
async function bounded(fn,ms){
 if(!Number.isFinite(ms)||ms<=0)throw err();
 const c=new AbortController();let timer;
 try{
  return await Promise.race([Promise.resolve().then(()=>{if(c.signal.aborted)throw err();return fn(c.signal);}),new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort(err());reject(err());},Math.floor(ms));})]);
 }finally{clearTimeout(timer);c.abort();}
}
export async function runBudgetedSheetDeliveryOnce({workerToken,journalId=null,rpc,deliver,now=Date.now,monotonic=mono}){
 if(typeof rpc!=='function'||typeof deliver!=='function'||typeof now!=='function'||typeof monotonic!=='function')throw Error('SHEET_BUDGET_CONFIG');
 const started=monotonic();let leaseEnd=null,leaseObservedAt=null,leaseObservedRemaining=0,claimStarted=null,deferred=false;
 const remainingTick=()=>B.tickMs-(monotonic()-started);
 // Never extend the server lease via a wall-clock rollback; cap by elapsed
 // monotonic time since claim request and the lease returned by PostgreSQL.
 const remainingLease=()=>leaseEnd===null?0:Math.min(leaseEnd-now(),leaseObservedRemaining-(monotonic()-leaseObservedAt),B.leaseMs-(monotonic()-claimStarted));
 const available=()=>Math.min(remainingTick(),remainingLease())-B.marginMs;
 const need=ms=>{if(!Number.isFinite(available())||available()<ms){deferred=true;throw err();}};
 const guardedRpc=async(name,args)=>{
  if(name==='m143_sheet_worker'&&args.p_action==='claim'){
   claimStarted=monotonic();
   const result=await bounded(signal=>rpc(name,args,{signal}),Math.min(B.claimMs,remainingTick()));
   if(result?.success===true&&result.job!==null){leaseEnd=Date.parse(result.job?.leaseUntil);leaseObservedAt=monotonic();leaseObservedRemaining=leaseEnd-now();}
   return result;
  }
  if(name==='m143_sheet_reserve'){
   need(B.reserveMs+B.deliveryMs+B.finishMs);
   return bounded(signal=>rpc(name,args,{signal}),B.reserveMs);
  }
  if(name==='m143_sheet_worker'&&['ack','fail'].includes(args.p_action)){
   need(B.finishMs);
   return bounded(signal=>rpc(name,args,{signal}),B.finishMs);
  }
  throw Error('SHEET_BUDGET_RPC');
 };
 const guardedDelivery=async(e,d)=>{
  need(B.deliveryMs+B.finishMs);
  return bounded(signal=>deliver(e,d,{signal}),B.deliveryMs);
 };
 const result=await runSheetDeliveryOnce({workerToken,journalId,rpc:guardedRpc,deliver:guardedDelivery,reserveDestination:true});
 // Never imply delivery or failure was persisted if no safe finish was admitted.
 // A claimed row is recovered through database expiry, not an immediate retry.
 if(deferred&&['reservation_unknown','finish_unknown'].includes(result.state))return {state:'budget_deferred'};
 return result;
}
// The public tick factory does not accept arbitrary destination or journal IDs
// from callers. The host must inject the trusted RPC and pinned transport.
// Each tick claims at most one current revision. DB lease/slot fencing is the
// cross-process guard; busy is merely an in-process overlap guard.
export function createSheetScheduler({mode,workerToken,rpc,spreadsheetId,sheetId,getAccessToken,fetchImpl}={}){
 if(mode!=='isolated-candidate')return async()=>({state:'disabled'});
 if(typeof rpc!=='function')throw Error('SHEET_SCHEDULER_CONFIG');
 const deliver=createGoogleSheetDelivery({mode,spreadsheetId,sheetId,getAccessToken,fetchImpl});
 let busy=false;
 return async function tick(){
  if(busy)return {state:'busy'};
  busy=true;
  try{
   const r=await runBudgetedSheetDeliveryOnce({workerToken,rpc,deliver});
   // Only status/canonical denial code leave the operator tick. Never payload,
   // worker credential, lease, spreadsheet ID, or per-journal identifiers.
   return r.code?{state:r.state,code:r.code}:{state:r.state};
  }finally{busy=false;}
 };
}
