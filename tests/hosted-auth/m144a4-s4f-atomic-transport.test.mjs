import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {generateKeyPairSync,X509Certificate,createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {canonicalPublicJwk} from '../../scripts/m144a4-s4d-adversarial-metadata.mjs';
import {rehearseAtomicMetadata,denyAtomicEvidencePromotion} from '../../scripts/m144a4-s4f-atomic-transport.mjs';
const load=p=>JSON.parse(readFileSync(new URL('../../'+p,import.meta.url),'utf8'));
const c=load('tests/fixtures/m144a4-s4f-atomic-contract.json'),t=c.transport,p=load('tests/fixtures/m144a4-s3-hosted-acceptance.json'),o=p.oauth;
const endpoint=Object.values(t.endpoints),urls=Object.fromEntries(Object.entries(t.endpoints).map(([k,v])=>[k,t.origin+v]));
const pair=i=>{const {publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});return {...publicKey.export({format:'jwk'}),kid:'synthetic-'+i,alg:'RS256',use:'sig'};};
const [old,next,foreign]=[0,1,2].map(pair);
const pin=k=>({kid:k.kid,fingerprint:canonicalPublicJwk(k).fingerprint});
const rotationTrust={kind:'SYNTHETIC_PRECOMMITTED_PINS',old:pin(old),next:pin(next),start:1000,end:1060};
let dir,server,trust,mode='normal',now=999,hits=[],certs;
const json=v=>JSON.stringify(v);
function documents(){return [{issuer:o.issuer,authorization_endpoint:o.authorizationEndpoint,token_endpoint:o.tokenEndpoint,jwks_uri:o.jwksEndpoint,id_token_signing_alg_values_supported:['RS256']},{issuer:o.issuer,authorization_endpoint:o.authorizationEndpoint,token_endpoint:o.tokenEndpoint,token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],grant_types_supported:['authorization_code'],response_types_supported:['code']},{keys:now<1000?[old]:now<1060?[old,next]:[next]}];}
function openssl(...args){execFileSync('openssl',args,{cwd:dir,stdio:'ignore'});}
function makeCerts(){
 openssl('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=S4E Disposable CA','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign','-keyout','ca.key','-out','ca.pem');
 for(const [name,san] of [['leaf','IP:127.0.0.1'],['wrong','DNS:wrong.invalid'],['other','IP:127.0.0.1']]){
  openssl('req','-newkey','rsa:2048','-nodes','-subj','/CN=S4E Disposable','-keyout',name+'.key','-out',name+'.csr');
  writeFileSync(join(dir,name+'.ext'),'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName='+san+'\n');
  openssl('x509','-req','-in',name+'.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','1','-extfile',name+'.ext','-out',name+'.pem');
 }
 openssl('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Untrusted Disposable CA','-addext','basicConstraints=critical,CA:TRUE','-keyout','badca.key','-out','badca.pem');
 const read=n=>readFileSync(join(dir,n),'utf8');certs=Object.fromEntries(['leaf','wrong','other'].map(n=>[n,{key:read(n+'.key'),cert:read(n+'.pem')}]));
 trust={caPem:read('ca.pem'),leafFingerprint256:new X509Certificate(certs.leaf.cert).fingerprint256};
}

const sockets=new Set(),timers=new Set();
let faultAt=0,fault='none',generation='synthetic-generation-a',overrideDocs=null;
const digest=b=>createHash('sha256').update(b).digest('hex');
const opIds=Object.keys(t.endpoints);
const snapshot=(docs=documents(),gen=generation)=>({kind:'SYNTHETIC_PRECOMMITTED_SNAPSHOT_V1',generation:gen,hashes:Object.fromEntries(opIds.map((id,i)=>[id,digest(json(docs[i]))]))});
const input=()=>({kind:'SYNTHETIC_CI_ATOMIC_ONLY',urls:{...urls},tlsTrust:{...trust},rotationTrust:structuredClone(rotationTrust),now,snapshot:snapshot()});
function later(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);return timer;}
function handler(req,res){
 hits.push({url:req.url,method:req.method,headers:{...req.headers}});
 const i=endpoint.indexOf(req.url),count=hits.length;
 if(i<0){res.writeHead(404);res.end();return;}
 const docs=overrideDocs??documents(),doc=structuredClone(docs[i]),active=count===faultAt?fault:'none';
 let gen=generation,body=json(doc);
 if(active==='generation')gen='synthetic-generation-b';
 if(active==='changed body')body=json({...doc,unexpected:'do-not-echo'});
 if(active==='rotation race')body=json({keys:[old,next]});
 if(active==='redirect'){res.writeHead(302,{Location:'https://'+c.target.productionExcludedRef+'.supabase.co'});res.end();return;}
 if(active==='status'){res.writeHead(503);res.end();return;}
 if(active==='reset'){req.socket.destroy();return;}
 if(active==='timeout')return;
 const headers={'Content-Type':'application/json',[t.snapshotHeader]:gen};
 if(active==='missing generation')delete headers[t.snapshotHeader];
 if(active==='duplicate generation')headers[t.snapshotHeader]=[gen,gen];
 if(active==='truncated'){res.writeHead(200,{...headers,'Content-Length':Buffer.byteLength(body)+20});res.write(body);later(()=>res.destroy(),20);return;}
 if(active==='malformed')body='{';
 if(active==='cookie')headers['Set-Cookie']='synthetic=do-not-echo';
 if(active==='oversize')body='x'.repeat(65537);
 res.writeHead(200,headers);
 if(active==='cert substitution')res.end(body,()=>server.setSecureContext(certs.other));
 else res.end(body);
}
async function start(){
 server=createServer({...certs.leaf,minVersion:'TLSv1.2'},handler);
 server.on('connection',s=>{sockets.add(s);s.once('close',()=>sockets.delete(s));});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(t.port,t.host,resolve);});
}
async function drain(){
 const until=Date.now()+3000;
 while(sockets.size&&Date.now()<until)await new Promise(r=>setTimeout(r,10));
 assert.equal(sockets.size,0,'lingering disposable sockets');
 assert.equal(timers.size,0,'lingering fixture timers');
}
async function close(){
 if(!server)return;const s=server;server=null;
 await new Promise(resolve=>{s.close(resolve);for(const x of sockets)x.destroy();});
}
function reset(){faultAt=0;fault='none';generation='synthetic-generation-a';overrideDocs=null;now=999;hits=[];server.setSecureContext(certs.leaf);}
const hold=r=>{for(const k of ['hostedAccessAuthorized','hostedEvidenceEligible','gatePromotionAllowed','productionReady','stagingReady','activateWriters','approvedHostedDeployment','hostedConfigurationChanged'])assert.equal(r[k],false);assert.equal(r.hostedChecksVerified,0);assert.equal(r.hostedChecksTotal,13);};
const stop=r=>{assert.equal(r.decision,'STOP',json(r));hold(r);assert.deepEqual(r.records,[]);assert.deepEqual(r.publicKeyFingerprints,[]);assert.equal(r.snapshotHashes,undefined);assert.equal(r.retrievedOperations,undefined);assert.ok(!json(r).includes('do-not-echo'));};
const match=r=>{assert.equal(r.decision,'SYNTHETIC_ATOMIC_MATCH_NO_ACCESS',json(r));hold(r);assert.equal(r.sweepsCompleted,2);assert.equal(r.records.length,11);assert.deepEqual(r.retrievedOperations,opIds);};
before(async()=>{assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.GITHUB_REPOSITORY,t.ciRepository);assert.equal(process.env.JG_S4F_LOCAL_FIXTURE,t.ciMarker);dir=mkdtempSync(join(tmpdir(),'s4f-'));makeCerts();await start();});
after(async()=>{try{await close();for(const x of timers)clearTimeout(x);timers.clear();await drain();}finally{if(dir){rmSync(dir,{recursive:true,force:true});assert.equal(existsSync(dir),false);}}console.log('M144A4_S4F_SOCKET_AND_TEMP_CERT_CLEANUP_PASS');});
test('actual six GETs atomic snapshot and cross-document evidence',async()=>{reset();const x=input(),r=await rehearseAtomicMetadata(x);match(r);assert.deepEqual(hits.map(v=>v.url),[...endpoint,...endpoint]);assert.deepEqual(r.snapshotHashes,x.snapshot.hashes);assert.equal(r.snapshotGeneration,x.snapshot.generation);for(const hit of hits){assert.equal(hit.method,'GET');assert.deepEqual(Object.keys(hit.headers).sort(),['accept','accept-encoding','connection','host']);}for(const v of r.records.filter(x=>!opIds.includes(x.operationId)))assert.equal(v.status,'UNAVAILABLE');await drain();console.log('M144A4_S4F_ATOMIC_SIX_GET_SNAPSHOT_PASS');});
for(let stage=1;stage<=6;stage++)for(const scenario of ['status','reset','truncated','timeout','generation','changed body','redirect','cookie'])test('fault stage '+stage+' '+scenario,async()=>{reset();faultAt=stage;fault=scenario;const r=await rehearseAtomicMetadata(input());stop(r);assert.equal(hits.length,stage);await drain();});
for(const scenario of ['missing generation','duplicate generation','malformed','oversize'])test('strict snapshot response rejects '+scenario,async()=>{reset();faultAt=2;fault=scenario;stop(await rehearseAtomicMetadata(input()));assert.equal(hits.length,2);await drain();});
test('rotation race at JWKS in either sweep, no partial evidence',async()=>{for(const stage of [3,6]){reset();faultAt=stage;fault='rotation race';stop(await rehearseAtomicMetadata(input()));assert.equal(hits.length,stage);await drain();}});
test('stable but inconsistent OIDC/OAuth snapshot rejected even with matching precommit',async()=>{reset();const docs=documents();docs[1].issuer='https://foreign.invalid';overrideDocs=docs;const x=input();x.snapshot=snapshot(docs);stop(await rehearseAtomicMetadata(x));assert.equal(hits.length,6);await drain();});
test('stable substituted key rejected even with matching raw snapshot hash',async()=>{reset();const docs=documents();docs[2]={keys:[{...foreign,kid:old.kid}]};overrideDocs=docs;const x=input();x.snapshot=snapshot(docs);stop(await rehearseAtomicMetadata(x));assert.equal(hits.length,6);await drain();});
test('stable duplicate raw JSON rejected even when raw hash matches',async()=>{reset();faultAt=1;fault='malformed';const x=input();x.snapshot.hashes.oidc_discovery=digest('{');stop(await rehearseAtomicMetadata(x));assert.equal(hits.length,1);await drain();});
test('actual rotation phases with pinned complete snapshots',async()=>{for(const n of [999,1000,1059,1060]){reset();now=n;const r=await rehearseAtomicMetadata(input());match(r);assert.equal(r.publicKeyFingerprints.length,n>=1000&&n<1060?2:1);await drain();}});
test('TLS leaf substitution after each of first five responses rejects next handshake',async()=>{for(let stage=1;stage<=5;stage++){reset();faultAt=stage;fault='cert substitution';stop(await rehearseAtomicMetadata(input()));assert.equal(hits.length,stage);await drain();}reset();match(await rehearseAtomicMetadata(input()));await drain();});
test('concurrent independent good and failed snapshots, no shared output state',async()=>{reset();const bad=input();bad.snapshot.hashes.public_jwks='0'.repeat(64);const good=input();const [a,b,c]=await Promise.all([rehearseAtomicMetadata(good),rehearseAtomicMetadata(bad),rehearseAtomicMetadata(input())]);match(a);stop(b);match(c);assert.notEqual(a.records,c.records);a.records[0].status='MUTATED';assert.equal(c.records[0].status,'UNAVAILABLE');assert.equal(hits.length,15);await drain();console.log('M144A4_S4F_CONCURRENT_ISOLATION_PASS');});
test('concurrent transport fault affects only its transaction',async()=>{reset();faultAt=1;fault='reset';const out=await Promise.all([rehearseAtomicMetadata(input()),rehearseAtomicMetadata(input())]);assert.equal(out.filter(r=>r.decision==='STOP').length,1);assert.equal(out.filter(r=>r.decision==='SYNTHETIC_ATOMIC_MATCH_NO_ACCESS').length,1);for(const r of out)r.decision==='STOP'?stop(r):match(r);assert.equal(hits.length,7);await drain();});
test('caller mutation after start cannot alter in-flight trust',async()=>{reset();const x=input(),expected=structuredClone(x.snapshot);const promise=rehearseAtomicMetadata(x);x.snapshot.hashes.public_jwks='0'.repeat(64);x.rotationTrust.old.fingerprint='0'.repeat(64);x.urls.public_jwks='https://foreign.invalid';x.tlsTrust.leafFingerprint256='bad';const r=await promise;match(r);assert.deepEqual(r.snapshotHashes,expected.hashes);await drain();});
test('all targets preflight, wrong snapshot kind and hosted substitution zero sockets',async()=>{reset();for(const mutate of [x=>x.urls.public_jwks=c.target.providerOrigin+endpoint[2],x=>x.urls.oidc_discovery='https://'+c.target.productionExcludedRef+'.supabase.co',x=>x.snapshot.kind='HOSTED',x=>delete x.snapshot.hashes.public_jwks,x=>x.snapshot.hashes.public_jwks='bad',x=>x.headers={Authorization:'do-not-echo'}]){const x=input();mutate(x);stop(await rehearseAtomicMetadata(x));assert.equal(hits.length,0);}await drain();});
test('connection refusal and clean recovery',async()=>{reset();await close();stop(await rehearseAtomicMetadata(input()));assert.equal(hits.length,0);await start();match(await rehearseAtomicMetadata(input()));await drain();});
test('promotion denied for atomic output and actual-looking records',async()=>{reset();const r=await rehearseAtomicMetadata(input());match(r);for(const v of [r,...r.records,{status:'MATCH',hostedEvidenceEligible:true}]){const d=denyAtomicEvidencePromotion(v);assert.equal(d.decision,'HOSTED_EVIDENCE_PROMOTION_DENIED');hold(d);}await drain();});
test('immutable historical evidence and exact additions-only successor',()=>{const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();assert.equal(git('rev-parse',c.baseline+'^{tree}'),c.baselineTree);assert.deepEqual(git('diff','--no-renames','--name-only',c.baseline,'HEAD').split('\n').sort(),[".github/workflows/m144a4-s4f-atomic-transport.yml","docs/counselor-reports/m144a4-s4f-atomic-transport.md","scripts/m144a4-s4f-atomic-transport.mjs","tests/fixtures/m144a4-s4f-atomic-contract.json","tests/hosted-auth/m144a4-s4f-atomic-transport.test.mjs"]);for(const path of [".github/workflows/m144a4-s4f-atomic-transport.yml","docs/counselor-reports/m144a4-s4f-atomic-transport.md","scripts/m144a4-s4f-atomic-transport.mjs","tests/fixtures/m144a4-s4f-atomic-contract.json","tests/hosted-auth/m144a4-s4f-atomic-transport.test.mjs"])assert.equal(git('diff','--no-renames','--name-status',c.baseline,'HEAD','--',path),'A\t'+path);for(const [path,blob] of Object.entries(c.protectedObjects)){assert.equal(git('rev-parse',c.baseline+':'+path),blob);assert.equal(git('rev-parse','HEAD:'+path),blob);}assert.equal(git('status','--porcelain'),'');assert.equal(c.historical.length,3);assert.ok(c.historical.every(x=>x.conclusion==='success'&&x.attempt===1));assert.equal(c.closure.status,'PENDING_CURRENT_CI');assert.equal(c.hostedChecksVerified,0);assert.equal(c.hostedAccessAuthorized,false);assert.ok(Object.values(c.flags).every(v=>v===false));});
