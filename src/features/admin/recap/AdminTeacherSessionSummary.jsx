export default function AdminTeacherSessionSummary({ items, selectedTeacher, onSelect, totalSessions }) {
  const maxCount = Math.max(1, ...items.map((item) => item.sessionsCount));

  return (
    <section className="admin-panel admin-teacher-summary-panel">
      <div className="admin-panel-head">
        <div>
          <span>Ringkasan bulanan</span>
          <h2>Jumlah sesi per pengajar</h2>
          <p>Klik nama pengajar untuk melihat detail sesinya.</p>
        </div>
        <span className="admin-recap-total">{totalSessions} sesi</span>
      </div>

      <div className="admin-teacher-count-grid">
        {items.map((item, index) => {
          const selected = selectedTeacher === item.teacher;
          const progress = Math.round((item.sessionsCount / maxCount) * 100);

          return (
            <button
              type="button"
              key={item.teacher}
              className={`admin-teacher-count ${selected ? 'selected' : ''}`}
              onClick={() => onSelect(item.teacher)}
              aria-pressed={selected}
            >
              <span className="admin-teacher-rank">{index + 1}</span>
              <span className="admin-teacher-name">{item.teacher}</span>
              <strong>{item.sessionsCount}</strong>
              <span className="admin-teacher-session-label">sesi</span>
              <span className="admin-teacher-progress" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
              </span>
            </button>
          );
        })}
        {items.length === 0 && <div className="admin-empty-state">Belum ada sesi pada bulan ini.</div>}
      </div>
    </section>
  );
}
