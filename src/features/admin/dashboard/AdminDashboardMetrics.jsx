function MetricCard({ label, value, sub, tone = 'default' }) {
  return (
    <article className={`admin-metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{sub}</small>
    </article>
  );
}

export default function AdminDashboardMetrics({ stats, monthLabel }) {
  return (
    <section className="admin-metrics-grid" aria-label="Ringkasan dashboard">
      <MetricCard label="Sesi bulan ini" value={stats.sessionCount} sub={`${stats.studentRecords} siswa tercatat · ${monthLabel}`} tone="primary" />
      <MetricCard label="Pengajar aktif" value={stats.activeTeachers} sub={`${stats.teacherSessions.length} mengisi jurnal bulan ini`} />
      <MetricCard label="Siswa aktif" value={stats.activeStudents} sub={`${stats.present} hadir · ${stats.absent} tidak hadir`} tone="success" />
      <MetricCard label="Mata pelajaran aktif" value={stats.activeSubjects} sub="Master data yang dapat dipilih" />
    </section>
  );
}
