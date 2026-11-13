export const STUDENT_LEVELS = ['SD', 'SMP', 'SMA'];
export const STUDENT_CATEGORIES = ['SD', 'SMP', 'SMA', 'Independent'];

export function sanitizeStudentCodeInput(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 40);
}

export function normalizeStudentCode(value) {
  return sanitizeStudentCodeInput(value).replace(/^-+|-+$/g, '');
}

export function validateStudentForm(values, students, editingId = null) {
  const name = String(values.name || '').trim();
  const code = normalizeStudentCode(values.code);
  const level = STUDENT_LEVELS.includes(values.level) ? values.level : '';
  const category = STUDENT_CATEGORIES.includes(values.category) ? values.category : '';
  const displayAll = Boolean(values.displayAll);
  const errors = {};

  if (name.length < 2) errors.name = 'Nama siswa minimal 2 karakter.';
  if (!code) errors.code = 'Kode siswa wajib diisi.';
  if (!level) errors.level = 'Jenjang siswa wajib dipilih.';
  if (!category) errors.category = 'Kategori siswa wajib dipilih.';
  if (category && category !== 'Independent' && level && category !== level) {
    errors.level = `Jenjang harus ${category} untuk kategori ${category}.`;
  }

  const comparable = students.filter((student) => student.id !== editingId);
  if (code && category && comparable.some((student) => (
    student.code.toUpperCase() === code && student.category === category
  ))) {
    errors.code = 'Kode sudah digunakan pada kategori yang sama.';
  }

  return { errors, value: { name, code, level, category, displayAll } };
}

export function filterStudents(students, search, category, status) {
  const query = String(search || '').trim().toLowerCase();
  return students.filter((student) => {
    const matchesSearch = !query
      || student.name.toLowerCase().includes(query)
      || student.code.toLowerCase().includes(query);
    const matchesCategory = category === 'all' || student.category === category;
    const matchesStatus = status === 'all' || (status === 'active' ? student.isActive : !student.isActive);
    return matchesSearch && matchesCategory && matchesStatus;
  });
}
