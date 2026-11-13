import RecentJournals from './RecentJournals.jsx';

export default function JournalSuccess({ lastResult, state, hadirCount, queue, todaysHistory, onReset, onDashboard, backLabel = '🏠 Kembali ke Dashboard', onEdit, onExport, onRetry }) {
  const queued = lastResult?.mode === 'queued';
  return (
    <div id="screen-success" className="active">
      <div className="suc-ico">✓</div>
      <div className="suc-title">{queued ? 'Jurnal Disimpan di Antrean' : lastResult?.action === 'update' ? 'Jurnal Diperbarui!' : 'Jurnal Terkirim!'}</div>
      <div className="suc-sub">{queued ? 'Data aman di perangkat, tetapi belum terkirim. Coba lagi saat koneksi siap.' : lastResult?.action === 'update' ? 'Perubahan berhasil disimpan. Laporan admin akan disinkronkan otomatis.' : 'Data berhasil tersimpan. Laporan admin sedang disinkronkan otomatis.'}</div>
      <div className="suc-stats"><div className="stat-c"><div className="stat-n">{lastResult?.siswaCount || state.selSiswa.length}</div><div className="stat-l">Siswa</div></div><div className="stat-c"><div className="stat-n">{lastResult?.hadirCount || hadirCount}</div><div className="stat-l">Hadir</div></div><div className="stat-c"><div className="stat-n">{state.mapel.substring(0, 7)}</div><div className="stat-l">Mapel</div></div></div>
      <div className="success-primary-actions">
        {queued ? <button className="btn-p" onClick={onRetry}>↻ Coba Kirim Lagi</button> : <button className="btn-p" onClick={onReset}>↩ Input Jurnal Baru</button>}
        <button className="btn-s" onClick={onDashboard}>{backLabel}</button>
      </div>
      <details className="success-more"><summary>Opsi lainnya</summary><div className="success-more-actions">{queued && <button className="btn-s" onClick={onReset}>Input Jurnal Baru</button>}{!queued && <button className="btn-s" onClick={() => onEdit(lastResult)}>✏️ Edit Jurnal</button>}<button className="btn-s" onClick={onExport}>Laporan</button>{queue.length > 0 && !queued && <button className="btn-s" onClick={onRetry}>Kirim Antrean</button>}</div></details>
      <div className="success-history"><strong>Riwayat hari ini</strong><RecentJournals items={todaysHistory} loading={false} onEdit={onEdit} limit={4} /></div>
    </div>
  );
}
