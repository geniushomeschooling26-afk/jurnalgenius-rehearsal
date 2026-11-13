import { useCallback, useState } from 'react';
import AdminLoginPage from './auth/AdminLoginPage.jsx';
import useAdminSession from './auth/useAdminSession.js';
import AdminDashboardPage from './dashboard/AdminDashboardPage.jsx';
import AdminRecapPage from './recap/AdminRecapPage.jsx';
import AdminCounselorPage from './counselor/AdminCounselorPage.jsx';
import AdminAcademicProfilePage from './academic/AdminAcademicProfilePage.jsx';
import AdminAttitudesPage from './academic/AdminAttitudesPage.jsx';
import AcademicAccessGate from './academic/AcademicAccessGate.jsx';
import AdminStudentReportPreviewPage from './reports/AdminStudentReportPreviewPage.jsx';
import AdminShell from './shared/AdminShell.jsx';
import AdminStudentsPage from './students/AdminStudentsPage.jsx';
import AdminSubjectsPage from './subjects/AdminSubjectsPage.jsx';
import AdminSyncPage from './sync/AdminSyncPage.jsx';
import AdminTeachersPage from './teachers/AdminTeachersPage.jsx';

export default function AdminApp() {
  const session = useAdminSession();
  const [activePage, setActivePage] = useState('dashboard');
  const [notice, setNotice] = useState('');

  function goToJournal() {
    window.location.assign('/');
  }

  async function handleLogout() {
    const result = await session.logout();
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setActivePage('dashboard');
    window.history.replaceState({}, '', '/admin/login');
  }

  function handleNavigate(page) {
    setNotice('');
    setActivePage(page);
  }

  const handleSessionExpired = useCallback(() => {
    session.expire();
    setActivePage('dashboard');
    window.history.replaceState({}, '', '/admin/login');
  }, [session.expire]);

  if (session.status === 'checking') {
    return <div className="admin-auth-loading" role="status">Memeriksa sesi admin...</div>;
  }

  if (session.status !== 'authenticated') {
    return <AdminLoginPage onLogin={session.login} onBack={goToJournal} initialError={session.error} />;
  }

  return (
    <AdminShell active={activePage} onLogout={handleLogout} onNavigate={handleNavigate} onUnavailable={(label) => setNotice(`${label} akan diaktifkan pada tahap CRUD berikutnya.`)}>
      {['student-report-preview','academic-profiles','monthly-attitudes','counselor-reports'].includes(activePage)
        ? <AcademicAccessGate onSessionExpired={handleSessionExpired}>
            {(onProtectedSessionExpired)=>activePage === 'student-report-preview'
              ? <AdminStudentReportPreviewPage onSessionExpired={onProtectedSessionExpired} />
              : activePage === 'academic-profiles'
                ? <AdminAcademicProfilePage onSessionExpired={onProtectedSessionExpired} />
                : activePage === 'monthly-attitudes'
                  ? <AdminAttitudesPage onSessionExpired={onProtectedSessionExpired} />
                  : <AdminCounselorPage onSessionExpired={onProtectedSessionExpired} />}
          </AcademicAccessGate>
        : activePage === 'recap'
        ? <AdminRecapPage onSessionExpired={handleSessionExpired} />
        : activePage === 'teachers'
          ? <AdminTeachersPage onSessionExpired={handleSessionExpired} />
          : activePage === 'students'
            ? <AdminStudentsPage onSessionExpired={handleSessionExpired} />
            : activePage === 'subjects'
              ? <AdminSubjectsPage onSessionExpired={handleSessionExpired} />
              : activePage === 'sync'
                ? <AdminSyncPage onSessionExpired={handleSessionExpired} />
                : <AdminDashboardPage notice={notice} onOpenRecap={() => handleNavigate('recap')} onSessionExpired={handleSessionExpired} />}
    </AdminShell>
  );
}
