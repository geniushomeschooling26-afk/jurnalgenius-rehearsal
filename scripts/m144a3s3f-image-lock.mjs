import {readFileSync} from 'node:fs';
import {inspectImageMetadata} from './m144a3s3-image-metadata.mjs';
const m=JSON.parse(readFileSync(new URL('../tests/fixtures/m144a3s3f-image-lock.json',import.meta.url),'utf8'));
const key=process.argv[2],command=process.argv[3],v=m.images[key];
if(m.milestone!=='M-144A3-S3F'||m.sourceRun!==43415201330||m.platform!=='linux/amd64'||m.productionReady!==false||m.activateWriters!==false||!Object.hasOwn(m.images,key)||!v||!/^sha256:[a-f0-9]{64}$/.test(v.id)||!/^[-a-z0-9/]+@sha256:[a-f0-9]{64}$/.test(v.reference))throw Error('M144S3F_IMAGE_LOCK_INVALID');
if(command==='reference')console.log(v.reference);
else if(command==='verify'){
 const actual=inspectImageMetadata(readFileSync(0,'utf8'));
 if(actual.id!==v.id||!actual.digests.includes(v.reference))throw Error('M144S3F_IMAGE_LOCK_MISMATCH');
 console.log(actual.id);
}else throw Error('M144S3F_IMAGE_LOCK_ARGUMENT');
