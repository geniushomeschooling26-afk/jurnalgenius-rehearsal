import crypto from 'node:crypto';
export {student,subject} from './m143i-fullstack-data.mjs';
export const adminId='47000000-0000-4000-8000-000000001442',teacherId='10000000-0000-4000-8000-000000001442',teacherName='M143E2 Browser Teacher',login='m143-e2-browser',month='2028-01',staffToken=crypto.createHash('sha256').update('m143l-synthetic-staff-token').digest('base64url'),staffDigest=crypto.createHash('sha256').update('jurnalgenius:staff-session:v1:'+staffToken).digest('hex'),provider='oidc:'+crypto.createHash('sha256').update('m143l-synthetic-oidc').digest('hex');
