import { STUDENT_CATEGORIES } from './adminStudentUtils.js';

export default function AdminStudentToolbar({ search, category, status, onSearchChange, onCategoryChange, onStatusChange, onAdd }) {
  return (
    <section className="admin-master-toolbar admin-student-toolbar" aria-label="Filter siswa">
      <label className="admin-master-search">
        <span>Cari siswa</span>
        <input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Nama atau kode siswa"
        />
      </label>
      <label>
        <span>Kategori</span>
        <select value={category} onChange={(event) => onCategoryChange(event.target.value)}>
          <option value="all">Semua kategori</option>
          {STUDENT_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label>
        <span>Status</span>
        <select value={status} onChange={(event) => onStatusChange(event.target.value)}>
          <option value="all">Semua status</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </select>
      </label>
      <button type="button" className="admin-primary-btn admin-master-add" onClick={onAdd}>+ Tambah Siswa</button>
    </section>
  );
}
