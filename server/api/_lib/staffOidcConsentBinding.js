// S3F: signed, browser-bound ticket for an authorization_id obtained by the server.
// Not authentication evidence; M044/M046/M138 still consume/verify/authorize.
import crypto from 'node:crypto';
import {STAFF_OIDC_ATTEMPT_TTL_MS} from './staffOidcAuthorizationFlow.js';
export const CONSENT_BINDING_COOKIE='__Host-jg_staff_consent';
export const CONSENT_BINDING_PATH='/api/admin/staff-oidc/consent-binding';
const OPAQUE=/^[A-Za-z0-9_-]{43}$/;
const ID=/^[A-Za-z0-9_-]{16,256}$/;
const HEX=/^[a-f0-9]{64}$/;
function reject(){throw Error('STAFF_OIDC_CONSENT_BINDING_REJECTED');}
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const sign=(payload,secret)=>crypto.createHmac('sha256',secret).update('jurnalgenius:oidc-consent-binding:v1:'+payload).digest('base64url');
function validSecret(secret){if(typeof secret!=='string'||secret.length<32)reject();}
function configHash(config){
 if(!config||typeof config.issuer!=='string'||typeof config.clientId!=='string'||typeof config.redirectUri!=='string'||typeof config.authorizationEndpoint!=='string')reject();
 return sha(JSON.stringify([config.issuer,config.clientId,config.redirectUri,config.authorizationEndpoint]));
}
function cookie(value,age){return CONSENT_BINDING_COOKIE+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;}
export const clearConsentBindingCookie=()=>cookie('',0);
export function parseConsentBindingCookie(raw){
 if(typeof raw!=='string'||raw.length>4096)return null;
 const hits=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(CONSENT_BINDING_COOKIE+'='));
 return hits.length===1?hits[0].slice(CONSENT_BINDING_COOKIE.length+1):null;
}
export async function bindProviderAuthorization({authorizationUrl,browserBinding,config,secret,nowMs=Date.now(),fetchImpl=globalThis.fetch}={}){
 validSecret(secret);
 if(!OPAQUE.test(browserBinding||'')||!Number.isSafeInteger(nowMs)||typeof fetchImpl!=='function')reject();
 const u=new URL(authorizationUrl),expected=new URL(config.authorizationEndpoint),issuer=new URL(config.issuer),app=new URL(config.redirectUri);
 if(issuer.protocol!=='https:'||expected.href!==issuer.href+'/oauth/authorize'||u.origin!==expected.origin||u.pathname!==expected.pathname||u.username||u.password||u.hash||
    app.protocol!=='https:'||app.pathname!=='/api/admin/staff-oidc/callback'||app.search||app.hash||app.username||app.password)reject();
 const pairs=[...u.searchParams.entries()], keys=pairs.map(([k])=>k);
 if(keys.length!==8||new Set(keys).size!==keys.length||keys.some(k=>!['response_type','scope','client_id','redirect_uri','state','nonce','code_challenge','code_challenge_method'].includes(k)))reject();
 const q=u.searchParams,state=q.get('state');
 if(q.get('response_type')!=='code'||q.get('scope')!=='openid'||q.get('client_id')!==config.clientId||q.get('redirect_uri')!==config.redirectUri||
    q.get('code_challenge_method')!=='S256'||![state,q.get('nonce'),q.get('code_challenge')].every(v=>OPAQUE.test(v||'')))reject();
 const r=await fetchImpl(u.href,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!r||r.status!==302||r.redirected===true||(r.url&&r.url!==u.href))reject();
 const raw=r.headers?.get('location');
 if(typeof raw!=='string'||raw.length>1024||/[\x00-\x20\x7f\\]/.test(raw))reject();
 const loc=new URL(raw);
 if(loc.origin!==app.origin||loc.pathname!=='/oauth/consent'||loc.hash||loc.username||loc.password||!raw.startsWith(app.origin+'/oauth/consent?'))reject();
 const params=[...loc.searchParams.entries()];
 if(params.length!==1||params[0][0]!=='authorization_id'||!ID.test(params[0][1]))reject();
 const authorizationId=params[0][1];
 const claims={authorizationId,state,binding:sha(browserBinding),config:configHash(config),createdAt:nowMs,expiresAt:nowMs+STAFF_OIDC_ATTEMPT_TTL_MS};
 const payload=Buffer.from(JSON.stringify(claims)).toString('base64url');
 return Object.freeze({redirect:loc.href,setCookie:cookie(payload+'.'+sign(payload,secret),STAFF_OIDC_ATTEMPT_TTL_MS/1000)});
}
export function verifyConsentBinding({ticket,browserBinding,config,secret,nowMs=Date.now(),authorizationId,state}={}){
 validSecret(secret);
 if(typeof ticket!=='string'||ticket.length>2048||!OPAQUE.test(browserBinding||'')||!Number.isSafeInteger(nowMs))reject();
 const parts=ticket.split('.');
 if(parts.length!==2||! /^[A-Za-z0-9_-]+$/.test(parts[0])||!OPAQUE.test(parts[1]))reject();
 const expected=sign(parts[0],secret);
 if(!crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(parts[1])))reject();
 let c;try{const b=Buffer.from(parts[0],'base64url');if(b.toString('base64url')!==parts[0])reject();c=JSON.parse(b.toString('utf8'));}catch{reject();}
 if(!c||Object.keys(c).sort().join(',')!=='authorizationId,binding,config,createdAt,expiresAt,state'||
   !ID.test(c.authorizationId||'')||!OPAQUE.test(c.state||'')||!HEX.test(c.binding||'')||c.binding!==sha(browserBinding)||c.config!==configHash(config)||
   !Number.isSafeInteger(c.createdAt)||!Number.isSafeInteger(c.expiresAt)||c.expiresAt-c.createdAt!==STAFF_OIDC_ATTEMPT_TTL_MS||nowMs<c.createdAt||nowMs>=c.expiresAt||
   (authorizationId!==undefined&&authorizationId!==c.authorizationId)||(state!==undefined&&state!==c.state))reject();
 return Object.freeze({authorizationId:c.authorizationId,state:c.state});
}
