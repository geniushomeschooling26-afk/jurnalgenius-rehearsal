export default function AdminRecapMetrics({
  sessionCount,
  teacherCount,
  totals,
  monthLabel,
  teacher,
}) {
  const sessionLabel = teacher === 'all' ? 'Total sesi' : `Sesi ${teacher}`;

  return (
    <section className="admin-metrics-grid admin-recap-metrics" aria-label="Ringkasan rekap sesi">
      <article className="admin-metric-card primary">
        <span>{sessionLabel}</span>
        <strong>{sessionCount}</strong>
        <small>{monthLabel}</small>
      </article>
      <article className="admin-metric-card">
        <span>Pengajar aktif</span>
        <strong>{teacherCount}</strong>
        <small>pada hasil filter</small>
      </article>
      <article className="admin-metric-card">
        <span>Siswa tercatat</span>
        <strong>{totals.students}</strong>
        <small>akumulasi semua sesi</small>
      </article>
      <article className="admin-metric-card success">
        <span>Hadir</span>
        <strong>{totals.hadir}</strong>
        <small>{totals.absent} tidak hadir tercatat</small>
      </article>
    </section>
  );
}
