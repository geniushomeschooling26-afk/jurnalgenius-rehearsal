export function sanitizeSubjectCodeInput(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 60);
}

export function normalizeSubjectCode(value) {
  return sanitizeSubjectCodeInput(value).trim().replace(/^-+|-+$/g, '');
}

export function validateSubjectForm(values, subjects, editingId = null) {
  const name = String(values.name || '').trim();
  const code = normalizeSubjectCode(values.code);
  const errors = {};

  if (name.length < 2) errors.name = 'Nama mata pelajaran minimal 2 karakter.';
  if (!code) errors.code = 'Kode mata pelajaran wajib diisi.';

  const comparable = subjects.filter((subject) => subject.id !== editingId);
  if (comparable.some((subject) => subject.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = 'Nama mata pelajaran sudah digunakan.';
  }
  if (comparable.some((subject) => subject.code.toLowerCase() === code)) {
    errors.code = 'Kode mata pelajaran sudah digunakan.';
  }

  return { errors, value: { name, code } };
}

export function filterSubjects(subjects, search, status) {
  const query = String(search || '').trim().toLowerCase();
  return subjects.filter((subject) => {
    const matchesSearch = !query
      || subject.name.toLowerCase().includes(query)
      || subject.code.toLowerCase().includes(query);
    const matchesStatus = status === 'all' || (status === 'active' ? subject.isActive : !subject.isActive);
    return matchesSearch && matchesStatus;
  });
}
