export default function AdminStudentTable({ busyId, loading, students, onEdit, onToggleStatus }) {
  if (loading) {
    return <div className="admin-empty-state" role="status">Memuat data siswa...</div>;
  }
  if (students.length === 0) {
    return <div className="admin-empty-state">Tidak ada siswa yang cocok dengan filter.</div>;
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-master-table admin-student-table">
        <thead>
          <tr>
            <th>Siswa</th><th>Kode</th><th>Jenjang</th><th>Kategori</th><th>Semua Siswa</th><th>Status</th><th>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const busy = busyId === student.id;
            return (
              <tr key={student.id}>
                <td><strong>{student.name}</strong></td>
                <td><code>{student.code}</code></td>
                <td><span className="admin-level-badge">{student.level}</span></td>
                <td><span className={`admin-category-badge ${student.category === 'Independent' ? 'independent' : ''}`}>{student.category}</span></td>
                <td>{student.displayAll ? <span className="admin-display-all yes">Ya</span> : <span className="admin-display-all">Tidak</span>}</td>
                <td><span className={`admin-status-badge ${student.isActive ? 'active' : 'inactive'}`}>{student.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                <td>
                  <div className="admin-row-actions">
                    <button type="button" disabled={busy} onClick={() => onEdit(student)}>Edit</button>
                    <button type="button" disabled={busy} className={student.isActive ? 'danger' : 'success'} onClick={() => onToggleStatus(student)}>
                      {busy ? 'Menyimpan...' : student.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
