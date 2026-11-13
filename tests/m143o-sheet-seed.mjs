import {createHash} from 'node:crypto';
import {actor,provider} from './m143n-sheet-transport-data.mjs';
export const staffDigest=createHash('sha256').update('m143o-slot-staff-session').digest('hex');
if(process.argv[1]?.endsWith('m143o-sheet-seed.mjs'))console.log("begin; insert into m143_sheet_private.destination(singleton,spreadsheet_id,sheet_id) values(true,'synthetic-only-sheet-000000000001',123456) on conflict(singleton) do nothing; do $seed$ begin if not public.m138_issue_staff_session('"+staffDigest+"','"+actor+"','"+provider+"','academic_admin') then raise exception 'M143O_ISSUE';end if;end;$seed$; commit;");
