import { useEffect, useState } from 'react';
import { normalizeSubjectCode, sanitizeSubjectCodeInput, validateSubjectForm } from './adminSubjectUtils.js';

export default function AdminSubjectForm({ busy, serverError, subject, subjects, onCancel, onSave }) {
  const [values, setValues] = useState({ name: '', code: '' });
  const [errors, setErrors] = useState({});
  const isEditing = Boolean(subject);

  useEffect(() => {
    setValues(subject ? { name: subject.name, code: subject.code } : { name: '', code: '' });
    setErrors({});
  }, [subject]);

  function handleNameChange(value) {
    setValues((current) => ({
      ...current,
      name: value,
      code: isEditing || current.code ? current.code : normalizeSubjectCode(value),
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    const result = validateSubjectForm(values, subjects, subject?.id);
    setErrors(result.errors);
    if (Object.keys(result.errors).length > 0) return;
    onSave(result.value);
  }

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => !busy && event.target === event.currentTarget && onCancel()}>
      <section className="admin-master-modal" role="dialog" aria-modal="true" aria-labelledby="subject-form-title">
        <div className="admin-master-modal-head">
          <div><span className="admin-kicker">Master Data</span><h2 id="subject-form-title">{isEditing ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}</h2></div>
          <button type="button" className="admin-modal-close" onClick={onCancel} aria-label="Tutup form" disabled={busy}>×</button>
        </div>
        <form className="admin-master-form" onSubmit={handleSubmit} noValidate>
          {serverError && <div className="admin-form-error" role="alert">{serverError}</div>}
          <label>
            <span>Nama Mata Pelajaran</span>
            <input autoFocus disabled={busy} value={values.name} onChange={(event) => handleNameChange(event.target.value)} placeholder="Contoh: Bahasa Inggris" />
            {errors.name && <small className="admin-field-error">{errors.name}</small>}
          </label>
          <label>
            <span>Kode Mata Pelajaran</span>
            <input disabled={busy} value={values.code} onChange={(event) => setValues((current) => ({ ...current, code: sanitizeSubjectCodeInput(event.target.value) }))} placeholder="bahasa-inggris" />
            {errors.code ? <small className="admin-field-error">{errors.code}</small> : <small>Gunakan huruf kecil, angka, dan tanda minus.</small>}
          </label>
          <div className="admin-master-form-actions">
            <button type="button" className="admin-secondary-btn" onClick={onCancel} disabled={busy}>Batal</button>
            <button type="submit" className="admin-primary-btn" disabled={busy}>{busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Tambah Mata Pelajaran'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
