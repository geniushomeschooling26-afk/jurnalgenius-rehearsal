import { useEffect, useState } from 'react';
import { STUDENT_CATEGORIES, STUDENT_LEVELS, sanitizeStudentCodeInput, validateStudentForm } from './adminStudentUtils.js';

const EMPTY_VALUES = { name: '', code: '', level: 'SD', category: 'SD', displayAll: true };

export default function AdminStudentForm({ busy, serverError, student, students, onCancel, onSave }) {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [errors, setErrors] = useState({});
  const isEditing = Boolean(student);

  useEffect(() => {
    setValues(student ? {
      name: student.name,
      code: student.code,
      level: student.level,
      category: student.category,
      displayAll: student.displayAll,
    } : EMPTY_VALUES);
    setErrors({});
  }, [student]);

  function updateCategory(category) {
    setValues((current) => ({
      ...current,
      category,
      level: category === 'Independent' ? current.level : category,
    }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = validateStudentForm(values, students, student?.id);
    setErrors(result.errors);
    if (Object.keys(result.errors).length > 0) return;
    onSave(result.value);
  }

  return (
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !busy && onCancel()}>
      <section className="admin-master-modal admin-student-modal" role="dialog" aria-modal="true" aria-labelledby="student-form-title">
        <div className="admin-master-modal-head">
          <div><span className="admin-kicker">Master Data</span><h2 id="student-form-title">{isEditing ? 'Edit Siswa' : 'Tambah Siswa'}</h2></div>
          <button type="button" className="admin-modal-close" disabled={busy} onClick={onCancel} aria-label="Tutup form">×</button>
        </div>
        <form className="admin-master-form" onSubmit={handleSubmit} noValidate>
          {serverError && <div className="admin-form-error" role="alert">{serverError}</div>}
          <label>
            <span>Nama Siswa</span>
            <input autoFocus disabled={busy} value={values.name} onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))} placeholder="Contoh: Azzam" />
            {errors.name && <small className="admin-field-error">{errors.name}</small>}
          </label>
          <label>
            <span>Kode Siswa</span>
            <input disabled={busy} value={values.code} onChange={(event) => setValues((current) => ({ ...current, code: sanitizeStudentCodeInput(event.target.value) }))} placeholder="Contoh: SD001" />
            {errors.code ? <small className="admin-field-error">{errors.code}</small> : <small>Kode boleh sama jika kategorinya berbeda.</small>}
          </label>
          <div className="admin-master-form-grid">
            <label>
              <span>Kategori</span>
              <select disabled={busy} value={values.category} onChange={(event) => updateCategory(event.target.value)}>
                {STUDENT_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              {errors.category && <small className="admin-field-error">{errors.category}</small>}
            </label>
            <label>
              <span>Jenjang</span>
              <select
                value={values.level}
                disabled={busy || values.category !== 'Independent'}
                onChange={(event) => setValues((current) => ({ ...current, level: event.target.value }))}
              >
                {STUDENT_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              {errors.level ? <small className="admin-field-error">{errors.level}</small> : values.category !== 'Independent' && <small>Mengikuti kategori otomatis.</small>}
            </label>
          </div>
          <label className="admin-checkbox-field">
            <input disabled={busy} type="checkbox" checked={values.displayAll} onChange={(event) => setValues((current) => ({ ...current, displayAll: event.target.checked }))} />
            <span><strong>Tampil di “Semua Siswa”</strong><small>Siswa ikut muncul saat pengajar memilih filter Semua Siswa di jurnal.</small></span>
          </label>
          <div className="admin-master-form-actions">
            <button type="button" className="admin-secondary-btn" disabled={busy} onClick={onCancel}>Batal</button>
            <button type="submit" className="admin-primary-btn" disabled={busy}>{busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Tambah Siswa'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
