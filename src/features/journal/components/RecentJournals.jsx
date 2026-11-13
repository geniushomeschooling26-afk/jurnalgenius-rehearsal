import { canEditJournal, formatHistoryDate } from '../journalUtils.js';

export default function RecentJournals({ items, loading, onEdit, limit = 5, variant = 'default' }) {
  if (loading && items.length === 0) return <div className="empty mini"><span className="e">⏳</span>Memuat riwayat jurnal...</div>;
  if (items.length === 0) return <div className="empty mini"><span className="e">🗓️</span>Belum ada jurnal.</div>;

  const auditMode = variant === 'audit';

  return (
    <div className={`history-list${auditMode ? ' audit' : ''}`}>
      {items.slice(0, limit).map((item) => {
        const subject = item.mataPelajaran || item.mapel || '-';
        const material = item.materiPelajaran || item.materi || '-';
        const time = item.time || formatHistoryDate(item.tanggal);
        const studentCount = item.siswaCount || item.siswa?.length || 0;

        return (
          <div className={`history-item${auditMode ? ' audit-item' : ''}`} key={item.sessionKey}>
            <div className="history-main">
              {auditMode ? (
                <>
                  <div className="history-audit-head">
                    <strong className="history-subject">{subject}</strong>
                    <span className="history-time">{time}</span>
                  </div>
                  <span className="history-material">{material}</span>
                </>
              ) : (
                <>
                  <strong>{time} · {subject}</strong>
                  <span>{material}</span>
                </>
              )}
            </div>
            <div className="history-actions">
              <em>{item.mode === 'queued' ? 'Tertunda' : `${studentCount} siswa`}</em>
              {onEdit && item.mode !== 'queued' && canEditJournal(item) && (
                <button type="button" onClick={() => onEdit(item)}>
                  {auditMode && <span aria-hidden="true">✎</span>} Edit
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
