export default function AdminSubjectToolbar({ search, status, onSearchChange, onStatusChange, onAdd }) {
  return (
    <section className="admin-master-toolbar" aria-label="Filter mata pelajaran">
      <label className="admin-master-search">
        <span>Cari mata pelajaran</span>
        <input type="search" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Nama atau kode mata pelajaran" />
      </label>
      <label className="admin-master-status-filter">
        <span>Status</span>
        <select value={status} onChange={(event) => onStatusChange(event.target.value)}>
          <option value="all">Semua status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </label>
      <button type="button" className="admin-primary-btn admin-master-add" onClick={onAdd}>+ Tambah Mata Pelajaran</button>
    </section>
  );
}
