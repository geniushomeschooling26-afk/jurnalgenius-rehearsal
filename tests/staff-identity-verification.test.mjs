import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import {
  verifyStaffIdToken,resolveActiveStaffIdentity,StaffIdentityError,
} from '../server/api/_lib/staffIdentityVerification.js';

const issuer='https://id.example.test';
const audience='jurnalgenius-academic-staff-client';
const nonce='M043_nonce_for_one_verified_login_0123456789';
const nowMs=Date.parse('2026-10-26T06:00:00Z'),now=Math.floor(nowMs/1000);
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwk=publicKey.export({format:'jwk'});
const kid='m043-test-key-01';
const jwks={keys:[{kty:'RSA',kid,alg:'RS256',use:'sig',n:jwk.n,e:jwk.e}]};
const baseClaims={iss:issuer,sub:'staff-person-0001',aud:audience,nonce,
  iat:now-30,exp:now+600,auth_time:now-120};
const options={issuer,audience,jwks,nonce,nowMs};
function token(claims=baseClaims,header={alg:'RS256',kid,typ:'JWT'},key=privateKey){
  const encoded=[header,claims].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url'));
  return encoded.join('.')+'.'+crypto.sign('RSA-SHA256',Buffer.from(encoded.join('.')),key).toString('base64url');
}
function rejects(value,opts=options){
  assert.throws(()=>verifyStaffIdToken(value,opts),
    error=>error instanceof StaffIdentityError&&error.code==='STAFF_IDENTITY_REJECTED');
}

test('M-043 valid RS256 ID token yields opaque stable, process-branded identity',async()=>{
  const first=verifyStaffIdToken(token(),options);
  const second=verifyStaffIdToken(token(),options);
  assert.deepEqual(first,second);
  assert.match(first.providerSubject,/^oidc:[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(first).includes(baseClaims.sub));
  const staff={id:'43000000-0000-4000-8000-000000000001',
    provider_subject:first.providerSubject,active:true,role:'academic_admin',
    email:'not-an-authz-field@example.invalid'};
  const resolved=await resolveActiveStaffIdentity(first,async subject=>{
    assert.equal(subject,staff.provider_subject);
    return staff;
  });
  assert.equal(resolved.staffId,staff.id);
  assert.equal(resolved.role,'academic_admin');
  assert.equal(resolved.providerSubject,first.providerSubject);
  assert.equal(Object.isFrozen(first),true);
  assert.equal(Object.isFrozen(resolved),true);
});

test('M-043 signatures cannot be forged or replaced by HS256/none/JWK URLs',()=>{
  const valid=token();
  rejects(valid.slice(0,-5)+'abcde');
  const evil=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  rejects(token(baseClaims,undefined,evil.privateKey));
  rejects(token(baseClaims,{alg:'HS256',kid,typ:'JWT'}));
  rejects(token(baseClaims,{alg:'none',kid,typ:'JWT'}));
  rejects(token(baseClaims,{alg:'RS256',kid,typ:'JWT',jku:'https://attacker.invalid/jwks'}));
  rejects(token(baseClaims,{alg:'RS256',kid,typ:'JWT',jwk:jwk}));
  rejects(token(baseClaims,{alg:'RS256',kid,typ:'JWT',crit:['test']}));
  rejects(token(baseClaims,{alg:'RS256',kid:'unknown',typ:'JWT'}));
  rejects(token(baseClaims,{alg:'RS256',kid,typ:'not-an-id-token'}));
  rejects(valid+'.extra');
  rejects('a.b.c');
  rejects('');
  rejects('X'.repeat(18000));
});

test('M-043 strict JWKS: exact one trusted kid, appropriate algorithm, RSA >= 2048',()=>{
  const valid=token();
  rejects(valid,{...options,jwks:{keys:[]}});
  rejects(valid,{...options,jwks:{keys:[...jwks.keys,...jwks.keys]}});
  rejects(valid,{...options,jwks:{keys:[{...jwks.keys[0],use:'enc'}]}});
  rejects(valid,{...options,jwks:{keys:[{...jwks.keys[0],alg:'RS384'}]}});
  rejects(valid,{...options,jwks:{keys:[{...jwks.keys[0],d:'secret'}]}});
  rejects(valid,{...options,jwks:{keys:[{...jwks.keys[0],key_ops:['encrypt']}]}});
  const small=crypto.generateKeyPairSync('rsa',{modulusLength:1024});
  const smallJwk=small.publicKey.export({format:'jwk'});
  const smallToken=token(baseClaims,undefined,small.privateKey);
  rejects(smallToken,{...options,jwks:{keys:[{kid,kty:'RSA',n:smallJwk.n,e:smallJwk.e,alg:'RS256'}]}});
  rejects(valid,{...options,jwks:{keys:new Array(31).fill(jwks.keys[0])}});
});

test('M-043 validates issuer, audience, nonce, subject and token time independently',()=>{
  const cases=[
    {...baseClaims,iss:'https://other-issuer.example.test'},
    {...baseClaims,aud:'a-different-client'},
    {...baseClaims,aud:[audience,'other-client']},
    {...baseClaims,aud:[audience,'other-client'],azp:'other-client'},
    {...baseClaims,nonce:'attacker-controlled-value'},
    {...baseClaims,sub:''},
    {...baseClaims,sub:'bad\nsubject'},
    {...baseClaims,exp:now-90},
    {...baseClaims,iat:now+120},
    {...baseClaims,iat:now-700},
    {...baseClaims,exp:now+4000},
    {...baseClaims,nbf:now+120},
    {...baseClaims,auth_time:now+120},
    {...baseClaims,exp:'not-a-number'},
  ];
  for(const claims of cases)rejects(token(claims));
  rejects(token(),{...options,issuer:'http://id.example.test'});
  rejects(token(),{...options,issuer:'https://id.example.test@evil.invalid'});
  rejects(token(),{...options,issuer:'https://id.example.test?redirect=evil'});
  rejects(token(),{...options,audience:''});
  rejects(token(),{...options,nonce:'too-short'});
  rejects(token(),{...options,nowMs:Number.NaN});
  const multi={...baseClaims,aud:[audience,'another-app'],azp:audience};
  assert.match(verifyStaffIdToken(token(multi),options).providerSubject,/^oidc:/);
  assert.notEqual(verifyStaffIdToken(token({...baseClaims,iss:'https://alt.example.test'}),{
    ...options,issuer:'https://alt.example.test',
  }).providerSubject,verifyStaffIdToken(token(),options).providerSubject);
});

test('M-043 directory is authoritative: inactive/wrong role/missing/forged subject denied',async()=>{
  const identity=verifyStaffIdToken(token(),options);
  const valid={id:'43000000-0000-4000-8000-000000000043',
    provider_subject:identity.providerSubject,active:true,role:'academic_admin'};
  const forbidden=[
    {...valid,active:false},
    {...valid,role:'academic_auditor'},
    {...valid,role:'academic_admin',provider_subject:'oidc:'+'f'.repeat(64)},
    {...valid,id:'not-a-uuid'},
    null,
  ];
  for(const staff of forbidden){
    await assert.rejects(resolveActiveStaffIdentity(identity,async()=>staff),
      StaffIdentityError);
  }
  await assert.rejects(resolveActiveStaffIdentity(identity,async()=>{
    throw new Error('Directory is unavailable');
  }),StaffIdentityError);
  await assert.rejects(resolveActiveStaffIdentity(identity,async()=>valid,'publisher'),
    StaffIdentityError);
  await assert.rejects(resolveActiveStaffIdentity({
    providerSubject:identity.providerSubject,issuer:identity.issuer,
  },async()=>valid),StaffIdentityError);
  await assert.rejects(resolveActiveStaffIdentity(identity,async()=>valid,'academic_auditor'),
    StaffIdentityError);
  assert.equal((await resolveActiveStaffIdentity(identity,async()=>valid)).staffId,valid.id);
});

test('M-043 verifier is not wired into existing login or privileged API routes',()=>{
  const paths=[
    '../server/api/admin/login.js',
    '../server/api/admin/academic-session.js',
    '../server/api/admin/report-draft-archives.js',
    '../server/api/admin/student-report-preview.js',
    '../server/api/admin/counselor-reports/[id]/review.js',
  ];
  for(const path of paths){
    const s=readFileSync(new URL(path,import.meta.url),'utf8');
    assert.doesNotMatch(s,/staffIdentityVerification|verifyStaffIdToken|resolveActiveStaffIdentity/,
      'The M-043 verifier must not create a premature authentication bypass');
  }
});
