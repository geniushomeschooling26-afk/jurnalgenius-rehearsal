// Generate a Jurnal Genius staging password hash locally without echoing the password.
// Run interactively: node scripts/hash-staging-password.mjs admin|academic|counselor
// Do NOT save raw staging passwords in chat, Git, shell command history or Vercel env.
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { createAdminPasswordHash, verifyAdminPassword } from '../server/api/_lib/adminPassword.js';

const ENV_BY_ROLE=Object.freeze({
  admin:'ADMIN_PASSWORD_HASH',
  academic:'ACADEMIC_ADMIN_PASSWORD_HASH',
  counselor:'COUNSELOR_PASSWORD_HASH',
});

export function stagingHashEnvName(role){
  const key=ENV_BY_ROLE[String(role||'').toLowerCase()];
  if(!key)throw new Error('Choose admin, academic, or counselor.');
  return key;
}

export function validateStagingPassword(password){
  if(typeof password!=='string' || password.length<12 || password.length>200)
    throw new Error('Use a unique 12–200 character staging password.');
  return password;
}

// Built-in terminal keypress event allows no-echo password entry on Windows,
// Linux and macOS. Do not accept password arguments or environment variables.
function hiddenPrompt(label) {
  return new Promise((resolve,reject)=>{
    const input=process.stdin;
    if(!input.isTTY || typeof input.setRawMode!=='function') {
      reject(new Error('Use an interactive terminal; redirected passwords are not accepted.'));
      return;
    }
    let value='';
    process.stdout.write(label);
    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();

    const finish=(error)=>{
      input.off('keypress',onKey);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if(error)reject(error); else resolve(value);
    };
    const onKey=(character,key={})=>{
      if(key.ctrl && key.name==='c')return finish(new Error('Canceled'));
      if(key.name==='return'||key.name==='enter')return finish();
      if(key.name==='backspace') {value=value.slice(0,-1);return;}
      if(!key.ctrl && !key.meta && character && !/[\x00-\x1f\x7f]/.test(character)) {
        if(value.length<200)value+=character;
      }
    };
    input.on('keypress',onKey);
  });
}

export async function main(role){
  const envName=stagingHashEnvName(role);
  const password=validateStagingPassword(await hiddenPrompt('Choose staging password (hidden): '));
  const confirm=await hiddenPrompt('Confirm staging password (hidden): ');
  if(confirm!==password)throw new Error('Passwords do not match. Nothing generated.');
  const hash=createAdminPasswordHash(password);
  if(!verifyAdminPassword(password,hash))throw new Error('Hash self-check failed.');
  process.stdout.write('Vercel Preview branch: feat/counselor-report-foundation\n');
  process.stdout.write('Environment variable: '+envName+'\n');
  process.stdout.write('Value: '+hash+'\n');
  process.stdout.write('Only paste the hash (Value) into the branch-scoped Vercel variable.\n');
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  main(process.argv[2]).catch(err=>{
    console.error('FAILED: '+err.message);
    process.exitCode=1;
  });
}
