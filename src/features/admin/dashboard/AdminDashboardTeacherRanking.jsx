export default function AdminDashboardTeacherRanking({ items, totalSessions, onOpenRecap }) {
  const maxCount = Math.max(1, ...items.map((item) => item.sessionsCount));

  return (
    <section className="admin-panel admin-dashboard-ranking-panel">
      <div className="admin-panel-head">
        <div>
          <span>Bulan berjalan</span>
          <h2>Sesi per pengajar</h2>
          <p>Peringkat berdasarkan jumlah jurnal yang diinput.</p>
        </div>
        <button type="button" className="admin-text-btn" onClick={onOpenRecap}>Buka rekap →</button>
      </div>

      <div className="admin-dashboard-ranking-list">
        {items.map((item, index) => {
          const progress = Math.round((item.sessionsCount / maxCount) * 100);
          return (
            <article className="admin-dashboard-ranking-item" key={item.teacher}>
              <span className="admin-teacher-rank">{index + 1}</span>
              <div>
                <strong>{item.teacher}</strong>
                <span className="admin-dashboard-ranking-track" aria-hidden="true"><span style={{ width: `${progress}%` }} /></span>
              </div>
              <strong>{item.sessionsCount}</strong>
              <small>sesi</small>
            </article>
          );
        })}
        {items.length === 0 && <div className="admin-empty-state">Belum ada sesi pada bulan ini.</div>}
      </div>

      <div className="admin-dashboard-ranking-total"><span>Total sesi bulan ini</span><strong>{totalSessions}</strong></div>
    </section>
  );
}
