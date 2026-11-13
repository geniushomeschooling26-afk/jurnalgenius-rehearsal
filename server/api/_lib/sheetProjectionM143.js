// M-143E3B2: exact wire contract. No live Google credentials, URL or default network transport.
import {createHash} from 'node:crypto';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/,TOKEN=/^[A-Za-z0-9_-]{43}$/;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,k)=>obj(v)&&Object.keys(v).sort().join(',')===k;
const uuid=v=>typeof v==='string'&&UUID.test(v),sha=v=>typeof v==='string'&&SHA.test(v);
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
const str=(v,max=900000)=>typeof v==='string'&&v.length<=max;
export const payloadDigest=raw=>createHash('sha256').update(raw,'utf8').digest('hex');
export function sheetWorkerDigest(token){if(typeof token!=='string'||!TOKEN.test(token)||Buffer.from(token,'base64url').length!==32||Buffer.from(token,'base64url').toString('base64url')!==token)throw Error('SHEET_WORKER_CREDENTIAL_INVALID');return payloadDigest('jurnalgenius:sheet-worker:v1:'+token);}
export function decodeProjection(envelope){
 if(!exact(envelope,'digest,jobId,journalId,payload,revision')||!uuid(envelope.jobId)||!uuid(envelope.journalId)||!integer(envelope.revision)||!sha(envelope.digest)||!str(envelope.payload)||Buffer.byteLength(envelope.payload,'utf8')>900000||payloadDigest(envelope.payload)!==envelope.digest)throw Error('SHEET_PROJECTION_INVALID');
 let p;try{p=JSON.parse(envelope.payload);}catch{throw Error('SHEET_PROJECTION_INVALID');}
 if(!exact(p,'date,journalId,material,revision,schema,sessionKey,students,subject,teacher')||p.schema!=='jg-sheet-projection-v1'||p.journalId!==envelope.journalId||p.revision!==envelope.revision||!str(p.sessionKey,140)||!str(p.material)||!str(p.date,10)||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||!Number.isFinite(Date.parse(p.date+'T00:00:00Z'))||new Date(p.date+'T00:00:00Z').toISOString().slice(0,10)!==p.date||!Array.isArray(p.students)||p.students.length<1||p.students.length>100)throw Error('SHEET_PROJECTION_INVALID');
 for(const x of [p.teacher,p.subject])if(!exact(x,'id,name')||!uuid(x.id)||!str(x.name,500))throw Error('SHEET_PROJECTION_INVALID');
 let last='';for(const s of p.students){
  if(!exact(s,'academicNote,attendance,attendanceNote,attitudeNote,category,code,level,name,score,studentId')||!uuid(s.studentId)||s.studentId<=last||!['Hadir','Sakit','Izin','Alpa'].includes(s.attendance)||!['academicNote','attendanceNote','attitudeNote','category','code','level','name'].every(k=>str(s[k]))||(s.score!==null&&(!Number.isFinite(s.score)||s.score<0||s.score>100)))throw Error('SHEET_PROJECTION_INVALID');last=s.studentId;
 }
 return p;
}
export function envelopeFromClaim(j){
 if(!exact(j,'attempt,digest,id,journalId,lease,leaseUntil,payload,revision')||!uuid(j.lease)||!Number.isSafeInteger(j.attempt)||j.attempt<1||!str(j.leaseUntil,80)||!Number.isFinite(Date.parse(j.leaseUntil)))throw Error('SHEET_CLAIM_INVALID');
 const e={jobId:j.id,journalId:j.journalId,revision:j.revision,digest:j.digest,payload:j.payload};decodeProjection(e);return e;
}
export function expectedReceipt(e){return {success:true,jobId:e.jobId,journalId:e.journalId,revision:e.revision,digest:e.digest,receipt:e.jobId};}
export function validReceipt(r,e){const expected=expectedReceipt(e);return exact(r,'digest,jobId,journalId,receipt,revision,success')&&Object.keys(expected).every(k=>r[k]===expected[k]);}
export function validFinish(r,e,state){return exact(r,'jobId,journalId,revision,state,success')&&r.success===true&&r.jobId===e.jobId&&r.journalId===e.journalId&&r.revision===e.revision&&r.state===state;}
export function safeDenial(r){return exact(r,'code,success')&&r.success===false&&['SHEET_WORKER_DENIED','SHEET_LEASE_DENIED','SHEET_SUPERSEDED','INVALID_INPUT'].includes(r.code)?r.code:null;}
