// M-085: exact frozen mirror of private canonical() in active archive module.
// TEST-ONLY. Offline regression MUST fail when the active implementation drifts.
import crypto from 'node:crypto';

function canonical(value) {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value!==null&&typeof value==='object')
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export function referenceCanonical(value){return canonical(value);}
export function referenceDigest(value){
  return crypto.createHash('sha256').update(canonical(value)).digest('hex');
}
