// M-144A4-S4D. Synthetic raw JSON boundary; no network, hosted credentials or execution.
import {readFileSync} from 'node:fs';
import {createHash,createPublicKey,verify,constants} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {compareSyntheticMetadata} from './m144a4-s4c-offline-metadata.mjs';
const contract=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a4-s4d-offline-contract.json',import.meta.url),'utf8'));
const policy=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a4-s4a-r1-governance-policy.json',import.meta.url),'utf8'));
const L=contract.limits;
const hold=()=>({...contract.flags,hostedAccessAuthorized:false,hostedChecksVerified:0,hostedChecksTotal:13,gatePromotionAllowed:false,hostedEvidenceEligible:false});
const fail=code=>{throw Error('M144A4_S4D_'+code);};
const check=(v,c)=>{if(!v)fail(c);};
const exact=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&eq(Object.keys(v).sort(),k.slice().sort());
const hash=v=>createHash('sha256').update(v).digest('hex');
const forbidden=new Set(['__proto__','prototype','constructor']);
function scalarUnicode(s){for(let i=0;i<s.length;i++){const n=s.charCodeAt(i);if(n>=0xd800&&n<=0xdbff){const next=s.charCodeAt(++i);if(!(next>=0xdc00&&next<=0xdfff))return false;}else if(n>=0xdc00&&n<=0xdfff)return false;}return true;}
// Parse bytes before constructing values; no reviver (duplicates would already be lost).
export function parseStrictJson(raw){
 check(typeof raw==='string'||Buffer.isBuffer(raw),'INPUT_TYPE');
 check((typeof raw==='string'?Buffer.byteLength(raw,'utf8'):raw.length)<=L.maxBytes,'INPUT_SIZE');
 let s;
 try{s=typeof raw==='string'?raw:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);}catch{fail('UTF8');}
 check(scalarUnicode(s),'UNICODE');
 let i=0,nodes=0;
 const ws=()=>{while(i<s.length&&/[ \t\r\n]/.test(s[i]))i++;};
 function str(){
  check(s[i]==='"','STRING');const start=i++;
  while(i<s.length){
   const c=s[i++];if(c==='"'){let v;try{v=JSON.parse(s.slice(start,i));}catch{fail('STRING');}check(v.length<=L.maxStringUnits&&scalarUnicode(v),'STRING_LIMIT_OR_UNICODE');return v;}
   if(c==='\\'){check(i<s.length,'STRING');const e=s[i++];if(e==='u'){check(/^[0-9a-fA-F]{4}$/.test(s.slice(i,i+4)),'ESCAPE');i+=4;}else check('"\\/bfnrt'.includes(e),'ESCAPE');}
   else check(c.charCodeAt(0)>=32,'CONTROL_CHAR');
  }fail('UNTERMINATED_STRING');
 }
 function value(depth){
  check(depth<=L.maxDepth,'DEPTH');check(++nodes<=L.maxNodes,'NODES');ws();const c=s[i];
  if(c==='{'){
   i++;ws();const o=Object.create(null),seen=new Set();if(s[i]==='}'){i++;return o;}
   while(true){ws();const k=str();check(!forbidden.has(k)&&!seen.has(k),'DUPLICATE_OR_RESERVED_KEY');seen.add(k);check(seen.size<=L.maxObjectKeys,'OBJECT_KEYS');ws();check(s[i++]===':','COLON');o[k]=value(depth+1);ws();const ch=s[i++];if(ch==='}')return o;check(ch===',','OBJECT_SEPARATOR');}
  }
  if(c==='['){i++;ws();const a=[];if(s[i]===']'){i++;return a;}while(true){check(a.length<L.maxArrayItems,'ARRAY_ITEMS');a.push(value(depth+1));ws();const ch=s[i++];if(ch===']')return a;check(ch===',','ARRAY_SEPARATOR');}}
  if(c==='"')return str();
  for(const [literal,v] of [['true',true],['false',false],['null',null]])if(s.startsWith(literal,i)){i+=literal.length;return v;}
  const m=/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(s.slice(i));
  check(m&&m[0].length<=L.maxNumberChars,'NUMBER_OR_TOKEN');i+=m[0].length;const v=Number(m[0]);check(Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v)),'NUMBER_RANGE');return v;
 }
 const result=value(1);ws();check(i===s.length,'TRAILING');return result;
}
// Convert parser's null-prototype objects only after all boundary checks; S4C uses strict object comparisons.
const plain=v=>Array.isArray(v)?v.map(plain):v!==null&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,plain(x)])):v;
const canonicalBytes=(v,max)=>{check(typeof v==='string'&&v.length>0&&v.length<=max&&/^[A-Za-z0-9_-]+$/.test(v),'BASE64URL');const b=Buffer.from(v,'base64url');check(b.length>0&&b.toString('base64url')===v,'BASE64URL');return b;};
export function canonicalPublicJwk(j){
 check(exact(j,['kty','kid','use','alg','n','e'])&&j.kty==='RSA'&&j.use==='sig'&&j.alg==='RS256'&&typeof j.kid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(j.kid),'JWK_SHAPE');
 const n=canonicalBytes(j.n,1400),e=canonicalBytes(j.e,16);
 check(n[0]!==0&&e[0]!==0&&j.e==='AQAB'&&(n[n.length-1]&1)===1,'RSA_INTEGER');
 let key;try{key=createPublicKey({key:{kty:'RSA',n:j.n,e:j.e},format:'jwk'});}catch{fail('RSA_IMPORT');}
 const bits=key.asymmetricKeyDetails?.modulusLength;
 check(key.asymmetricKeyType==='rsa'&&Number.isInteger(bits)&&bits>=L.minRsaBits&&bits<=L.maxRsaBits,'RSA_BITS');
 const exported=key.export({format:'jwk'});check(exported.n===j.n&&exported.e===j.e,'RSA_ROUNDTRIP');
 return {key,kid:j.kid,fingerprint:hash(JSON.stringify({e:j.e,kty:'RSA',n:j.n}))};
}
function keySet(j){
 check(exact(j,['keys'])&&Array.isArray(j.keys)&&j.keys.length>=1&&j.keys.length<=L.maxJwksKeys,'JWKS_SHAPE');
 const entries=j.keys.map(canonicalPublicJwk);check(new Set(entries.map(x=>x.kid)).size===entries.length&&new Set(entries.map(x=>x.fingerprint)).size===entries.length,'JWKS_DUPLICATE');return entries;
}
// Trusted fixture pins are independently supplied, never derived from candidate JWKS.
// Synthetic clock is explicit integer seconds; overlap is [start,end). After end only new key.
function trustedRotation(trust,now){
 check(exact(trust,['kind','old','next','start','end'])&&trust.kind==='SYNTHETIC_PRECOMMITTED_PINS'&&Number.isSafeInteger(now)&&now>=0,'ROTATION_TRUST');
 for(const p of [trust.old,trust.next])check(exact(p,['kid','fingerprint'])&&typeof p.kid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(p.kid)&&typeof p.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(p.fingerprint),'ROTATION_PIN');
 check(trust.old.kid!==trust.next.kid&&trust.old.fingerprint!==trust.next.fingerprint&&Number.isSafeInteger(trust.start)&&Number.isSafeInteger(trust.end)&&trust.start>=0&&trust.end>trust.start&&trust.end-trust.start<=contract.rotation.maxOverlapSeconds,'ROTATION_WINDOW');
 return now<trust.start?[trust.old]:now<trust.end?[trust.old,trust.next]:[trust.next];
}
export function checkSyntheticRotation(jwksRaw,trust,now){
 try{const allowed=trustedRotation(trust,now),entries=keySet(parseStrictJson(jwksRaw));check(entries.length===allowed.length&&allowed.every(p=>entries.some(k=>k.kid===p.kid&&k.fingerprint===p.fingerprint)),'PIN_SUBSTITUTION');return {decision:'SYNTHETIC_MATCH_NO_ACCESS',publicKeyFingerprints:entries.map(k=>k.fingerprint),...hold()};}
 catch{return {decision:'STOP',publicKeyFingerprints:[],...hold()};}
}
// Detached synthetic signature test, not a login/token verifier. Header fixed, no token claims or session evidence.
export function checkSyntheticSignature(jwksRaw,trust,now,headerRaw,message,signature){
 try{check(typeof message==='string'&&message==='JURNALGENIUS_SYNTHETIC_SIGNATURE_V1','SIGNATURE_MESSAGE');const allowed=trustedRotation(trust,now),entries=keySet(parseStrictJson(jwksRaw));
 check(entries.length===allowed.length&&allowed.every(p=>entries.some(k=>k.kid===p.kid&&k.fingerprint===p.fingerprint)),'PIN_SUBSTITUTION');
 const h=parseStrictJson(headerRaw);check(exact(h,['alg','kid','typ'])&&h.alg==='RS256'&&h.typ==='SYNTHETIC'&&typeof h.kid==='string','SIGNATURE_HEADER');
 const k=entries.find(x=>x.kid===h.kid);check(k&&allowed.some(p=>p.kid===k.kid&&p.fingerprint===k.fingerprint),'SIGNATURE_KID');
 const bytes=canonicalBytes(signature,1400);check(verify('RSA-SHA256',Buffer.from(message),{key:k.key,padding:constants.RSA_PKCS1_PADDING},bytes),'SIGNATURE_INVALID');
 return {decision:'SYNTHETIC_SIGNATURE_MATCH_NO_ACCESS',...hold()};
 }catch{return {decision:'STOP',...hold()};}
}
export function compareStrictSyntheticMetadata(raw){
 try{const input=plain(parseStrictJson(raw));check(exact(input,['fixtureKind','projectRef','providerOrigin','previewOrigin','oidc','oauth','jwks','registration','environment'])&&input.fixtureKind==='SYNTHETIC_OFFLINE_ONLY','INPUT_BOUNDARY');const entries=keySet(input.jwks);const r=compareSyntheticMetadata(input);check(r.decision==='SYNTHETIC_MATCH_NO_ACCESS','METADATA_MISMATCH');check(eq(r.publicKeyFingerprints,entries.map(k=>k.fingerprint)),'THUMBPRINT_ALIGNMENT');return {...r,...hold()};}
 catch{return {decision:'STOP',scope:'synthetic_only',sections:[{id:'strict_boundary_or_metadata',status:'MISMATCH'}],publicKeyFingerprints:[],...hold()};}
}
// R1 vocabulary projection only. Deliberately incompatible with actual R1 evidence record.
// Unknown/unobserved facts stay UNAVAILABLE, even if fixture matches.
const MAP={
 oidc_discovery:{section:'oidc_discovery',facts:{issuer_exact:'issuer',authorization_endpoint_exact:'authorization',token_endpoint_exact:'token',jwks_uri_exact:'jwks',rs256_supported:'rs256'}},
 oauth_discovery:{section:'oauth_discovery',facts:{issuer_exact:'issuer',authorization_endpoint_exact:'authorization',token_endpoint_exact:'token',public_client_supported:'public_client',pkce_s256_supported:'pkce'}},
 public_jwks:{section:'public_jwks',facts:{public_keys_only:'public_rs256',rs256_key_available:'public_rs256',kid_unique:'unique_kid'}},
 oauth_settings:{section:'oauth_registration',facts:{public_client:'public_client',token_auth_none:'public_client',exact_single_callback:'redirect',consent_path_match:'consent',scope_openid:'scope',restricted_signup:'signup',dynamic_registration_off:'registration'}},
 environment_alignment:{section:'environment_alignment',facts:{provider_origin_match:'exact',app_origin_match:'exact',issuer_endpoints_match:'exact',client_id_match:'client',public_browser_bindings_match:'exact',runtime_vite_bindings_present:'exact',writer_flags_unset:'writer_flags'}},
 signing_rotation:{section:null,facts:{}}
};
export function buildSyntheticEvidence(raw){
 const result=compareStrictSyntheticMetadata(raw),ok=result.decision==='SYNTHETIC_MATCH_NO_ACCESS';
 const records=policy.operations.map(op=>{const mapping=MAP[op.id],section=mapping&&result.sections.find(s=>s.id===mapping.section);
  const facts=op.facts.map(id=>{const source=mapping?.facts[id],v=source&&section?.facts?.find(f=>f.id===source);return {id,status:source&&!ok?'MISMATCH':v?.status==='MATCH'?'MATCH':'UNAVAILABLE'};});
  const status=facts.some(f=>f.status==='MISMATCH')?'MISMATCH':facts.every(f=>f.status==='MATCH')?'MATCH':'UNAVAILABLE';
  return {kind:'SYNTHETIC_OFFLINE_EVIDENCE_V1',schemaVersion:1,operationId:op.id,gate:op.gate,status,facts,publicKeyFingerprints:ok&&op.id==='public_jwks'?result.publicKeyFingerprints:[],hostedEvidenceEligible:false,gatePromotionAllowed:false};
 });
 return {kind:'SYNTHETIC_OFFLINE_EVIDENCE_V1',decision:ok?'SYNTHETIC_MATCH_NO_ACCESS':'STOP',records,...hold()};
}
// Guard for any future handoff: only rejection exists in S4D, even for arbitrary actual-looking records.
export function rejectHostedEvidencePromotion(){return {decision:'HOSTED_EVIDENCE_PROMOTION_DENIED',...hold()};}
