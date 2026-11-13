import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingHashEnvName, validateStagingPassword } from '../scripts/hash-staging-password.mjs';
import { createAdminPasswordHash, verifyAdminPassword } from '../server/api/_lib/adminPassword.js';

test('each staging login role maps to its existing server variable',()=>{
  assert.equal(stagingHashEnvName('admin'),'ADMIN_PASSWORD_HASH');
  assert.equal(stagingHashEnvName('academic'),'ACADEMIC_ADMIN_PASSWORD_HASH');
  assert.equal(stagingHashEnvName('counselor'),'COUNSELOR_PASSWORD_HASH');
  for(const role of ['production','',null,'teacher','root'])
    assert.throws(()=>stagingHashEnvName(role),/Choose admin/);
});
test('staging password prompt requires strong minimum and does not accept empty',()=>{
  for(const value of ['','notsecure',undefined,null,1234])
    assert.throws(()=>validateStagingPassword(value),/unique 12/);
  assert.equal(validateStagingPassword('unique-staging-only-long-passphrase'),
    'unique-staging-only-long-passphrase');
});
test('generated hashes work across admin, academic and counselor login paths',()=>{
  for(const role of ['admin','academic','counselor']){
    const password='unique-test-staging-'+role+'-123';
    const hash=createAdminPasswordHash(validateStagingPassword(password));
    assert.ok(hash.startsWith('scrypt-v1:'));
    assert.equal(verifyAdminPassword(password,hash),true);
    assert.equal(verifyAdminPassword('wrong',hash),false);
  }
});
