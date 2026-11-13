import { useState } from 'react';
import AdminNav from './AdminNav.jsx';

const PAGE_TITLES = {
  dashboard: 'Dashboard',
  recap: 'Rekap Sesi',
  'counselor-reports': 'Verifikasi Laporan Konselor',
  'academic-profiles': 'Biodata Akademik & Wali',
  'monthly-attitudes': 'Penilaian Sikap Bulanan',
  'student-report-preview': 'Pratinjau Laporan Siswa',
  teachers: 'Pengajar',
  students: 'Siswa',
  subjects: 'Mata Pelajaran',
  sync: 'Sinkronisasi',
};

export default function AdminShell({ active = 'dashboard', children, onLogout, onNavigate, onUnavailable }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  function handleNavigate(item) {
    setMobileNavOpen(false);
    if (item.ready) {
      onNavigate(item.id);
      return;
    }
    onUnavailable(item.label);
  }

  return (
    <div className="admin-app-shell">
      <aside className={`admin-sidebar ${mobileNavOpen ? 'open' : ''}`}>
        <div className="admin-brand">
          <img src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" />
          <div><strong>Jurnal Genius</strong><span>Admin</span></div>
        </div>
        <AdminNav active={active} onNavigate={handleNavigate} />
        <div className="admin-sidebar-footer">
          <button type="button" onClick={onLogout}>↪ Keluar</button>
        </div>
      </aside>

      {mobileNavOpen && <button type="button" className="admin-nav-backdrop" aria-label="Tutup navigasi" onClick={() => setMobileNavOpen(false)} />}

      <div className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-menu-btn" onClick={() => setMobileNavOpen(true)} aria-label="Buka navigasi">☰</button>
          <div className="admin-topbar-title"><strong>Admin Control Center</strong><span>{PAGE_TITLES[active] || 'Admin'}</span></div>
          <div className="admin-avatar" aria-label="Admin">A</div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
