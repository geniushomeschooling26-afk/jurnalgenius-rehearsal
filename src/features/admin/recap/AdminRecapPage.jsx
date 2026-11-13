import { useEffect, useMemo, useState } from 'react';
import AdminRecapMetrics from './AdminRecapMetrics.jsx';
import AdminRecapTable from './AdminRecapTable.jsx';
import AdminTeacherSessionSummary from './AdminTeacherSessionSummary.jsx';
import { getAdminRecap } from './adminRecapApi.js';
import {
  buildRecapTotals,
  buildTeacherSummary,
  formatRecapMonth,
  sortSessionsNewestFirst,
} from './adminRecapUtils.js';

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function AdminRecapPage({ onSessionExpired }) {
  const [month, setMonth] = useState(currentMonthKey);
  const [teacher, setTeacher] = useState('all');
  const [monthSessions, setMonthSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    getAdminRecap(month, controller.signal)
      .then((result) => {
        setMonthSessions(Array.isArray(result.sessions) ? result.sessions : []);
        setTruncated(Boolean(result.truncated));
      })
      .catch((requestError) => {
        if (requestError.name === 'AbortError') return;
        if (requestError.status === 401) {
          onSessionExpired?.();
          return;
        }
        setMonthSessions([]);
        setError(requestError.message || 'Rekap sesi gagal dimuat.');
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [month, onSessionExpired]);

  const teacherSummary = useMemo(() => buildTeacherSummary(monthSessions), [monthSessions]);
  const teacherOptions = useMemo(
    () => [...new Set(monthSessions.map((session) => session.teacher))].sort(),
    [monthSessions],
  );
  const visibleSessions = useMemo(() => {
    const filtered = teacher === 'all'
      ? monthSessions
      : monthSessions.filter((session) => session.teacher === teacher);
    return sortSessionsNewestFirst(filtered);
  }, [monthSessions, teacher]);
  const totals = useMemo(() => buildRecapTotals(visibleSessions), [visibleSessions]);
  const activeTeacherCount = new Set(visibleSessions.map((session) => session.teacher)).size;
  const monthLabel = formatRecapMonth(month);

  function handleMonthChange(event) {
    setMonth(event.target.value);
    setTeacher('all');
  }

  function handleTeacherCardSelect(name) {
    setTeacher((current) => current === name ? 'all' : name);
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading admin-recap-heading">
        <div>
          <span className="admin-kicker">Jurnal</span>
          <h1>Rekap Sesi</h1>
          <p>Pantau jumlah sesi setiap pengajar per bulan, lalu buka detail jurnalnya.</p>
        </div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact">
        <span className="admin-demo-dot" aria-hidden="true" />
        <span><strong>Supabase live</strong> · Data di halaman ini dibaca langsung dari database environment yang sedang aktif.</span>
      </div>
      {error && <div className="admin-inline-notice" role="alert">{error}</div>}
      {truncated && <div className="admin-inline-notice" role="status">Hasil bulan ini sangat besar dan dibatasi sampai 5.000 sesi.</div>}

      <section className="admin-panel admin-recap-filter-panel" aria-label="Filter rekap sesi">
        <div className="admin-filter-row">
          <label><span>Bulan</span><input type="month" value={month} onChange={handleMonthChange} disabled={loading} /></label>
          <label>
            <span>Pengajar</span>
            <select value={teacher} onChange={(event) => setTeacher(event.target.value)} disabled={loading}>
              <option value="all">Semua Pengajar</option>
              {teacherOptions.map((name) => <option value={name} key={name}>{name}</option>)}
            </select>
          </label>
          <div className="admin-filter-summary">
            <span>Menampilkan</span>
            <strong>{loading ? 'Memuat...' : `${visibleSessions.length} sesi`}</strong>
            <small>{teacher === 'all' ? monthLabel : `${teacher} · ${monthLabel}`}</small>
          </div>
          {teacher !== 'all' && <button type="button" className="admin-filter-reset" onClick={() => setTeacher('all')}>Reset pengajar</button>}
        </div>
      </section>

      <AdminRecapMetrics sessionCount={visibleSessions.length} teacherCount={activeTeacherCount} totals={totals} monthLabel={monthLabel} teacher={teacher} />
      <AdminTeacherSessionSummary items={teacherSummary} selectedTeacher={teacher} onSelect={handleTeacherCardSelect} totalSessions={monthSessions.length} />
      <AdminRecapTable sessions={visibleSessions} teacher={teacher} loading={loading} />
    </div>
  );
}
