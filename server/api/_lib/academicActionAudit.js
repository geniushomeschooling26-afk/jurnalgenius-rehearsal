import crypto from 'node:crypto';
import {hasAcademicSession} from './academicAuth.js';
import {verifiedAdminSessionToken} from './adminSession.js';

// Operational telemetry only. This is not an immutable statutory audit
// record or an individually attributable staff identity: admin passwords
// are currently shared and no permanent audit store is configured.
const ACTIONS=new Set([
  'draft_snapshot_create','draft_export','counselor_review',
  'academic_profile_save','academic_attitudes_save',
]);
const OUTCOMES=new Set(['success','reused','conflict','blocked']);
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;

export function makeAcademicActionEvent(req,context,action,outcome,options={}){
  if(!ACTIONS.has(action)||!OUTCOMES.has(outcome))
    throw new Error('ACADEMIC_AUDIT_EVENT_INVALID');
  // Call only after auth middleware has accepted both credentials.
  if(!hasAcademicSession(req))throw new Error('ACADEMIC_AUDIT_SESSION_REQUIRED');
  const admin=verifiedAdminSessionToken(req);
  const secret=String(process.env.ACADEMIC_ADMIN_SESSION_SECRET||'').trim();
  if(!admin||secret.length<32)throw new Error('ACADEMIC_AUDIT_SESSION_UNAVAILABLE');
  // A per-login pseudonym, never a user's name or account ID. HMAC cannot
  // be turned into a usable bearer cookie. The token itself is never logged.
  const loginRef=crypto.createHmac('sha256',secret)
    .update('jurnalgenius:academic-action:v1:'+admin)
    .digest('hex').slice(0,24);
  const event={
    schema:'jg.academic-action.v1',
    timestamp:new Date().toISOString(),
    action,outcome,loginRef,
    // Client controlled X-Request-Id is already filtered by beginRequest.
    requestId:REQUEST_ID.test(String(context?.requestId||''))?context.requestId:undefined,
  };
  // Only explicitly whitelisted non-PII metadata may leave this function.
  if(action==='draft_export'&&['pdf','xlsx'].includes(options.format))
    event.format=options.format;
  if(action==='counselor_review'&&['verify','request_revision'].includes(options.decision))
    event.decision=options.decision;
  return event;
}

export function logAcademicAction(req,context,action,outcome,options={}){
  const entry=makeAcademicActionEvent(req,context,action,outcome,options);
  console.info(JSON.stringify(entry));
  return entry;
}
