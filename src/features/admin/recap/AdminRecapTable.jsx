import { formatRecapDate } from './adminRecapUtils.js';

export default function AdminRecapTable({ sessions, teacher, loading = false }) {
  return (
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div>
          <span>Detail jurnal</span>
          <h2>{teacher === 'all' ? 'Semua sesi' : teacher}</h2>
          <p>Urutan jurnal terbaru ditampilkan lebih dahulu.</p>
        </div>
        <span className="admin-recap-total">{loading ? '...' : `${sessions.length} sesi`}</span>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-recap-table">
          <thead>
            <tr>
              <th scope="col">Pengajar</th><th scope="col">Tanggal</th><th scope="col">Mapel</th><th scope="col">Materi Pelajaran</th>
              <th scope="col">Siswa</th><th scope="col">Hadir</th><th scope="col">Sakit</th><th scope="col">Izin</th><th scope="col">Alpa</th>
            </tr>
          </thead>
          <tbody>
            {!loading && sessions.map((session) => (
              <tr key={session.id}>
                <td><strong>{session.teacher}</strong></td><td>{formatRecapDate(session.date)}</td><td>{session.subject}</td>
                <td className="admin-material-cell">{session.material}</td><td>{session.students}</td>
                <td className="admin-attendance-present">{session.hadir}</td><td>{session.sakit}</td><td>{session.izin}</td><td>{session.alpa}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <div className="admin-empty-state">Memuat rekap sesi dari Supabase...</div>}
        {!loading && sessions.length === 0 && <div className="admin-empty-state">Tidak ada jurnal untuk filter yang dipilih.</div>}
      </div>
    </section>
  );
}
