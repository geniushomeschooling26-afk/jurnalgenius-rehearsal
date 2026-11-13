// Docker JSON inspection, independent of Go-template array typing.
// Only output validated image ID and registry digests; never container env.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const idPattern=/^sha256:[a-f0-9]{64}$/;
const digestPattern=/^[A-Za-z0-9][A-Za-z0-9._:/-]*@sha256:[a-f0-9]{64}$/;
export function inspectImageMetadata(raw){
 const data=JSON.parse(raw);
 if(!Array.isArray(data)||data.length!==1)throw Error('M144S3_IMAGE_INSPECT_COUNT');
 const image=data[0];
 if(!image||typeof image.Id!=='string'||!idPattern.test(image.Id))throw Error('M144S3_IMAGE_ID');
 if(!Array.isArray(image.RepoDigests)||image.RepoDigests.length===0||!image.RepoDigests.every(d=>typeof d==='string'&&digestPattern.test(d)))throw Error('M144S3_IMAGE_DIGEST');
 return {id:image.Id,digests:[...new Set(image.RepoDigests)].sort()};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const result=inspectImageMetadata(readFileSync(0,'utf8'));
  if(process.argv[2]==='--id'&&process.argv.length===3)console.log(result.id);
  else if(process.argv[2]==='--evidence'&&process.argv.length===3)console.log(JSON.stringify(result));
  else throw Error('M144S3_IMAGE_METADATA_ARGUMENT');
 }catch(e){console.error(/^M144S3_IMAGE_[A-Z_]+$/.test(e.message)?e.message:'M144S3_IMAGE_JSON_INVALID');process.exitCode=1;}
}
