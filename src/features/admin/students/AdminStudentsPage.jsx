import { useEffect, useMemo, useState } from 'react';
import AdminStudentForm from './AdminStudentForm.jsx';
import AdminStudentTable from './AdminStudentTable.jsx';
import AdminStudentToolbar from './AdminStudentToolbar.jsx';
import { createAdminStudent, getAdminStudents, setAdminStudentActive, updateAdminStudent } from './adminStudentApi.js';
import { filterStudents } from './adminStudentUtils.js';

function sortStudents(students) {
  return [...students].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export default function AdminStudentsPage({ onSessionExpired }) {
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [editingStudent, setEditingStudent] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');

  const filteredStudents = useMemo(
    () => filterStudents(students, search, category, status),
    [students, search, category, status],
  );
  const activeCount = students.filter((student) => student.isActive).length;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getAdminStudents(controller.signal)
      .then((payload) => {
        setStudents(sortStudents(payload.students || []));
        setLoadError('');
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        if (error.status === 401) return onSessionExpired?.();
        setLoadError(error.message || 'Data siswa gagal dimuat.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [onSessionExpired]);

  function openCreate() {
    setEditingStudent(null);
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(student) {
    setEditingStudent(student);
    setFormError('');
    setFormOpen(true);
  }

  async function saveStudent(value) {
    setFormBusy(true);
    setFormError('');
    try {
      const payload = editingStudent
        ? await updateAdminStudent(editingStudent.id, value)
        : await createAdminStudent(value);
      const saved = payload.student;
      setStudents((current) => sortStudents(
        editingStudent
          ? current.map((student) => student.id === saved.id ? saved : student)
          : [...current, saved],
      ));
      setNotice(`${saved.name} ${editingStudent ? 'berhasil diperbarui' : 'berhasil ditambahkan'}.`);
      setFormOpen(false);
      setEditingStudent(null);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setFormError(error.message || 'Data siswa belum dapat disimpan.');
    } finally {
      setFormBusy(false);
    }
  }

  async function toggleStudentStatus(student) {
    setBusyId(student.id);
    setLoadError('');
    try {
      const payload = await setAdminStudentActive(student.id, !student.isActive);
      const saved = payload.student;
      setStudents((current) => current.map((item) => item.id === saved.id ? saved : item));
      setNotice(`${saved.name} sekarang ${saved.isActive ? 'aktif' : 'nonaktif'}.`);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setLoadError(error.message || 'Status siswa belum dapat diubah.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Master Data</span><h1>Siswa</h1><p>Kelola siswa, kategori, jenjang, dan visibilitas pada form jurnal.</p></div>
        <div className="admin-master-summary"><strong>{activeCount}</strong><span>aktif dari {students.length}</span></div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact"><span className="admin-demo-dot" /><strong>P26E Local</strong><span>Data siswa tersimpan langsung ke Supabase lokal.</span></div>
      {notice && <div className="admin-success-notice" role="status">✓ {notice}</div>}
      {loadError && <div className="admin-form-error" role="alert">{loadError}</div>}

      <section className="admin-panel">
        <AdminStudentToolbar search={search} category={category} status={status} onSearchChange={setSearch} onCategoryChange={setCategory} onStatusChange={setStatus} onAdd={openCreate} />
        <AdminStudentTable busyId={busyId} loading={loading} students={filteredStudents} onEdit={openEdit} onToggleStatus={toggleStudentStatus} />
      </section>

      {formOpen && (
        <AdminStudentForm
          busy={formBusy}
          serverError={formError}
          student={editingStudent}
          students={students}
          onCancel={() => !formBusy && setFormOpen(false)}
          onSave={saveStudent}
        />
      )}
    </div>
  );
}
