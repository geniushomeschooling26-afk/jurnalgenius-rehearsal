import AcademicAuthRoute from './features/admin/auth/AcademicAuthRoute.jsx';
import AcademicSessionPage from './features/admin/auth/AcademicSessionPage.jsx';
import TeacherAdminPreview from './features/clean/TeacherAdminPreview.jsx';
import CleanReportPreview from './features/clean/CleanReportPreview.jsx';
import TeacherJournalPreview from './features/clean/TeacherJournalPreview.jsx';
import CounselorAdminPreviewPage from './features/admin/counselors/CounselorAdminPreviewPage.jsx';
import CounselorPreviewPage from './features/counselor/CounselorPreviewPage.jsx';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AdminApp from './features/admin/AdminApp.jsx';
import StaffStudentPreviewPage from './features/admin/students/StaffStudentPreviewPage.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  document.body.innerHTML = '<div style="padding:24px;font-family:system-ui">Root element tidak ditemukan.</div>';
} else {
  createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        {window.location.pathname === '/auth/staff-login' || window.location.pathname === '/oauth/consent'
          ? <AcademicAuthRoute />
          : window.location.pathname === '/staff-preview/session'
          ? <AcademicSessionPage />
          : window.location.pathname === '/staff-preview/teachers'
          ? <TeacherAdminPreview />
          : window.location.pathname === '/staff-preview/reports'
          ? <CleanReportPreview />
          : window.location.pathname === '/teacher-preview/journal'
          ? <TeacherJournalPreview />
          : window.location.pathname === '/staff-preview/counselors'
          ? <CounselorAdminPreviewPage />
          : window.location.pathname === '/counselor-preview/reports'
          ? <CounselorPreviewPage />
          : window.location.pathname === '/staff-preview/students'
          ? <StaffStudentPreviewPage />
          : window.location.pathname.startsWith('/admin')
            ? <AdminApp /> : <App />}
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

