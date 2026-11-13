export default function AdminSyncToolbar({ query, status, onQueryChange, onStatusChange, issueCount }) {
  return (
    <div className="admin-sync-toolbar">
      <label className="admin-master-search">
        <span>Cari jurnal</span>
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Pengajar atau materi..."
        />
      </label>
      <label>
        <span>Status</span>
        <select value={status} onChange={(event) => onStatusChange(event.target.value)}>
          <option value="all">Semua masalah</option>
          <option value="failed">Gagal</option>
          <option value="pending">Menunggu</option>
        </select>
      </label>
      <div className="admin-filter-summary admin-sync-summary">
        <span>Ditampilkan</span>
        <strong>{issueCount} jurnal</strong>
        <small>Pending + failed</small>
      </div>
    </div>
  );
}
