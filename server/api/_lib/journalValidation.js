const ATTENDANCE_STATUSES = new Set(['Hadir', 'Sakit', 'Izin', 'Alpa']);
const SUPPORTED_OPERATIONS = new Set(['create', 'update']);
const MAX_STUDENTS = 100;
const MAX_MATERIAL_LENGTH = 1000;
const MAX_NOTE_LENGTH = 4000;

function text(value) {
  return String(value ?? '').trim();
}

function validationError(code, message, details) {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}

function normalizeScore(value) {
  if (value === '' || value == null) return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : Number.NaN;
}

export function validateJournalPayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return validationError('INVALID_PAYLOAD', 'Payload jurnal tidak valid.');
  }

  const operation = text(input.operation || 'create').toLowerCase();
  if (!SUPPORTED_OPERATIONS.has(operation)) {
    return validationError('OPERATION_NOT_SUPPORTED', 'Operasi jurnal tidak didukung.');
  }

  const kakakPengajar = text(input.kakakPengajar);
  const tanggal = text(input.tanggal);
  const mataPelajaran = text(input.mataPelajaran);
  const materiPelajaran = text(input.materiPelajaran);
  const sessionKey = text(input.sessionKey);
  const originalSessionKey = text(input.originalSessionKey);
  const students = Array.isArray(input.siswa) ? input.siswa : [];

  const missing = [];
  if (!kakakPengajar) missing.push('kakakPengajar');
  if (!tanggal) missing.push('tanggal');
  if (!mataPelajaran) missing.push('mataPelajaran');
  if (!materiPelajaran) missing.push('materiPelajaran');
  if (!sessionKey) missing.push('sessionKey');
  if (operation === 'update' && !originalSessionKey) missing.push('originalSessionKey');
  if (!students.length) missing.push('siswa');
  if (missing.length) {
    return validationError('REQUIRED_FIELDS_MISSING', 'Data jurnal belum lengkap.', { fields: missing });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return validationError('INVALID_DATE', 'Tanggal jurnal harus menggunakan format YYYY-MM-DD.');
  }
  if (materiPelajaran.length > MAX_MATERIAL_LENGTH) {
    return validationError('MATERIAL_TOO_LONG', `Materi maksimal ${MAX_MATERIAL_LENGTH} karakter.`);
  }
  if (students.length > MAX_STUDENTS) {
    return validationError('TOO_MANY_STUDENTS', `Maksimal ${MAX_STUDENTS} siswa per jurnal.`);
  }

  const seen = new Set();
  const normalizedStudents = [];
  const studentErrors = [];

  students.forEach((student, index) => {
    const code = text(student?.id);
    const category = text(student?.kategori);
    const name = text(student?.nama);
    const status = text(student?.status || 'Hadir');
    const academicNote = text(student?.catatanAkademis);
    const attitudeNote = text(student?.catatanSikap);
    const attendanceNote = text(student?.keterangan);
    const score = normalizeScore(student?.nilai);
    const key = `${category}\u0000${code}`;

    const fields = [];
    if (!code) fields.push('id');
    if (!category) fields.push('kategori');
    if (!name) fields.push('nama');
    if (!ATTENDANCE_STATUSES.has(status)) fields.push('status');
    if (Number.isNaN(score) || (score != null && (score < 0 || score > 100))) fields.push('nilai');
    if (status === 'Hadir' && !academicNote) fields.push('catatanAkademis');
    if (status === 'Hadir' && !attitudeNote) fields.push('catatanSikap');
    if (academicNote.length > MAX_NOTE_LENGTH) fields.push('catatanAkademis:length');
    if (attitudeNote.length > MAX_NOTE_LENGTH) fields.push('catatanSikap:length');
    if (attendanceNote.length > MAX_NOTE_LENGTH) fields.push('keterangan:length');
    if (code && category && seen.has(key)) fields.push('duplicateStudent');
    if (code && category) seen.add(key);

    if (fields.length) {
      studentErrors.push({ index, code, category, name, fields });
      return;
    }

    normalizedStudents.push({
      id: code,
      kategori: category,
      nama: name,
      kelas: text(student?.kelas),
      status,
      nilai: status === 'Hadir' ? score : null,
      keterangan: status === 'Hadir' ? '' : attendanceNote,
      catatanAkademis: status === 'Hadir' ? academicNote : '',
      catatanSikap: status === 'Hadir' ? attitudeNote : '',
    });
  });

  if (studentErrors.length) {
    return validationError('INVALID_STUDENTS', 'Data siswa pada jurnal belum valid.', { students: studentErrors });
  }

  return {
    ok: true,
    value: {
      kakakPengajar,
      tanggal,
      mataPelajaran,
      materiPelajaran,
      sessionKey,
      operation,
      originalSessionKey: operation === 'update' ? originalSessionKey : '',
      submittedFrom: text(input.submittedFrom) || 'JurnalGenius Web',
      clientCreatedAt: text(input.clientCreatedAt) || null,
      siswa: normalizedStudents,
    },
  };
}
