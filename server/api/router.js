import {denyAuthOnlyAdmin} from './_lib/staffOidcAuthOnlyM144A4.js';
import operatorHealth from './admin/operator-health.js';
import teacherAdministration from './admin/teacher-administration.js';
import teacherJournal from './teacher/journal.js';
import cleanReports from './admin/clean-reports.js';
import counselorAdministration from './admin/counselor-administration.js';
import counselorBootstrap from './counselor/bootstrap.js';
import counselorLogout from './counselor/logout.js';
import counselorScopedRead from './counselor/scoped-read.js';
import adminDashboard from './admin/dashboard.js';
import counselorLogin from './counselor/login.js';
import counselorSession from './counselor/session.js';
import counselorStudents from './counselor/students.js';
import counselorReports from './counselor/reports.js';
import counselorReport from './counselor/reports/[id].js';
import counselorReportSubmit from './counselor/reports/[id]/submit.js';
import adminLogin from './admin/login.js';
import adminRecap from './admin/recap.js';
import adminCounselorReports from './admin/counselor-reports.js';
import adminCounselorReview from './admin/counselor-reports/[id]/review.js';
import adminSession from './admin/session.js';
import academicSession from './admin/academic-session.js';
import reportDraftArchives from './admin/report-draft-archives.js';
import reportDraftArchive from './admin/report-draft-archives/[id].js';
import reportDraftExport from './admin/report-draft-archives/[id]/export.js';
import adminStudents from './admin/students.js';
import adminStudent from './admin/students/[id].js';
import adminStudentProfile from './admin/student-profiles/[id].js';
import adminStudentAttitudes from './admin/student-attitudes.js';
import adminStudentReportPreview from './admin/student-report-preview.js';
import adminStudentStatus from './admin/students/[id]/status.js';
import staffStudentBootstrap from './admin/staff-student-bootstrap.js';
import staffMasterBootstrap from './admin/staff-master-bootstrap.js';
import staffOidcConsentBinding from './admin/staff-oidc/consent-binding.js';
import staffOidcStart from './admin/staff-oidc/start.js';
import staffOidcCallback from './admin/staff-oidc/callback.js';
import staffOidcLogout from './admin/staff-oidc/logout.js';
import staffOidcLogoutBootstrap from './admin/staff-oidc/logout-bootstrap.js';
import adminSubjects from './admin/subjects.js';
import adminSubject from './admin/subjects/[id].js';
import adminSubjectStatus from './admin/subjects/[id]/status.js';
import adminSync from './admin/sync.js';
import adminSyncRetry from './admin/sync-retry.js';
import adminTeachers from './admin/teachers.js';
import adminTeacher from './admin/teachers/[id].js';
import adminTeacherStatus from './admin/teachers/[id]/status.js';
import exportJurnal from './export-jurnal.js';
import health from './health.js';
import journals from './journals.js';
import jurnalSessions from './jurnal-sessions.js';
import masterData from './master-data.js';
import migrateLegacyJournals from './migrate-legacy-journals.js';
import retrySheetSync from './retry-sheet-sync.js';
import submitFasilitas from './submit-fasilitas.js';
import submitJurnal from './submit-jurnal.js';
import syncJournalSheet from './sync-journal-sheet.js';
import syncStatus from './sync-status.js';

const STATIC_ROUTES = new Map([
  ['admin/dashboard', adminDashboard],
  ['admin/login', adminLogin],
  ['admin/recap', adminRecap],
  ['admin/counselor-reports', adminCounselorReports],
  ['admin/counselor-administration', counselorAdministration],
  ['admin/counselor-administration/bootstrap', counselorAdministration],
  ['admin/session', adminSession],
  ['admin/academic-session', academicSession],
  ['admin/teacher-administration', teacherAdministration],
  ['admin/teacher-administration/bootstrap', teacherAdministration],
  ['admin/operator-health', operatorHealth],
  ['admin/operator-health/bootstrap', operatorHealth],
  ['admin/clean-reports', cleanReports],
  ['admin/clean-reports/bootstrap', cleanReports],
  ['admin/report-draft-archives', reportDraftArchives],
  ['admin/students', adminStudents],
  ['admin/staff-student-bootstrap', staffStudentBootstrap],
  ['admin/staff-master-bootstrap', staffMasterBootstrap],
  ['admin/staff-oidc/start', staffOidcStart],
  ['admin/staff-oidc/consent-binding', staffOidcConsentBinding],
  ['admin/staff-oidc/callback', staffOidcCallback],
  ['admin/staff-oidc/logout', staffOidcLogout],
  ['admin/staff-oidc/logout-bootstrap', staffOidcLogoutBootstrap],
  ['admin/student-attitudes', adminStudentAttitudes],
  ['admin/student-report-preview', adminStudentReportPreview],
  ['admin/subjects', adminSubjects],
  ['admin/sync', adminSync],
  ['admin/sync-retry', adminSyncRetry],
  ['admin/teachers', adminTeachers],
  ['export-jurnal', exportJurnal],
  ['counselor/login', counselorLogin],
  ['counselor/bootstrap', counselorBootstrap],
  ['counselor/logout', counselorLogout],
  ['counselor/scoped-read', counselorScopedRead],
  ['counselor/session', counselorSession],
  ['counselor/students', counselorStudents],
  ['counselor/reports', counselorReports],
  ['health', health],
  ['teacher/journal', teacherJournal],
  ['teacher/journal/bootstrap', teacherJournal],
  ['journals', journals],
  ['jurnal-sessions', jurnalSessions],
  ['master-data', masterData],
  ['migrate-legacy-journals', migrateLegacyJournals],
  ['retry-sheet-sync', retrySheetSync],
  ['submit-fasilitas', submitFasilitas],
  ['submit-jurnal', submitJurnal],
  ['sync-journal-sheet', syncJournalSheet],
  ['sync-status', syncStatus],
]);

const DYNAMIC_ROUTES = [
  { pattern: /^admin\/report-draft-archives\/([^/]+)\/export$/, param: 'id', handler: reportDraftExport },
  { pattern: /^admin\/report-draft-archives\/([^/]+)$/, param: 'id', handler: reportDraftArchive },
  { pattern: /^admin\/student-profiles\/([^/]+)$/, param: 'id', handler: adminStudentProfile },
  { pattern: /^admin\/counselor-reports\/([^/]+)\/review$/, param: 'id', handler: adminCounselorReview },
  { pattern: /^counselor\/reports\/([^/]+)\/submit$/, param: 'id', handler: counselorReportSubmit },
  { pattern: /^counselor\/reports\/([^/]+)$/, param: 'id', handler: counselorReport },
  { pattern: /^admin\/teachers\/([^/]+)\/status$/, param: 'id', handler: adminTeacherStatus },
  { pattern: /^admin\/teachers\/([^/]+)$/, param: 'id', handler: adminTeacher },
  { pattern: /^admin\/students\/([^/]+)\/status$/, param: 'id', handler: adminStudentStatus },
  { pattern: /^admin\/students\/([^/]+)$/, param: 'id', handler: adminStudent },
  { pattern: /^admin\/subjects\/([^/]+)\/status$/, param: 'id', handler: adminSubjectStatus },
  { pattern: /^admin\/subjects\/([^/]+)$/, param: 'id', handler: adminSubject },
];

function normalizeRoute(value) {
  const raw = Array.isArray(value) ? value.join('/') : String(value || '');
  return raw.replace(/^\/+|\/+$/g, '');
}

export function resolveApiRoute(route) {
  const normalized = normalizeRoute(route);
  const staticHandler = STATIC_ROUTES.get(normalized);
  if (staticHandler) return { handler: staticHandler, params: {} };

  for (const candidate of DYNAMIC_ROUTES) {
    const match = normalized.match(candidate.pattern);
    if (!match) continue;
    return {
      handler: candidate.handler,
      params: { [candidate.param]: decodeURIComponent(match[1]) },
    };
  }

  return null;
}

function sendNotFound(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'API_ROUTE_NOT_FOUND' },
    message: 'API route tidak ditemukan.',
  });
}

// M-133: protected paths use the original request URL, not a caller-supplied
// rewrite query or forwarded path. Never reconstruct an OIDC callback URL.
const STAFF_EXACT_ROUTES=new Set([
  'admin/staff-student-bootstrap','admin/staff-master-bootstrap',
  'admin/counselor-administration','admin/counselor-administration/bootstrap',
  'admin/teacher-administration','admin/teacher-administration/bootstrap',
  'admin/clean-reports','admin/clean-reports/bootstrap',
  'admin/operator-health','admin/operator-health/bootstrap',
  'teacher/journal','teacher/journal/bootstrap',
  'admin/staff-oidc/start','admin/staff-oidc/callback','admin/staff-oidc/consent-binding',
  'admin/staff-oidc/logout','admin/staff-oidc/logout-bootstrap',
]);
function exactStaffRoute(req,route){
  if(!STAFF_EXACT_ROUTES.has(route))return true;
  if(typeof req.url!=='string'||req.url.length>4096||req.url.includes('#'))return false;
  const path='/api/'+route;
  if(route!=='admin/staff-oidc/callback')
    return req.url===path&&Object.keys(req.query||{}).every(k=>k==='route');
  if(!req.url.startsWith(path+'?'))return false;
  const raw=req.url.slice(path.length+1);
  if(/%(?![0-9a-f]{2})/i.test(raw))return false;
  const pairs=new URLSearchParams(raw),keys=[...pairs.keys()];
  if(keys.length<2||keys.length>3||new Set(keys).size!==keys.length
    ||keys.some(k=>!['code','state','iss'].includes(k)))return false;
  // Only original callback query values are authoritative. If the adapter
  // supplies parsed query fields, they must agree byte-for-decoded-value.
  return Object.entries(req.query||{}).every(([key,value])=>
    key==='route'||(typeof value==='string'&&pairs.get(key)===value));
}
export default async function handler(req, res, {env=process.env}={}) {
  const route=normalizeRoute(req.query?.route);
  if(!exactStaffRoute(req,route))return sendNotFound(res);
  if(denyAuthOnlyAdmin(route,res,env))return;
  let resolved;
  try{resolved=resolveApiRoute(req.query?.route);}
  catch{return sendNotFound(res);}
  if (!resolved) return sendNotFound(res);

  req.query = { ...(req.query || {}), ...resolved.params };
  delete req.query.route;
  return resolved.handler(req, res);
}

