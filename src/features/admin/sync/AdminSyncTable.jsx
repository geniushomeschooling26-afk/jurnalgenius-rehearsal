function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(`${value}T00:00:00`));
}

function formatDateTime(value) {
  if (!value) return 'Belum pernah';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}

export default function AdminSyncTable({ rows, retryingId, retryEnabled, onRetry }) {
  return (
    <section className="admin-panel">
      <div className="admin-panel-head">
        <div><span>Antrean masalah</span><h2>Jurnal belum tersinkron</h2><p>Prioritaskan status gagal, lalu pending yang terlalu lama.</p></div>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-master-table admin-sync-table">
          <thead><tr><th>Tanggal</th><th>Pengajar</th><th>Materi</th><th>Status</th><th>Percobaan terakhir</th><th>Keterangan</th><th>Aksi</th></tr></thead>
          <tbody>
            {rows.map((row) => {
              const retrying = retryingId === row.id;
              return (
                <tr key={row.id}>
                  <td>{formatDate(row.date)}</td>
                  <td><strong>{row.teacher}</strong></td>
                  <td>{row.material}</td>
                  <td><span className={`admin-sync-badge ${row.status}`}>{row.status === 'failed' ? 'Gagal' : 'Menunggu'}</span></td>
                  <td>{formatDateTime(row.lastAttemptAt)}</td>
                  <td className="admin-sync-error-cell">{row.error || 'Menunggu proses mirror otomatis.'}</td>
                  <td><button type="button" className="admin-secondary-btn admin-sync-retry" disabled={!retryEnabled || retrying} title={retryEnabled ? 'Coba sinkronkan ulang jurnal ini' : 'Google Sheet mirror belum dikonfigurasi'} onClick={() => onRetry(row.id)}>{retrying ? 'Memproses...' : 'Retry'}</button></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan="7"><div className="admin-empty-state"><strong>Tidak ada masalah sinkronisasi.</strong><span>Semua jurnal pada filter ini sudah bersih.</span></div></td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
