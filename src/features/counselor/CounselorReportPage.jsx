import { useEffect, useMemo, useState } from 'react';
import CounselorLoginPage from './CounselorLoginPage.jsx';
import {
  counselorSession, loginCounselor, logoutCounselor, listCounselorStudents,
  listCounselorReports, createCounselorReport, editCounselorReport, submitCounselorReport,
} from './counselorApi.js';
import './counselor.css';

const LABELS = {
  draft: 'Draf', submitted: 'Terkirim · Masuk Draf Laporan Orang Tua',
  revision_requested: 'Perlu Revisi', verified: 'Terverifikasi',
};
const emptyNotes = { behaviorDescription: '', followUpPlan: '' };

function jakartaMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', timeZone: 'Asia/Jakarta',
  }).formatToParts(new Date());
  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  return year + '-' + month;
}

export default function CounselorReportPage({ onBack }) {
  const [auth, setAuth] = useState('checking');
  const [counselorName, setCounselorName] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [month, setMonth] = useState(jakartaMonth);
  const [students, setStudents] = useState([]);
  const [reports, setReports] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [notes, setNotes] = useState(emptyNotes);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let mounted = true;
    counselorSession().then(result => {
      if (!mounted) return;
      setAuth(result.authenticated ? 'authenticated' : 'anonymous');
      setCounselorName(result.counselor?.name || '');
    }).catch(() => {
      if (mounted) { setAuth('anonymous'); setError('Status sesi konselor belum dapat diperiksa.'); }
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (auth !== 'authenticated') return;
    let mounted = true;
    setLoading(true);
    listCounselorStudents().then(result => {
      if (mounted) setStudents(result.students || []);
    }).catch(err => {
      if (mounted) { setError(err.message); if (err.status === 401) setAuth('anonymous'); }
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [auth]);

  useEffect(() => {
    if (auth !== 'authenticated') return;
    let mounted = true;
    setLoading(true);
    listCounselorReports(month, page).then(result => {
      if (!mounted) return;
      setReports(result.reports || []);
      setHasMore(Boolean(result.hasMore));
      setStudentId('');
      setSelectedReport(null);
      setNotes(emptyNotes);
      setDirty(false);
    }).catch(err => {
      if (mounted) { setError(err.message); if (err.status === 401) setAuth('anonymous'); }
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [auth, month, page]);

  const currentStudent = useMemo(() => students.find(s => s.id === studentId), [studentId, students]);
  const locked = Boolean(selectedReport && ['submitted', 'verified'].includes(selectedReport.status));

  function setReportForStudent(id) {
    if (dirty && !window.confirm('Perubahan belum disimpan. Abaikan perubahan?')) return;
    setError(''); setNotice('');
    setStudentId(id);
    const report = reports.find(item => item.studentId === id) || null;
    setSelectedReport(report);
    setNotes(report ? {
      behaviorDescription: report.behaviorDescription,
      followUpPlan: report.followUpPlan,
    } : emptyNotes);
    setDirty(false);
  }

  async function refreshReports() {
    const result = await listCounselorReports(month, page);
    setReports(result.reports || []);
    setHasMore(Boolean(result.hasMore));
  }

  async function login(password) {
    setPasswordBusy(true); setError('');
    try {
      const result = await loginCounselor(password);
      setCounselorName(result.counselor?.name || '');
      setAuth('authenticated');
    } catch (err) { setError(err.message); }
    finally { setPasswordBusy(false); }
  }

  async function exit() {
    if (dirty && !window.confirm('Ada catatan belum disimpan. Keluar dan abaikan perubahan?')) return;
    setBusy(true); setError('');
    try {
      // Explicit logout: teacher names in the shared journal UI are not identities.
      await logoutCounselor();
      setSelectedReport(null);
      setStudents([]);
      setReports([]);
      setNotes(emptyNotes);
      setAuth('anonymous');
      onBack();
    } catch (err) { setError('Gagal mengakhiri sesi konselor: ' + err.message); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    if (!studentId || locked) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const report = selectedReport
        ? (await editCounselorReport(selectedReport.id, { ...notes, expectedVersion: selectedReport.version })).report
        : (await createCounselorReport({ studentId, month, ...notes })).report;
      setSelectedReport(report);
      setDirty(false);
      setNotice('Draf konselor berhasil disimpan.');
      await refreshReports();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function submit() {
    if (!selectedReport || locked) return;
    if (dirty) { setError('Simpan perubahan draf sebelum mengirim laporan.'); return; }
    if (!notes.behaviorDescription.trim() || !notes.followUpPlan.trim()) {
      setError('Deskripsi perilaku dan langkah tindak lanjut harus diisi.');
      return;
    }
    if (!window.confirm('Kirim laporan konselor? Setelah dikirim, catatan otomatis masuk ke draf laporan orang tua untuk siswa dan bulan ini serta terkunci untuk diedit.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await submitCounselorReport(selectedReport.id, selectedReport.version);
      setSelectedReport(result.report);
      setNotice('Laporan terkirim dan otomatis masuk ke draf laporan orang tua. Tidak perlu verifikasi admin.');
      await refreshReports();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (auth === 'checking') return <div className="account-page counselor-page"><section className="account-card" role="status">Memeriksa sesi konselor...</section></div>;
  if (auth === 'anonymous') return <CounselorLoginPage busy={passwordBusy} error={error} onLogin={login} onBack={onBack} />;

  return (
    <div className="account-page counselor-page">
      <section className="account-card counselor-card">
        <div className="counselor-heading">
          <div>
            <div className="account-eyebrow">Genius Homeschooling · Khusus Konselor</div>
            <h1>Laporan Konselor</h1>
            <p>{counselorName} · evaluasi bulanan siswa</p>
          </div>
          <button className="mini-change-btn" disabled={busy} onClick={exit}>Keluar dan Akhiri Sesi</button>
        </div>
        {error && <div className="app-alert danger" role="alert">{error}</div>}
        {notice && <div className="app-alert info" role="status">{notice}</div>}
        <div className="counselor-toolbar">
          <label>Bulan laporan<input className="ctrl" type="month" value={month} disabled={busy||loading} onChange={e => { if (e.target.value && (!dirty || window.confirm('Abaikan perubahan belum disimpan?'))) { setMonth(e.target.value); setPage(1); } }} /></label>
          <label>Nama siswa
            <select className="ctrl" value={studentId} disabled={busy||loading} onChange={e => setReportForStudent(e.target.value)}>
              <option value="">Pilih siswa...</option>
              {students.map(student => <option key={student.id} value={student.id}>{student.name} · {student.level} · {student.code}</option>)}
            </select>
          </label>
        </div>
        {loading && <p role="status">Memuat data konselor...</p>}
        {studentId && currentStudent && (
          <section className="counselor-editor">
            <h2>{currentStudent.name}</h2>
            <p className="counselor-caption">Periode {month} · {selectedReport ? LABELS[selectedReport.status] : 'Laporan baru'}</p>
            {selectedReport?.revisionNote && <div className="app-alert info"><strong>Catatan revisi admin:</strong> {selectedReport.revisionNote}</div>}
            {locked && <div className="app-alert info">Laporan telah dikirim dan masuk ke draf laporan orang tua. Pengubahan dinonaktifkan.</div>}
            <label>Deskripsi Perilaku
              <textarea className="ctrl" rows="6" maxLength={4000} value={notes.behaviorDescription} disabled={busy||locked} onChange={e => { setNotes(v=>({...v,behaviorDescription:e.target.value})); setDirty(true); }} placeholder="Tuliskan observasi perilaku siswa berdasarkan kegiatan konseling." />
            </label>
            <label>Langkah yang Perlu Diambil
              <textarea className="ctrl" rows="6" maxLength={4000} value={notes.followUpPlan} disabled={busy||locked} onChange={e => { setNotes(v=>({...v,followUpPlan:e.target.value})); setDirty(true); }} placeholder="Tuliskan saran atau tindak lanjut untuk siswa." />
            </label>
            <div className="counselor-actions">
              <button type="button" className="btn-s" disabled={busy||locked} onClick={saveDraft}>{busy ? 'Memproses...' : 'Simpan Draf'}</button>
              <button type="button" className="btn-p" disabled={busy||locked||!selectedReport} onClick={submit}>Kirim Laporan</button>
            </div>
          </section>
        )}
        <section className="counselor-existing">
          <h2>Laporan Bulan Ini</h2>
          {reports.length === 0 && !loading ? <p>Belum ada laporan pada bulan ini.</p> : (
            <div className="counselor-report-list">
              {reports.map(report => {
                const student = students.find(s=>s.id===report.studentId);
                return <button type="button" key={report.id} disabled={busy} onClick={() => setReportForStudent(report.studentId)}>
                  <strong>{student?.name || 'Siswa tidak aktif'}</strong>
                  <span>{LABELS[report.status] || report.status}</span>
                </button>;
              })}
            </div>
          )}
          <div className="counselor-pagination">
            <button type="button" className="btn-s" disabled={page===1||busy||loading} onClick={()=>{if(!dirty||window.confirm('Abaikan perubahan?'))setPage(p=>p-1)}}>Sebelumnya</button>
            <span>Halaman {page}</span>
            <button type="button" className="btn-s" disabled={!hasMore||busy||loading} onClick={()=>{if(!dirty||window.confirm('Abaikan perubahan?'))setPage(p=>p+1)}}>Berikutnya</button>
          </div>
        </section>
        <p className="counselor-privacy">Laporan konselor hanya untuk petugas yang berwenang. Akhiri sesi sebelum meninggalkan perangkat bersama.</p>
      </section>
    </div>
  );
}
