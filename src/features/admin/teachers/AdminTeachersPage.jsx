import { useEffect, useMemo, useState } from 'react';
import AdminTeacherForm from './AdminTeacherForm.jsx';
import AdminTeacherTable from './AdminTeacherTable.jsx';
import AdminTeacherToolbar from './AdminTeacherToolbar.jsx';
import { createAdminTeacher, getAdminTeachers, setAdminTeacherActive, updateAdminTeacher } from './adminTeacherApi.js';
import { filterTeachers } from './adminTeacherUtils.js';

function sortTeachers(teachers) {
  return [...teachers].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export default function AdminTeachersPage({ onSessionExpired }) {
  const [teachers, setTeachers] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');

  const filteredTeachers = useMemo(() => filterTeachers(teachers, search, status), [teachers, search, status]);
  const activeCount = teachers.filter((teacher) => teacher.isActive).length;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getAdminTeachers(controller.signal)
      .then((payload) => {
        setTeachers(sortTeachers(payload.teachers || []));
        setLoadError('');
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        if (error.status === 401) return onSessionExpired?.();
        setLoadError(error.message || 'Data pengajar gagal dimuat.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [onSessionExpired]);

  function openCreate() {
    setEditingTeacher(null);
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(teacher) {
    setEditingTeacher(teacher);
    setFormError('');
    setFormOpen(true);
  }

  async function saveTeacher(value) {
    setFormBusy(true);
    setFormError('');
    try {
      const payload = editingTeacher
        ? await updateAdminTeacher(editingTeacher.id, value)
        : await createAdminTeacher(value);
      const saved = payload.teacher;
      setTeachers((current) => sortTeachers(
        editingTeacher
          ? current.map((teacher) => teacher.id === saved.id ? saved : teacher)
          : [...current, saved],
      ));
      setNotice(`${saved.name} ${editingTeacher ? 'berhasil diperbarui' : 'berhasil ditambahkan'}.`);
      setFormOpen(false);
      setEditingTeacher(null);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setFormError(error.message || 'Data pengajar belum dapat disimpan.');
    } finally {
      setFormBusy(false);
    }
  }

  async function toggleTeacherStatus(teacher) {
    setBusyId(teacher.id);
    setLoadError('');
    try {
      const payload = await setAdminTeacherActive(teacher.id, !teacher.isActive);
      const saved = payload.teacher;
      setTeachers((current) => current.map((item) => item.id === saved.id ? saved : item));
      setNotice(`${saved.name} sekarang ${saved.isActive ? 'aktif' : 'nonaktif'}.`);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setLoadError(error.message || 'Status pengajar belum dapat diubah.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Master Data</span><h1>Pengajar</h1><p>Kelola daftar pengajar yang tersedia pada form jurnal.</p></div>
        <div className="admin-master-summary"><strong>{activeCount}</strong><span>aktif dari {teachers.length}</span></div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact"><span className="admin-demo-dot" /><strong>P26D Local</strong><span>Data pengajar tersimpan langsung ke Supabase lokal.</span></div>
      {notice && <div className="admin-success-notice" role="status">✓ {notice}</div>}
      {loadError && <div className="admin-form-error" role="alert">{loadError}</div>}

      <section className="admin-panel">
        <AdminTeacherToolbar search={search} status={status} onSearchChange={setSearch} onStatusChange={setStatus} onAdd={openCreate} />
        <AdminTeacherTable busyId={busyId} loading={loading} teachers={filteredTeachers} onEdit={openEdit} onToggleStatus={toggleTeacherStatus} />
      </section>

      {formOpen && (
        <AdminTeacherForm
          busy={formBusy}
          serverError={formError}
          teacher={editingTeacher}
          teachers={teachers}
          onCancel={() => !formBusy && setFormOpen(false)}
          onSave={saveTeacher}
        />
      )}
    </div>
  );
}
