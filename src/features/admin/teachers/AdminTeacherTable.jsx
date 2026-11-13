export default function AdminTeacherTable({ busyId, loading, teachers, onEdit, onToggleStatus }) {
  if (loading) {
    return <div className="admin-empty-state" role="status">Memuat data pengajar...</div>;
  }

  if (teachers.length === 0) {
    return <div className="admin-empty-state">Tidak ada pengajar yang cocok dengan filter.</div>;
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-master-table">
        <thead>
          <tr><th>Pengajar</th><th>Kode</th><th>Status</th><th>Aksi</th></tr>
        </thead>
        <tbody>
          {teachers.map((teacher) => {
            const busy = busyId === teacher.id;
            return (
              <tr key={teacher.id}>
                <td><strong>{teacher.name}</strong></td>
                <td><code>{teacher.code}</code></td>
                <td><span className={`admin-status-badge ${teacher.isActive ? 'active' : 'inactive'}`}>{teacher.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                <td>
                  <div className="admin-row-actions">
                    <button type="button" disabled={busy} onClick={() => onEdit(teacher)}>Edit</button>
                    <button type="button" disabled={busy} className={teacher.isActive ? 'danger' : 'success'} onClick={() => onToggleStatus(teacher)}>
                      {busy ? 'Menyimpan...' : teacher.isActive ? 'Nonaktifkan' : 'Aktifkan'}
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
