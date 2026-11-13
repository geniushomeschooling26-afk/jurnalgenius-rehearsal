export function sanitizeTeacherCodeInput(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 60);
}

export function normalizeTeacherCode(value) {
  return sanitizeTeacherCodeInput(value)
    .trim()
    .replace(/^-+|-+$/g, '');
}

export function validateTeacherForm(values, teachers, editingId = null) {
  const name = String(values.name || '').trim();
  const code = normalizeTeacherCode(values.code);
  const errors = {};

  if (name.length < 3) errors.name = 'Nama pengajar minimal 3 karakter.';
  if (!code) errors.code = 'Kode pengajar wajib diisi.';

  const comparable = teachers.filter((teacher) => teacher.id !== editingId);
  if (comparable.some((teacher) => teacher.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = 'Nama pengajar sudah digunakan.';
  }
  if (comparable.some((teacher) => teacher.code.toLowerCase() === code)) {
    errors.code = 'Kode pengajar sudah digunakan.';
  }

  return { errors, value: { name, code } };
}

export function filterTeachers(teachers, search, status) {
  const query = String(search || '').trim().toLowerCase();
  return teachers.filter((teacher) => {
    const matchesSearch = !query || teacher.name.toLowerCase().includes(query) || teacher.code.toLowerCase().includes(query);
    const matchesStatus = status === 'all' || (status === 'active' ? teacher.isActive : !teacher.isActive);
    return matchesSearch && matchesStatus;
  });
}
