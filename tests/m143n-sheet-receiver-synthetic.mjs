// Test-only receiver. One atomic Map replacement models data+receipt commit.
// This is NOT a Google Sheets adapter or deployment artifact.
import {decodeProjection,expectedReceipt} from '../server/api/_lib/sheetProjectionM143.js';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8'}});
export function createSyntheticSheetReceiver(){
 const records=new Map();
 return Object.freeze({
  apply(envelope){
   let p;try{p=decodeProjection(envelope);}catch{return json({success:false,code:'INVALID_PROJECTION'},422);}
   const existing=records.get(envelope.journalId);
   if(existing&&existing.revision>envelope.revision)return json({success:false,code:'STALE_REVISION'},409);
   if(existing&&existing.revision===envelope.revision){
    if(existing.digest!==envelope.digest||existing.jobId!==envelope.jobId)return json({success:false,code:'REVISION_CONFLICT'},409);
    return json(existing.receipt);
   }
   // Full replacement removes missing members; text is data, not spreadsheet formulas.
   const receipt=expectedReceipt(envelope);
   records.set(envelope.journalId,{revision:envelope.revision,jobId:envelope.jobId,digest:envelope.digest,projection:structuredClone(p),receipt});
   return json(receipt);
  },
  inspect(id){const r=records.get(id);return r?structuredClone(r):null;},
  count(){return records.size;}
 });
}
