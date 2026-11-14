import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {generateKeyPairSync,X509Certificate} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {canonicalPublicJwk} from '../../scripts/m144a4-s4d-adversarial-metadata.mjs';
import {rehearseDisposableMetadata,denyTransportEvidencePromotion} from '../../scripts/m144a4-s4e-disposable-transport.mjs';
const load=p=>JSON.parse(readFileSync(new URL('../../'+p,import.meta.url),'utf8'));
const c=load('tests/fixtures/m144a4-s4e-transport-contract.json'),t=c.transport,p=load('tests/fixtures/m144a4-s3-hosted-acceptance.json'),o=p.oauth;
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
function handler(req,res){
 hits.push({url:req.url,method:req.method,headers:{...req.headers}});
 const index=endpoint.indexOf(req.url);if(index<0){res.writeHead(404);res.end();return;}
 const doc=documents()[index],body=json(doc);
 if(mode==='redirect'&&index===0){res.writeHead(302,{Location:'https://'+c.target.productionExcludedRef+'.supabase.co/auth/v1'});res.end();return;}
 if(mode==='same-origin redirect'&&index===0){res.writeHead(307,{Location:t.origin+endpoint[1]});res.end();return;}
 if(mode==='status'&&index===0){res.writeHead(401);res.end();return;}
 if(mode==='timeout'&&index===0)return;
 if(mode==='slow drip'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.write('{');const timer=setInterval(()=>res.write(' '),100);res.on('close',()=>clearInterval(timer));return;}
 if(mode==='truncated'&&index===0){res.writeHead(200,{'Content-Type':'application/json','Content-Length':body.length+20});res.write(body);setTimeout(()=>res.destroy(),30);return;}
 if(mode==='truncated chunked'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.write(body);setTimeout(()=>res.destroy(),30);return;}
 if(mode==='reset'&&index===0){req.socket.destroy();return;}
 if(mode==='content type'&&index===0){res.writeHead(200,{'Content-Type':'text/html'});res.end(body);return;}
 if(mode==='duplicate content type'&&index===0){res.writeHead(200,{'Content-Type':['application/json','text/html']});res.end(body);return;}
 if(mode==='compression'&&index===0){res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip'});res.end(body);return;}
 if(mode==='oversize declared'&&index===0){res.writeHead(200,{'Content-Type':'application/json','Content-Length':65537});res.end('x');return;}
 if(mode==='oversize streamed'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.write('x'.repeat(32768));res.end('x'.repeat(32769));return;}
 if(mode==='cookie'&&index===0){res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':'synthetic-secret=do-not-echo'});res.end(body);return;}
 if(mode==='location header'&&index===0){res.writeHead(200,{'Content-Type':'application/json','Location':'https://foreign.invalid'});res.end(body);return;}
 if(mode==='challenge'&&index===0){res.writeHead(200,{'Content-Type':'application/json','WWW-Authenticate':'Bearer realm="synthetic"'});res.end(body);return;}
 if(mode==='duplicate json'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.end(body.replace('"issuer":','"issuer":"https://foreign.invalid","issuer":'));return;}
 if(mode==='invalid utf8'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.end(Buffer.from([0xc0,0xaf]));return;}
 if(mode==='malformed json'&&index===0){res.writeHead(200,{'Content-Type':'application/json'});res.end('{');return;}
 if(mode==='foreign issuer'&&index===0)doc.issuer='https://foreign.invalid';
 if(mode==='foreign endpoint'&&index===0)doc.token_endpoint='https://foreign.invalid/token';
 if(mode==='private key'&&index===2)doc.keys=[{...old,d:'do-not-echo'}];
 if(mode==='substituted key'&&index===2)doc.keys=[{...foreign,kid:old.kid}];
 if(mode==='retired key'&&index===2)doc.keys=[old,next];
 if(mode==='raw secret'&&index===1)doc.secret='do-not-echo';
 res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(json(doc));
}
async function start(cert=certs.leaf){server=createServer({...cert,minVersion:'TLSv1.2'},handler);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(t.port,t.host,resolve);});}
async function close(){if(!server)return;const s=server;server=null;await new Promise(resolve=>{s.close(resolve);s.closeAllConnections?.();});}
const input=()=>({kind:'SYNTHETIC_CI_TRANSPORT_ONLY',urls:{...urls},tlsTrust:{...trust},rotationTrust:structuredClone(rotationTrust),now});
const hold=r=>{for(const k of ['hostedAccessAuthorized','hostedEvidenceEligible','gatePromotionAllowed','productionReady','stagingReady','activateWriters','approvedHostedDeployment','hostedConfigurationChanged'])assert.equal(r[k],false);assert.equal(r.hostedChecksVerified,0);assert.equal(r.hostedChecksTotal,13);};
const stop=r=>{assert.equal(r.decision,'STOP');hold(r);assert.deepEqual(r.publicKeyFingerprints,[]);assert.deepEqual(r.records,[]);assert.ok(!json(r).includes('do-not-echo'));};
function reset(){mode='normal';now=999;hits=[];}
before(async()=>{assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.GITHUB_REPOSITORY,t.ciRepository);assert.equal(process.env.JG_S4E_LOCAL_FIXTURE,'synthetic-only');dir=mkdtempSync(join(tmpdir(),'s4e-'));makeCerts();await start();});
after(async()=>{await close();if(dir)rmSync(dir,{recursive:true,force:true});});
test('real TLS GET sequence, actual parsed evidence and no credential headers',async()=>{reset();const r=await rehearseDisposableMetadata(input());assert.equal(r.decision,'SYNTHETIC_TRANSPORT_MATCH_NO_ACCESS',json(r));hold(r);assert.deepEqual(hits.map(x=>x.url),endpoint);assert.equal(r.records.length,11);assert.deepEqual(r.publicKeyFingerprints,[pin(old).fingerprint]);for(const hit of hits){assert.equal(hit.method,'GET');assert.deepEqual(Object.keys(hit.headers).sort(),['accept','accept-encoding','connection','host']);assert.equal(hit.headers.host,'127.0.0.1:49175');}for(const v of r.records.filter(x=>!Object.hasOwn(t.endpoints,x.operationId)))assert.equal(v.status,'UNAVAILABLE');assert.equal(r.records.find(x=>x.operationId==='public_jwks').facts.find(x=>x.id==='public_fingerprints_reviewed').status,'UNAVAILABLE');console.log('M144A4_S4E_ACTUAL_TLS_GET_STRICT_EVIDENCE_PASS');});
for(const [name,change] of [
 ['production',x=>x.urls.oidc_discovery='https://'+c.target.productionExcludedRef+'.supabase.co'+endpoint[0]],['staging hosted',x=>x.urls.oidc_discovery=c.target.providerOrigin+endpoint[0]],['foreign endpoint',x=>x.urls.public_jwks='https://foreign.invalid'+endpoint[2]],['foreign path',x=>x.urls.public_jwks=t.origin+'/other'],['query',x=>x.urls.oidc_discovery+='?x=1'],['fragment',x=>x.urls.oidc_discovery+='#x'],['userinfo',x=>x.urls.oidc_discovery=x.urls.oidc_discovery.replace('https://','https://user:pass@')],['alternate port',x=>x.urls.oidc_discovery=x.urls.oidc_discovery.replace('49175','49176')],['alternate host',x=>x.urls.oidc_discovery=x.urls.oidc_discovery.replace('127.0.0.1','localhost')],['HTTP downgrade',x=>x.urls.oidc_discovery=x.urls.oidc_discovery.replace('https:','http:')],['headers injection',x=>x.headers={Authorization:'do-not-echo'}],['method override',x=>x.method='POST'],['proxy injection',x=>x.proxy='https://foreign.invalid'],['hosted kind',x=>x.kind='HOSTED']
])test('preflight zero sockets '+name,async()=>{reset();const x=input();change(x);stop(await rehearseDisposableMetadata(x));assert.equal(hits.length,0);});
for(const env of ['JG_S4E_LOCAL_FIXTURE','GITHUB_REPOSITORY','GITHUB_ACTIONS','SUPABASE_SECRET_KEY','SUPABASE_URL','VERCEL_TOKEN','NODE_TLS_REJECT_UNAUTHORIZED','HTTPS_PROXY','NODE_USE_ENV_PROXY'])test('environment guard '+env,async()=>{reset();const prev=process.env[env];process.env[env]='synthetic-forbidden';try{stop(await rehearseDisposableMetadata(input()));assert.equal(hits.length,0);}finally{if(prev===undefined)delete process.env[env];else process.env[env]=prev;}});
for(const scenario of ['redirect','same-origin redirect','status','timeout','slow drip','truncated','truncated chunked','reset','content type','duplicate content type','compression','oversize declared','oversize streamed','cookie','location header','challenge','duplicate json','invalid utf8','malformed json'])test('real transport rejects '+scenario,async()=>{reset();mode=scenario;const start=Date.now();stop(await rehearseDisposableMetadata(input()));assert.equal(hits.length,1);if(scenario==='timeout'||scenario==='slow drip')assert.ok(Date.now()-start<3500);});
for(const scenario of ['foreign issuer','foreign endpoint','private key','substituted key','raw secret'])test('real fetched metadata rejects '+scenario,async()=>{reset();mode=scenario;stop(await rehearseDisposableMetadata(input()));assert.equal(hits.length,3);});
test('real rotation before, overlap and after; retired key denied',async()=>{for(const n of [999,1000,1059,1060]){reset();now=n;const r=await rehearseDisposableMetadata(input());assert.equal(r.decision,'SYNTHETIC_TRANSPORT_MATCH_NO_ACCESS',json(r));hold(r);assert.equal(r.publicKeyFingerprints.length,n>=1000&&n<1060?2:1);}reset();now=1060;mode='retired key';stop(await rehearseDisposableMetadata(input()));console.log('M144A4_S4E_ACTUAL_FETCH_ROTATION_PASS');});
test('wrong CA and leaf pin reject before HTTP request',async()=>{reset();for(const x of [{...trust,caPem:readFileSync(join(dir,'badca.pem'),'utf8')},{...trust,leafFingerprint256:new X509Certificate(certs.other.cert).fingerprint256}]){stop(await rehearseDisposableMetadata({...input(),tlsTrust:x}));assert.equal(hits.length,0);}});
test('actual certificate identity mismatch even with matching leaf pin',async()=>{reset();await close();try{await start(certs.wrong);stop(await rehearseDisposableMetadata({...input(),tlsTrust:{...trust,leafFingerprint256:new X509Certificate(certs.wrong.cert).fingerprint256}}));assert.equal(hits.length,0);}finally{await close();await start();}});
test('real connection refused and recovery',async()=>{reset();await close();try{stop(await rehearseDisposableMetadata(input()));assert.equal(hits.length,0);}finally{await start();}const r=await rehearseDisposableMetadata(input());assert.equal(r.decision,'SYNTHETIC_TRANSPORT_MATCH_NO_ACCESS');});
test('synthetic transport evidence cannot promote hosted gates',async()=>{reset();const r=await rehearseDisposableMetadata(input());hold(r);for(const v of [r,...r.records,{status:'MATCH',hostedEvidenceEligible:true}]){const d=denyTransportEvidencePromotion(v);assert.equal(d.decision,'HOSTED_EVIDENCE_PROMOTION_DENIED');hold(d);}});
test('immutable exact additions-only successor and protected objects',()=>{const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();assert.equal(git('rev-parse',c.baseline+'^{tree}'),c.baselineTree);assert.deepEqual(git('diff','--no-renames','--name-only',c.baseline,'HEAD').split('\n').sort(),[".github/workflows/m144a4-s4e-disposable-transport.yml","docs/counselor-reports/m144a4-s4e-disposable-transport.md","scripts/m144a4-s4e-disposable-transport.mjs","tests/fixtures/m144a4-s4e-transport-contract.json","tests/hosted-auth/m144a4-s4e-disposable-transport.test.mjs"]);for(const path of [".github/workflows/m144a4-s4e-disposable-transport.yml","docs/counselor-reports/m144a4-s4e-disposable-transport.md","scripts/m144a4-s4e-disposable-transport.mjs","tests/fixtures/m144a4-s4e-transport-contract.json","tests/hosted-auth/m144a4-s4e-disposable-transport.test.mjs"])assert.equal(git('diff','--no-renames','--name-status',c.baseline,'HEAD','--',path),'A\t'+path);for(const [path,blob] of Object.entries(c.protectedObjects)){assert.equal(git('rev-parse',c.baseline+':'+path),blob);assert.equal(git('rev-parse','HEAD:'+path),blob);}assert.equal(git('status','--porcelain'),'');assert.ok(Object.values(c.flags).every(v=>v===false));});
