import { useEffect, useState } from 'react';
import AdminDashboardMetrics from './AdminDashboardMetrics.jsx';
import AdminDashboardRecentSessions from './AdminDashboardRecentSessions.jsx';
import AdminDashboardTeacherRanking from './AdminDashboardTeacherRanking.jsx';
import { getAdminDashboard } from './adminDashboardApi.js';
import { formatDashboardDate, formatDashboardMonth } from './adminDashboardUtils.js';

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function emptyDashboard(month) {
  return {
    month,
    sessionCount: 0,
    activeTeachers: 0,
    activeStudents: 0,
    activeSubjects: 0,
    studentRecords: 0,
    present: 0,
    absent: 0,
    teacherSessions: [],
    recentSessions: [],
  };
}

export default function AdminDashboardPage({ notice, onOpenRecap, onSessionExpired }) {
  const [month] = useState(currentMonthKey);
  const [stats, setStats] = useState(() => emptyDashboard(month));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const monthLabel = formatDashboardMonth(stats.month);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    getAdminDashboard(month, controller.signal)
      .then((payload) => {
        const dashboard = payload.dashboard || emptyDashboard(month);
        setStats(dashboard);
        setTruncated(Boolean(dashboard.truncated));
      })
      .catch((requestError) => {
        if (requestError.name === 'AbortError') return;
        if (requestError.status === 401) return onSessionExpired?.();
        setStats(emptyDashboard(month));
        setError(requestError.message || 'Dashboard admin gagal dimuat.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [month, onSessionExpired]);

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading">
        <div>
          <span className="admin-kicker">Ringkasan operasional</span>
          <h1>Dashboard Admin</h1>
          <p>Pantau sesi belajar dan master data dari satu tempat.</p>
        </div>
        <div className="admin-date-pill">{formatDashboardDate()}</div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact">
        <span className="admin-demo-dot" aria-hidden="true" />
        <span><strong>Supabase live</strong> · Ringkasan dashboard dibaca langsung dari database environment yang sedang aktif.</span>
      </div>
      {loading && <div className="admin-inline-notice" role="status">Memuat ringkasan dashboard...</div>}
      {notice && <div className="admin-inline-notice" role="status">{notice}</div>}
      {error && <div className="admin-form-error" role="alert">{error}</div>}
      {truncated && <div className="admin-inline-notice" role="status">Perhitungan sesi bulan ini dibatasi sampai 5.000 jurnal.</div>}

      <AdminDashboardMetrics stats={stats} monthLabel={monthLabel} />

      <section className="admin-dashboard-split" aria-label="Ringkasan aktivitas bulan berjalan">
        <AdminDashboardTeacherRanking items={stats.teacherSessions} totalSessions={stats.sessionCount} onOpenRecap={onOpenRecap} />
        <section className="admin-panel admin-dashboard-attendance-panel">
          <div className="admin-panel-head"><div><span>Kehadiran</span><h2>Partisipasi bulan ini</h2><p>Akumulasi siswa pada semua sesi.</p></div></div>
          <div className="admin-dashboard-attendance-stats">
            <div><span>Siswa tercatat</span><strong>{stats.studentRecords}</strong></div>
            <div><span>Hadir</span><strong>{stats.present}</strong></div>
            <div><span>Tidak hadir</span><strong>{stats.absent}</strong></div>
          </div>
        </section>
      </section>

      <AdminDashboardRecentSessions sessions={stats.recentSessions} onOpenRecap={onOpenRecap} />
    </div>
  );
}
