import {createHash} from 'node:crypto';
import {env as base,response} from './m143e-clean-http-harness.mjs';
import {staffSessionDigestFromRequest,makeStaffSessionCsrfToken} from '../server/api/_lib/staffIndividualSession.js';
export {response};
export const env={...base,JG_OPERATOR_HEALTH_MODE:'preview',JG_OPERATOR_HEALTH_ORIGIN:base.JG_STAFF_OIDC_APP_ORIGIN,JG_OPERATOR_HEALTH_CSRF_SECRET:'synthetic-operator-health-'.repeat(3)};
const fixtureToken=label=>createHash('sha256').update('jurnalgenius:m143t:operator-fixture:'+label).digest('base64url');
export const token=fixtureToken('granted'),other=fixtureToken('ungranted');
export function req(t=token,boot=false,body={action:'health'}){
 const q={method:boot?'GET':'POST',url:'/api/admin/operator-health'+(boot?'/bootstrap':''),query:{},headers:{host:new URL(env.JG_OPERATOR_HEALTH_ORIGIN).host,'sec-fetch-site':'same-origin','x-jg-operator-health-mode':'preview'}};
 if(t)q.headers.cookie='__Host-jg_staff_session='+t;
 if(!boot){q.body=body;q.headers.origin=env.JG_OPERATOR_HEALTH_ORIGIN;q.headers['content-type']='application/json';if(staffSessionDigestFromRequest(q))q.headers['x-jg-operator-health-csrf']=makeStaffSessionCsrfToken(q,{secret:'m143:operator-health:'+env.JG_OPERATOR_HEALTH_CSRF_SECRET});}
 return q;
}
export const health={schema:'jg-sheet-operator-health-v1',deliveryEnabled:false,activeWorkers:0,destinationConfigured:false,capacity:500,usedSlots:null,remainingSlots:null,reservedSlots:0,allocationConsistent:true,sourceJournals:0,missingCurrentJobs:0,pendingCurrent:0,retryCurrent:0,leasedCurrent:0,expiredCurrentLeases:0,deliveredCurrent:0,claimableCurrent:0,oldestOutstandingSeconds:0,supersededJobs:0,futureJobs:0,status:'disabled'};
