import {env as base,response,student} from './m143e-clean-http-harness.mjs';
import {teacherJournalDigest,teacherJournalCsrf,TEACHER_COOKIE} from '../server/api/_lib/teacherJournalM143.js';
export {response,student};
export const teacher='10000000-0000-4000-8000-000000000143',subject='30000000-0000-4000-8000-000000001433',password='Synthetic-Teacher-Only-143!',login='m143-teacher',secret='teacher-journal-synthetic-'.repeat(3);
export const env={...base,JG_TEACHER_JOURNAL_MODE:'preview',JG_TEACHER_JOURNAL_ORIGIN:'https://staff.example.test',JG_TEACHER_JOURNAL_CSRF_SECRET:secret};
export const syntheticCookie=TEACHER_COOKIE+'='+Buffer.alloc(32,91).toString('base64url');
export function req(body,cookie=syntheticCookie,boot=false){const q={method:boot?'GET':'POST',url:'/api/teacher/journal'+(boot?'/bootstrap':''),query:{},headers:{host:'staff.example.test','sec-fetch-site':'same-origin','x-jg-teacher-mode':'preview'}};if(cookie)q.headers.cookie=cookie;if(!boot){q.body=body;q.headers.origin=env.JG_TEACHER_JOURNAL_ORIGIN;q.headers['content-type']='application/json';const d=teacherJournalDigest(q);if(d)q.headers['x-jg-teacher-csrf']=teacherJournalCsrf(d,secret);}return q;}
export const lesson={action:'create',subjectId:subject,expectedRevision:0,payload:{sessionKey:'m143-http-teacher',tanggal:'2027-07-03',materiPelajaran:'Synthetic IPS lesson',siswa:[{id:'M143-S',kategori:'SMA',nama:'Updated Student',status:'Hadir',nilai:90,keterangan:'',catatanAkademis:'Good work',catatanSikap:'Cooperative'}]}};
