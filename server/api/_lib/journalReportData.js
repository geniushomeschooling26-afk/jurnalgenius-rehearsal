import { getJournalHistoryByTeacher } from './journalRead.js';

const CSV_HEADERS = [
  'Kakak Pengajar', 'Tanggal', 'Mata Pelajaran', 'Nama Siswa', 'Materi Pelajaran',
  'Nilai Harian', 'Catatan Akademis', 'Catatan Sikap', 'Status Kehadiran', 'Timestamp', 'Session Key',
];

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sessionStudents(session) {
  return Array.isArray(session?.payload?.siswa) ? session.payload.siswa : [];
}

export function buildJournalReport(kakak, sessions) {
  let hadir = 0;
  let tidakHadir = 0;
  let nilaiTotal = 0;
  let nilaiCount = 0;
  let studentRows = 0;
  const sync = { synced: 0, pending: 0, failed: 0 };

  for (const session of sessions) {
    const syncStatus = ['synced', 'failed'].includes(session.sheetSyncStatus) ? session.sheetSyncStatus : 'pending';
    sync[syncStatus] += 1;

    for (const student of sessionStudents(session)) {
      studentRows += 1;
      if ((student.status || 'Hadir') === 'Hadir') hadir += 1;
      else tidakHadir += 1;
      const score = Number.parseFloat(String(student.nilai ?? '').replace(',', '.'));
      if (Number.isFinite(score)) {
        nilaiTotal += score;
        nilaiCount += 1;
      }
    }
  }

  return {
    kakak,
    sessions,
    stats: {
      sessions: sessions.length,
      studentRows,
      hadir,
      tidakHadir,
      averageScore: nilaiCount ? Math.round((nilaiTotal / nilaiCount) * 10) / 10 : null,
      sync,
    },
  };
}

export function journalReportToCsv(report) {
  const rows = [CSV_HEADERS];
  for (const session of report.sessions) {
    for (const student of sessionStudents(session)) {
      rows.push([
        report.kakak,
        session.tanggal || '',
        session.mapel || session.mataPelajaran || '',
        student.nama || '',
        session.materi || session.materiPelajaran || '',
        student.nilai ?? '',
        student.catatanAkademis || '',
        student.catatanSikap || '',
        student.status || 'Hadir',
        session.submittedAt || session.timestamp || '',
        session.sessionKey || '',
      ]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export async function getJournalReport(kakak, limit = 500) {
  const sessions = await getJournalHistoryByTeacher(kakak, limit);
  return buildJournalReport(kakak, sessions);
}
