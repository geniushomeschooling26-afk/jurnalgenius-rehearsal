import {createHash} from 'node:crypto';
import {sheetWorkerDigest} from '../server/api/_lib/sheetProjectionM143.js';
export const workerToken=Buffer.alloc(32,73).toString('base64url'),workerDigest=sheetWorkerDigest(workerToken),workerId='48000000-0000-4000-8000-000000001447';
export const actor='47000000-0000-4000-8000-000000001447',student='20000000-0000-4000-8000-000000000143',other='20000000-0000-4000-8000-000000001433',staffDigest=createHash('sha256').update('m143n-synthetic-postgrest-staff').digest('hex'),provider='oidc:'+createHash('sha256').update('m143n-postgrest-provider').digest('hex');
export const payload={sessionKey:'m143n-http-outbox',kakakPengajar:'Renamed Historical Teacher',mataPelajaran:'M143 Historical Subject',tanggal:'2028-07-05',materiPelajaran:'HTTP original projection',siswa:[{id:'M143-S',kategori:'SMA',status:'Hadir',nilai:'93',catatanAkademis:'=literal text',catatanSikap:'Good'},{id:'M143-C2',kategori:'SMA',status:'Izin',keterangan:'Absent'}]};
