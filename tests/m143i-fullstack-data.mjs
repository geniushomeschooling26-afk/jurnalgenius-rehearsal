// Synthetic identities and fresh period for the disposable real-DB browser test only.
import crypto from 'node:crypto';
import {student} from './m143e-clean-http-harness.mjs';
import {teacher,subject,login,password} from './m143g-teacher-harness.mjs';
export {student,teacher,subject,login,password};
export const month='2027-09',date=month+'-06',staffId='47000000-0000-4000-8000-000000001439',staffToken=Buffer.alloc(32,97).toString('base64url'),staffDigest=crypto.createHash('sha256').update('jurnalgenius:staff-session:v1:'+staffToken).digest('hex');
export const counselorLogin='m143.counselor',counselorPassword='M143-Disposable-Counselor-Only!',material='M143D4 integrated IPS lesson',behavior='M143D4 counselor submitted note',plan='M143D4 counselor follow-up',guardian='M143D4 Synthetic Guardian';
