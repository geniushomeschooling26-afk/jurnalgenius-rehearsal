import { useEffect, useState } from 'react';
import { normalizeTeacherCode, sanitizeTeacherCodeInput, validateTeacherForm } from './adminTeacherUtils.js';

export default function AdminTeacherForm({ busy, serverError, teacher, teachers, onCancel, onSave }) {
  const [values, setValues] = useState({ name: '', code: '' });
  const [errors, setErrors] = useState({});
  const isEditing = Boolean(teacher);

  useEffect(() => {
    setValues(teacher ? { name: teacher.name, code: teacher.code } : { name: '', code: '' });
    setErrors({});
  }, [teacher]);

  function handleNameChange(value) {
    setValues((current) => ({
      ...current,
      name: value,
      code: isEditing || current.code ? current.code : normalizeTeacherCode(value),
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    const result = validateTeacherForm(values, teachers, teacher?.id);
    setErrors(result.errors);
    if (Object.keys(result.errors).length > 0) return;
    onSave(result.value);
  }

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => !busy && event.target === event.currentTarget && onCancel()}>
      <section className="admin-master-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-form-title">
        <div className="admin-master-modal-head">
          <div><span className="admin-kicker">Master Data</span><h2 id="teacher-form-title">{isEditing ? 'Edit Pengajar' : 'Tambah Pengajar'}</h2></div>
          <button type="button" className="admin-modal-close" onClick={onCancel} aria-label="Tutup form" disabled={busy}>×</button>
        </div>
        <form className="admin-master-form" onSubmit={handleSubmit} noValidate>
          {serverError && <div className="admin-form-error" role="alert">{serverError}</div>}
          <label>
            <span>Nama Pengajar</span>
            <input autoFocus disabled={busy} value={values.name} onChange={(event) => handleNameChange(event.target.value)} placeholder="Contoh: Kak Ferdi" />
            {errors.name && <small className="admin-field-error">{errors.name}</small>}
          </label>
          <label>
            <span>Kode Pengajar</span>
            <input disabled={busy} value={values.code} onChange={(event) => setValues((current) => ({ ...current, code: sanitizeTeacherCodeInput(event.target.value) }))} placeholder="kak-ferdi" />
            {errors.code ? <small className="admin-field-error">{errors.code}</small> : <small>Dipakai sebagai identifier internal. Gunakan huruf kecil, angka, dan tanda minus.</small>}
          </label>
          <div className="admin-master-form-actions">
            <button type="button" className="admin-secondary-btn" onClick={onCancel} disabled={busy}>Batal</button>
            <button type="submit" className="admin-primary-btn" disabled={busy}>{busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Tambah Pengajar'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
