// Disposable only; random identities and namespaced synthetic cookies, no shared fixture UUIDs.
import {createHash,randomUUID} from 'node:crypto';
import {token,other} from './m143t-operator-harness.mjs';
console.log('begin;');
for(const [cookie,granted] of [[token,true],[other,false]]){
 const id=randomUUID(),d=createHash('sha256').update('jurnalgenius:staff-session:v1:'+cookie).digest('hex'),sub='oidc:'+createHash('sha256').update('m143t:transport:subject:'+id).digest('hex');
 console.log("insert into m042_audit_prototype.staff_identities(id,provider_subject,role,active) values ('"+id+"','"+sub+"','academic_admin',true);");
 console.log("do $issue$ begin if public.m138_issue_staff_session('"+d+"','"+id+"','"+sub+"','academic_admin') is distinct from true then raise exception 'M143T_TRANSPORT_ISSUE';end if;end;$issue$;");
 if(granted)console.log("insert into m143_operator_private.grants(staff_id,enabled) values ('"+id+"',true);");
}
console.log('commit;');
