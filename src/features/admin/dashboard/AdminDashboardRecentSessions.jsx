import { formatSessionDate } from './adminDashboardUtils.js';

export default function AdminDashboardRecentSessions({ sessions, onOpenRecap }) {
  return (
    <section className="admin-panel admin-dashboard-recent-panel">
      <div className="admin-panel-head">
        <div>
          <span>Jurnal</span>
          <h2>Aktivitas terbaru</h2>
          <p>Jurnal terbaru pada bulan berjalan.</p>
        </div>
        <button type="button" className="admin-text-btn" onClick={onOpenRecap}>Lihat semua →</button>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-recap-table admin-dashboard-recent-table">
          <thead>
            <tr><th>Pengajar</th><th>Tanggal</th><th>Mapel</th><th>Materi</th><th>Siswa</th><th>Hadir</th><th>S</th><th>I</th><th>A</th></tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td><strong>{session.teacher}</strong></td>
                <td>{formatSessionDate(session.date)}</td>
                <td>{session.subject}</td>
                <td className="admin-material-cell">{session.material}</td>
                <td>{session.students}</td>
                <td className="admin-attendance-present">{session.hadir}</td>
                <td>{session.sakit}</td><td>{session.izin}</td><td>{session.alpa}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {sessions.length === 0 && <div className="admin-empty-state">Belum ada aktivitas jurnal bulan ini.</div>}
      </div>
    </section>
  );
}
