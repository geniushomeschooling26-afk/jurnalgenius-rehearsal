const ITEMS = [
  { key: 'synced', label: 'Tersinkron', hint: 'Sudah masuk Google Sheet' },
  { key: 'pending', label: 'Menunggu', hint: 'Masih dalam antrean mirror' },
  { key: 'failed', label: 'Gagal', hint: 'Perlu retry atau pemeriksaan' },
];

export default function AdminSyncMetrics({ stats }) {
  return (
    <section className="admin-metrics-grid" aria-label="Ringkasan sinkronisasi">
      {ITEMS.map((item) => (
        <article className={`admin-metric-card admin-sync-metric ${item.key}`} key={item.key}>
          <span>{item.label}</span>
          <strong>{stats[item.key] ?? 0}</strong>
          <small>{item.hint}</small>
        </article>
      ))}
      <article className="admin-metric-card admin-sync-metric config">
        <span>Google Sheet mirror</span>
        <strong className="admin-sync-config-value">{stats.configured ? 'Aktif' : 'Local off'}</strong>
        <small>{stats.configured ? 'Endpoint GAS tersedia' : 'GAS sengaja nonaktif di local dev'}</small>
      </article>
    </section>
  );
}
