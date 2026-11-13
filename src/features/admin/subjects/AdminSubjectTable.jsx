export default function AdminSubjectTable({ busyId, loading, subjects, onEdit, onToggleStatus }) {
  if (loading) {
    return <div className="admin-empty-state" role="status">Memuat data mata pelajaran...</div>;
  }

  if (subjects.length === 0) {
    return <div className="admin-empty-state">Tidak ada mata pelajaran yang cocok dengan filter.</div>;
  }

  return (
    <div className="admin-table-wrap">
      <table className="admin-master-table">
        <thead><tr><th>Mata Pelajaran</th><th>Kode</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          {subjects.map((subject) => {
            const busy = busyId === subject.id;
            return (
              <tr key={subject.id}>
                <td><strong>{subject.name}</strong></td>
                <td><code>{subject.code}</code></td>
                <td><span className={`admin-status-badge ${subject.isActive ? 'active' : 'inactive'}`}>{subject.isActive ? 'Aktif' : 'Nonaktif'}</span></td>
                <td>
                  <div className="admin-row-actions">
                    <button type="button" disabled={busy} onClick={() => onEdit(subject)}>Edit</button>
                    <button type="button" disabled={busy} className={subject.isActive ? 'danger' : 'success'} onClick={() => onToggleStatus(subject)}>
                      {busy ? 'Menyimpan...' : subject.isActive ? 'Nonaktifkan' : 'Aktifkan'}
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
