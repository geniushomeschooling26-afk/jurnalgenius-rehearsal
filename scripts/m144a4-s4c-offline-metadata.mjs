// Pure synthetic fixture comparator. No network, no hosted credentials or approval.
import {readFileSync} from 'node:fs';
import {createHash,createPublicKey} from 'node:crypto';
import {isDeepStrictEqual as eq} from 'node:util';
import {authOnlyReady,exactStaffOidcTarget} from '../server/api/_lib/staffOidcAuthOnlyM144A4.js';
const plan=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a4-s3-hosted-acceptance.json',import.meta.url),'utf8'));
const o=plan.oauth,c=plan.configuration;
const keys=(v,k)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&eq(Object.keys(v).sort(),k.slice().sort());
const arrayHas=(a,v)=>Array.isArray(a)&&a.every(x=>typeof x==='string')&&a.includes(v);
const exactArray=(a,v)=>eq(a,[v]);
const facts=(obj)=>Object.entries(obj).map(([id,pass])=>({id,status:pass===true?'MATCH':'MISMATCH'}));
const b64=v=>typeof v==='string'&&/^[A-Za-z0-9_-]+$/.test(v)&&Buffer.from(v,'base64url').toString('base64url')===v&&Buffer.from(v,'base64url')[0]!==0;
function publicKey(j){
 if(!keys(j,['kty','kid','use','alg','n','e'])||j.kty!=='RSA'||j.use!=='sig'||j.alg!=='RS256'||typeof j.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(j.kid)||!b64(j.n)||!b64(j.e)||j.n.length>1400||j.e!=='AQAB')return null;
 try{const k=createPublicKey({key:{kty:'RSA',n:j.n,e:j.e},format:'jwk'});const bits=k.asymmetricKeyDetails?.modulusLength;if(!bits||bits<2048||bits>8192)return null;return createHash('sha256').update(JSON.stringify({e:j.e,kty:'RSA',n:j.n})).digest('hex');}catch{return null;}
}
const held={hostedAccessAuthorized:false,hostedChecksVerified:0,hostedChecksTotal:13,stagingReady:false,productionReady:false,activateWriters:false,approvedHostedDeployment:false,hostedConfigurationChanged:false};
export function compareSyntheticMetadata(input){
 const sections=[];
 const add=(id,checks)=>{const f=facts(checks);sections.push({id,status:f.every(x=>x.status==='MATCH')?'MATCH':'MISMATCH',facts:f});};
 const top=['fixtureKind','projectRef','providerOrigin','previewOrigin','oidc','oauth','jwks','registration','environment'];
 if(!keys(input,top)||input.fixtureKind!=='SYNTHETIC_OFFLINE_ONLY')return {decision:'STOP',scope:'synthetic_only',sections:[{id:'input_boundary',status:'MISMATCH'}],publicKeyFingerprints:[],...held};
 add('target',{staging_ref:input.projectRef===plan.target.stagingRef,provider_origin:input.providerOrigin===plan.target.providerOrigin,preview_origin:input.previewOrigin===plan.target.previewOrigin});
 const d=input.oidc??{},a=input.oauth??{},r=input.registration??{},j=input.jwks??{};
 add('oidc_discovery',{shape:keys(d,['issuer','authorization_endpoint','token_endpoint','jwks_uri','id_token_signing_alg_values_supported']),issuer:d.issuer===o.issuer,authorization:d.authorization_endpoint===o.authorizationEndpoint,token:d.token_endpoint===o.tokenEndpoint,jwks:d.jwks_uri===o.jwksEndpoint,rs256:arrayHas(d.id_token_signing_alg_values_supported,'RS256')});
 add('oauth_discovery',{shape:keys(a,['issuer','authorization_endpoint','token_endpoint','token_endpoint_auth_methods_supported','code_challenge_methods_supported','grant_types_supported','response_types_supported']),issuer:a.issuer===o.issuer,authorization:a.authorization_endpoint===o.authorizationEndpoint,token:a.token_endpoint===o.tokenEndpoint,public_client:arrayHas(a.token_endpoint_auth_methods_supported,'none'),pkce:arrayHas(a.code_challenge_methods_supported,'S256'),grant:arrayHas(a.grant_types_supported,'authorization_code'),response:arrayHas(a.response_types_supported,'code')});
 add('oauth_registration',{shape:keys(r,['clientType','tokenEndpointAuthMethod','redirectUris','scope','pkceMethod','idTokenSigningAlgorithm','dynamicRegistration','signupPolicy','consentPath']),public_client:r.clientType===o.clientType&&r.tokenEndpointAuthMethod===o.tokenEndpointAuthMethod,redirect:exactArray(r.redirectUris,o.redirectUris[0]),scope:r.scope==='openid',pkce:r.pkceMethod==='S256',signing:r.idTokenSigningAlgorithm==='RS256',registration:r.dynamicRegistration===false,signup:r.signupPolicy===o.signupPolicy,consent:r.consentPath===o.authorizationPath});
 const valid=keys(j,['keys'])&&Array.isArray(j.keys)&&j.keys.length>=1&&j.keys.length<=20;
 const fp=valid?j.keys.map(publicKey):[];
 add('public_jwks',{shape:valid,public_rs256:valid&&fp.every(Boolean),unique_kid:valid&&new Set(j.keys.map(k=>k?.kid)).size===j.keys.length,unique_key:valid&&new Set(fp).size===fp.length});
 // Explicit allowlist of synthetic environment fields only; never read process.env or actual secrets.
 const v=input.environment??{},allowed=[...new Set([...Object.keys(c.serverExact),...Object.keys(c.browserExact),'JG_STAFF_OIDC_CLIENT_ID','VITE_JG_ACADEMIC_AUTH_CLIENT_ID','VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY',...c.mustRemainUnset,...c.additionalHold])];
 const off=[...c.mustRemainUnset,...c.additionalHold];
 add('environment_alignment',{shape:typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k)),exact:Object.entries({...c.serverExact,...c.browserExact}).every(([k,x])=>v[k]===x),client:v.JG_STAFF_OIDC_CLIENT_ID==='synthetic-s4c-client'&&v.VITE_JG_ACADEMIC_AUTH_CLIENT_ID==='synthetic-s4c-client',publishable:v.VITE_JG_ACADEMIC_AUTH_PUBLISHABLE_KEY==='sb_publishable_'+ 'S'.repeat(24),runtime_guard:authOnlyReady(v)&&exactStaffOidcTarget(v),writer_flags:off.every(k=>v[k]===undefined||v[k]==='')});
 const ok=sections.every(s=>s.status==='MATCH');
 return {decision:ok?'SYNTHETIC_MATCH_NO_ACCESS':'STOP',scope:'synthetic_only',sections,publicKeyFingerprints:ok?fp:[],...held};
}
