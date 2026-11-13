import { Card, SectionHeader } from './JournalUi.jsx';

function statusColors(status) {
  if (status === 'Hadir') return ['#d1fae5', '#065f46'];
  if (status === 'Sakit') return ['#fef3c7', '#92400e'];
  if (status === 'Izin') return ['#eef2ff', '#3730a3'];
  return ['#fee2e2', '#991b1b'];
}

export default function StepReview({ state, selectedStudents, hadirCount }) {
  const sakit = selectedStudents.filter((s) => (state.absensi[s.id]?.status || 'Hadir') === 'Sakit').length;
  const izinAlpa = selectedStudents.filter((s) => ['Izin', 'Alpa'].includes(state.absensi[s.id]?.status || 'Hadir')).length;
  return (
    <div className="screen active">
      <SectionHeader eyebrow="Langkah 5 dari 5" title="Review Jurnal" sub="Periksa data inti sebelum mengirim" />
      <div className="review-metrics"><div><strong>{state.selSiswa.length}</strong><span>Total Siswa</span></div><div><strong>{hadirCount}</strong><span>Hadir</span></div><div><strong>{sakit}</strong><span>Sakit</span></div><div><strong>{izinAlpa}</strong><span>Izin/Alpa</span></div></div>
      <Card title="Informasi Sesi">
        <div className="rv-info"><div className="rv-row"><span className="rv-k">Kakak Pengajar</span><span className="rv-v">{state.kakak}</span></div><div className="rv-row"><span className="rv-k">Tanggal</span><span className="rv-v">{new Date(`${state.tanggal}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span></div><div className="rv-row"><span className="rv-k">Mata Pelajaran</span><span className="rv-v">{state.mapel}</span></div><div className="rv-row"><span className="rv-k">Materi</span><span className="rv-v">{state.materi}</span></div><div className="rv-row"><span className="rv-k">Jumlah Siswa</span><span className="rv-v">{state.selSiswa.length} siswa · {hadirCount} hadir</span></div></div>
      </Card>
      <Card title="Data Siswa">
        <div className="rv-siswa">{selectedStudents.map((student) => {
          const status = state.absensi[student.id]?.status || 'Hadir';
          const score = state.nilai[student.id] || {};
          const colors = statusColors(status);
          return <details className="rv-detail" key={student.id}><summary><span className="rv-nm">{student.nama}</span><div className="review-summary-right">{score.nilai && <span className="review-score">{score.nilai}</span>}<span className="chip" style={{ background: colors[0], color: colors[1] }}>{status}</span></div></summary><div className="rv-notes"><p><strong>Akademis:</strong> {score.akademis || state.absensi[student.id]?.ket || '-'}</p><p><strong>Sikap:</strong> {score.sikap || '-'}</p></div></details>;
        })}</div>
      </Card>
    </div>
  );
}
