import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectImageMetadata} from '../scripts/m144a3s3-image-metadata.mjs';
const id='sha256:'+'a'.repeat(64), digest='postgres@sha256:'+'b'.repeat(64);
const other='docker.io/library/postgres@sha256:'+'c'.repeat(64);
const raw=x=>JSON.stringify([x]);
test('S3 parse ordinary Docker image inspection JSON and preserve image ID / digest',()=>{
 assert.deepEqual(inspectImageMetadata(raw({Id:id,RepoDigests:[digest],Config:{Env:['synthetic-secret-not-output']}})),{id,digests:[digest]});
});
test('S3 sort and deduplicate valid digest evidence',()=>{
 assert.deepEqual(inspectImageMetadata(raw({Id:id,RepoDigests:[digest,other,digest]})),{id,digests:[other,digest]});
});
test('S3 reject missing, empty, malformed or non-string digest values',()=>{
 for(const RepoDigests of [undefined,null,[],[42],[{}],['postgres:17.6'],['postgres@sha256:abc'],['postgres@sha256:'+'G'.repeat(64)]])assert.throws(()=>inspectImageMetadata(raw({Id:id,RepoDigests})),/M144S3_IMAGE_DIGEST/);
});
test('S3 reject malformed ID, invalid JSON or unexpected image count',()=>{
 for(const Id of [undefined,42,'sha256:abc','tag'])assert.throws(()=>inspectImageMetadata(raw({Id,RepoDigests:[digest]})),/M144S3_IMAGE_ID/);
 for(const input of ['[]','{}',JSON.stringify([{Id:id,RepoDigests:[digest]},{Id:id,RepoDigests:[digest]}])])assert.throws(()=>inspectImageMetadata(input),/M144S3_IMAGE_INSPECT_COUNT/);
 assert.throws(()=>inspectImageMetadata('not JSON'));
});
