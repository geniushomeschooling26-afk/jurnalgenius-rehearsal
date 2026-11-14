// M-144A4-S4F: CI-only atomic synthetic snapshot. No hosted transport.
import {request} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {X509Certificate,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as eq} from 'node:util';
import {parseStrictJson,checkSyntheticRotation,buildSyntheticEvidence,rejectHostedEvidencePromotion} from './m144a4-s4d-adversarial-metadata.mjs';
const c=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a4-s4f-atomic-contract.json',import.meta.url),'utf8')),t=c.transport;
const plan=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a4-s3-hosted-acceptance.json',import.meta.url),'utf8')),o=plan.oauth,config=plan.configuration;
const hold=()=>({...c.flags,hostedAccessAuthorized:false,hostedChecksVerified:0,hostedChecksTotal:13,hostedEvidenceEligible:false,gatePromotionAllowed:false});
const fail=code=>{throw Error('M144A4_S4F_'+code);};
const check=(x,code)=>{if(!x)fail(code);};
const keys=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&eq(Object.keys(v).sort(),k.slice().sort());
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function validateSnapshot(s){
 check(keys(s,['kind','generation','hashes'])&&s.kind==='SYNTHETIC_PRECOMMITTED_SNAPSHOT_V1'&&typeof s.generation==='string'&&/^[a-z0-9-]{1,64}$/.test(s.generation)&&keys(s.hashes,Object.keys(t.endpoints))&&Object.values(s.hashes).every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)),'SNAPSHOT_TRUST');
}
const FORBIDDEN_ENV=['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ACCESS_TOKEN','SUPABASE_DB_PASSWORD','DATABASE_URL','VERCEL_TOKEN','VERCEL_ENV','VERCEL','NODE_TLS_REJECT_UNAUTHORIZED','NODE_EXTRA_CA_CERTS','NODE_USE_ENV_PROXY','HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy'];
function guard(){
 check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===t.ciRepository&&process.env.JG_S4F_LOCAL_FIXTURE===t.ciMarker&&FORBIDDEN_ENV.every(k=>!process.env[k]),'CI_SCOPE');
}
function validateTarget(operation,url){
 check(Object.hasOwn(t.endpoints,operation)&&typeof url==='string'&&url===t.origin+t.endpoints[operation],'EXACT_ENDPOINT');
}
function tlsOptions(trust){
 check(keys(trust,['caPem','leafFingerprint256'])&&typeof trust.caPem==='string'&&trust.caPem.length<=8192&&/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(trust.leafFingerprint256),'TLS_TRUST');
 const ca=new X509Certificate(trust.caPem);check(ca.ca===true,'TLS_CA');
 return {ca:trust.caPem,rejectUnauthorized:true,minVersion:t.minTls,checkServerIdentity:(host,cert)=>{
  const err=checkServerIdentity(t.host,cert);if(err)return err;
  if(cert.fingerprint256!==trust.leafFingerprint256)return Error('M144A4_S4F_TLS_PIN');
 }};
}
// No caller-supplied headers, agent, request method, resolver, proxy, or credential options.
// Raw bytes remain internal to pipeline; never returned in evidence.
async function retrieve(operation,url,trust,snapshot,deadline){
 guard();validateTarget(operation,url);const tls=tlsOptions(trust);
 return await new Promise((resolve,reject)=>{
  let req,res,timer,done=false;
  const finish=(error,body)=>{if(done)return;done=true;clearTimeout(timer);if(error){res?.destroy();req?.destroy();reject(Error('M144A4_S4F_'+error));}else resolve(body);};
  timer=setTimeout(()=>finish('DEADLINE'),Math.max(0,Math.min(t.deadlineMs,deadline-performance.now())));
  try{
   req=request({hostname:t.host,port:t.port,path:t.endpoints[operation],method:'GET',agent:false,servername:'',...tls,maxHeaderSize:t.maxHeaderBytes,headers:{Accept:'application/json','Accept-Encoding':'identity',Connection:'close'}},response=>{
    res=response;
    // Explicit status and strict headers; no redirect handling or decompression.
    if(res.statusCode!==200)return finish('STATUS');
    const raw=res.rawHeaders.map((x,i)=>i%2===0?x.toLowerCase():null).filter(Boolean);
    for(const k of ['content-type','content-length','content-encoding','transfer-encoding',t.snapshotHeader])if(raw.filter(x=>x===k).length>1)return finish('HEADER_DUPLICATE');
    if(res.headers[t.snapshotHeader]!==snapshot.generation)return finish('SNAPSHOT_GENERATION');
    if(typeof res.headers['content-type']!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(res.headers['content-type']))return finish('CONTENT_TYPE');
    if(res.headers['content-encoding']!==undefined&&res.headers['content-encoding']!=='identity')return finish('CONTENT_ENCODING');
    if(res.headers['set-cookie']!==undefined||res.headers.location!==undefined||res.headers['www-authenticate']!==undefined)return finish('CREDENTIAL_OR_REDIRECT_HEADER');
    const length=res.headers['content-length'],transfer=res.headers['transfer-encoding'];
    if(length!==undefined&&(!/^(0|[1-9]\d*)$/.test(length)||Number(length)>t.maxBytes))return finish('CONTENT_LENGTH');
    if(transfer!==undefined&&(transfer!=='chunked'||length!==undefined))return finish('TRANSFER_ENCODING');
    let total=0;const chunks=[];
    res.on('data',chunk=>{if(done)return;total+=chunk.length;if(total>t.maxBytes)return finish('BODY_LIMIT');chunks.push(chunk);});
    res.on('aborted',()=>finish('TRUNCATED'));res.on('error',()=>finish('RESPONSE_ERROR'));
    res.on('end',()=>{if(!res.complete||length!==undefined&&total!==Number(length))return finish('TRUNCATED');const body=Buffer.concat(chunks,total);if(digest(body)!==snapshot.hashes[operation])return finish('SNAPSHOT_HASH');finish(null,body);});
    res.on('close',()=>{if(!done)finish('TRUNCATED');});
   });
   req.on('error',()=>finish('TRANSPORT_ERROR'));req.end();
  }catch{finish('TRANSPORT_ERROR');}
 });
}
const plain=v=>Array.isArray(v)?v.map(plain):v!==null&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,plain(x)])):v;
const stop=(reason)=>({decision:'STOP',scope:'disposable_ci_atomic_snapshot_only',reason,publicKeyFingerprints:[],records:[],...hold()});
const safeReason=e=>typeof e?.message==='string'&&/^M144A4_S4F_[A-Z_]+$/.test(e.message)?e.message:'M144A4_S4F_METADATA_REJECTED';
// Two ordered sweeps of exactly three GETs. No evidence until the entire snapshot validates.
// Discovery documents contain planned hosted identifiers only as inert synthetic values; never follow them.
export async function rehearseAtomicMetadata(input){
 try{
  check(keys(input,['kind','urls','tlsTrust','rotationTrust','now','snapshot'])&&input.kind==='SYNTHETIC_CI_ATOMIC_ONLY','INPUT_BOUNDARY');
  guard();check(keys(input.urls,Object.keys(t.endpoints)),'URLS');
  // Preflight every target before any socket is opened.
  for(const op of Object.keys(t.endpoints))validateTarget(op,input.urls[op]);
  tlsOptions(input.tlsTrust);validateSnapshot(input.snapshot);
  // All caller-controlled trust material is copied before the first await.
  const snapshot=structuredClone(input.snapshot),rotationTrust=structuredClone(input.rotationTrust),tlsTrust=structuredClone(input.tlsTrust),urls=structuredClone(input.urls),now=input.now;
  const deadline=performance.now()+t.transactionDeadlineMs,docs={};
  for(let sweep=0;sweep<t.sweeps;sweep++)for(const op of Object.keys(t.endpoints)){
   check(performance.now()<deadline,'TRANSACTION_DEADLINE');
   const bytes=await retrieve(op,urls[op],tlsTrust,snapshot,deadline),value=plain(parseStrictJson(bytes));
   if(sweep===0)docs[op]={raw:bytes,value};else check(bytes.equals(docs[op].raw),'SNAPSHOT_CHANGED');
  }
  const rotation=checkSyntheticRotation(docs.public_jwks.raw,rotationTrust,now);
  check(rotation.decision==='SYNTHETIC_MATCH_NO_ACCESS','ROTATION');
  const fixture={fixtureKind:'SYNTHETIC_OFFLINE_ONLY',projectRef:plan.target.stagingRef,providerOrigin:plan.target.providerOrigin,previewOrigin:plan.target.previewOrigin,oidc:docs.oidc_discovery.value,oauth:docs.oauth_discovery.value,jwks:docs.public_jwks.value,registration:{clientType:o.clientType,tokenEndpointAuthMethod:o.tokenEndpointAuthMethod,redirectUris:o.redirectUris,scope:o.scope,pkceMethod:o.pkceMethod,idTokenSigningAlgorithm:o.idTokenSigningAlgorithm,dynamicRegistration:o.dynamicRegistration,signupPolicy:o.signupPolicy,consentPath:o.authorizationPath},environment:{...config.serverExact,...config.browserExact,JG_STAFF_OIDC_CLIENT_ID:'synthetic-s4c-client',VITE_JG_ACADEMIC_AUTH_CLIENT_ID:'synthetic-s4c-client',VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY:'sb_publishable_'+'S'.repeat(24)}};
  const evidence=buildSyntheticEvidence(JSON.stringify(fixture));check(evidence.decision==='SYNTHETIC_MATCH_NO_ACCESS','METADATA');
  // Only three documents actually retrieved; offline registration/env facts are not transport observations.
  const records=evidence.records.map(r=>Object.hasOwn(t.endpoints,r.operationId)?r:{...r,status:'UNAVAILABLE',facts:r.facts.map(f=>({...f,status:'UNAVAILABLE'})),publicKeyFingerprints:[]});
  return {kind:'SYNTHETIC_ATOMIC_TRANSPORT_EVIDENCE_V1',decision:'SYNTHETIC_ATOMIC_MATCH_NO_ACCESS',snapshotGeneration:snapshot.generation,snapshotHashes:{...snapshot.hashes},sweepsCompleted:t.sweeps,scope:'disposable_ci_atomic_snapshot_only',retrievedOperations:Object.keys(t.endpoints),publicKeyFingerprints:rotation.publicKeyFingerprints,records,...hold()};
 }catch(e){return stop(safeReason(e));}
}
export function denyAtomicEvidencePromotion(value){return rejectHostedEvidencePromotion(value);}
