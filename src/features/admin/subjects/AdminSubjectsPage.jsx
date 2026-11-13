import { useEffect, useMemo, useState } from 'react';
import AdminSubjectForm from './AdminSubjectForm.jsx';
import AdminSubjectTable from './AdminSubjectTable.jsx';
import AdminSubjectToolbar from './AdminSubjectToolbar.jsx';
import { createAdminSubject, getAdminSubjects, setAdminSubjectActive, updateAdminSubject } from './adminSubjectApi.js';
import { filterSubjects } from './adminSubjectUtils.js';

function sortSubjects(subjects) {
  return [...subjects].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export default function AdminSubjectsPage({ onSessionExpired }) {
  const [subjects, setSubjects] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [editingSubject, setEditingSubject] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');

  const filteredSubjects = useMemo(() => filterSubjects(subjects, search, status), [subjects, search, status]);
  const activeCount = subjects.filter((subject) => subject.isActive).length;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getAdminSubjects(controller.signal)
      .then((payload) => {
        setSubjects(sortSubjects(payload.subjects || []));
        setLoadError('');
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        if (error.status === 401) return onSessionExpired?.();
        setLoadError(error.message || 'Data mata pelajaran gagal dimuat.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [onSessionExpired]);

  function openCreate() {
    setEditingSubject(null);
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(subject) {
    setEditingSubject(subject);
    setFormError('');
    setFormOpen(true);
  }

  async function saveSubject(value) {
    setFormBusy(true);
    setFormError('');
    try {
      const payload = editingSubject
        ? await updateAdminSubject(editingSubject.id, value)
        : await createAdminSubject(value);
      const saved = payload.subject;
      setSubjects((current) => sortSubjects(
        editingSubject
          ? current.map((subject) => subject.id === saved.id ? saved : subject)
          : [...current, saved],
      ));
      setNotice(`${saved.name} ${editingSubject ? 'berhasil diperbarui' : 'berhasil ditambahkan'}.`);
      setFormOpen(false);
      setEditingSubject(null);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setFormError(error.message || 'Data mata pelajaran belum dapat disimpan.');
    } finally {
      setFormBusy(false);
    }
  }

  async function toggleSubjectStatus(subject) {
    setBusyId(subject.id);
    setLoadError('');
    try {
      const payload = await setAdminSubjectActive(subject.id, !subject.isActive);
      const saved = payload.subject;
      setSubjects((current) => current.map((item) => item.id === saved.id ? saved : item));
      setNotice(`${saved.name} sekarang ${saved.isActive ? 'aktif' : 'nonaktif'}.`);
    } catch (error) {
      if (error.status === 401) return onSessionExpired?.();
      setLoadError(error.message || 'Status mata pelajaran belum dapat diubah.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Master Data</span><h1>Mata Pelajaran</h1><p>Kelola mata pelajaran yang tersedia pada pengisian jurnal.</p></div>
        <div className="admin-master-summary"><strong>{activeCount}</strong><span>aktif dari {subjects.length}</span></div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact"><span className="admin-demo-dot" /><strong>P26F Local</strong><span>Data mata pelajaran tersimpan langsung ke Supabase lokal.</span></div>
      {notice && <div className="admin-success-notice" role="status">✓ {notice}</div>}
      {loadError && <div className="admin-form-error" role="alert">{loadError}</div>}

      <section className="admin-panel">
        <AdminSubjectToolbar search={search} status={status} onSearchChange={setSearch} onStatusChange={setStatus} onAdd={openCreate} />
        <AdminSubjectTable busyId={busyId} loading={loading} subjects={filteredSubjects} onEdit={openEdit} onToggleStatus={toggleSubjectStatus} />
      </section>

      {formOpen && (
        <AdminSubjectForm
          busy={formBusy}
          serverError={formError}
          subject={editingSubject}
          subjects={subjects}
          onCancel={() => !formBusy && setFormOpen(false)}
          onSave={saveSubject}
        />
      )}
    </div>
  );
}
