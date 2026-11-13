import { useEffect, useMemo, useState } from 'react';
import { getAdminStudents } from '../students/adminStudentApi.js';
import { fetchStudentReportPreview } from './studentReportPreviewApi.js';
import DraftArchivesPanel from './DraftArchivesPanel.jsx';
import { reportActivityRemark } from '../../../../shared/reportActivityRemark.js';
import './adminStudentReportPreview.css';

const ASPECTS=[
  ['kerajinan','Kerajinan'],['kesopanan','Kesopanan'],['kedisiplinan','Kedisiplinan'],
  ['tanggungJawab','Tanggung Jawab'],['toleransi','Toleransi'],['komunikasi','Komunikasi'],
];
function jakartaMonth(){
  const parts=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'Asia/Jakarta'}).formatToParts(new Date());
  return parts.find(p=>p.type==='year')?.value+'-'+parts.find(p=>p.type==='month')?.value;
}
function show(value){return value===null||value===undefined||value===''?'—':String(value);}

export default function AdminStudentReportPreviewPage({onSessionExpired}) {
  const [students,setStudents]=useState([]);
  const [studentId,setStudentId]=useState('');
  const [month,setMonth]=useState(jakartaMonth);
  const [preview,setPreview]=useState(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const [reload,setReload]=useState(0);
  const [studentsLoading,setStudentsLoading]=useState(true);

  useEffect(()=>{
    const controller=new AbortController();
    setStudentsLoading(true);
    getAdminStudents(controller.signal)
      .then(data=>{if(!controller.signal.aborted)setStudents(data.students||[]);})
      .catch(err=>{
        if(controller.signal.aborted||err.name==='AbortError')return;
        if(err.status===401)onSessionExpired?.(err);
        else setError(err.message);
      }).finally(()=>{if(!controller.signal.aborted)setStudentsLoading(false);});
    return ()=>controller.abort();
  },[onSessionExpired]);

  useEffect(()=>{
    if(!studentId||!month){setPreview(null);return;}
    const controller=new AbortController();
    setLoading(true);setError('');setPreview(null);
    fetchStudentReportPreview(studentId,month,controller.signal)
      .then(result=>{if(!controller.signal.aborted)setPreview(result);})
      .catch(err=>{
        if(controller.signal.aborted||err.name==='AbortError')return;
        if(err.status===401){onSessionExpired?.(err);return;}
        setError(err.message);
      }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[studentId,month,reload,onSessionExpired]);

  const student=students.find(s=>s.id===studentId);
  const counts=preview?.journalEntryCounts||{};
  const activities=useMemo(()=>preview?.activities||[],[preview]);

  return (
    <div className="admin-dashboard admin-report-preview">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Laporan Akademik · Internal</span>
          <h1>Pratinjau Laporan Individu Siswa</h1>
          <p>Gabungan kegiatan belajar, kehadiran, sikap, biodata, dan catatan konselor yang sudah dikirim. Belum dapat diterbitkan kepada orang tua.</p>
        </div>
      </section>
      <div className="admin-report-warning" role="status">
        <strong>DRAF INTERNAL — BELUM DISAHKAN</strong>
        <span>Ekspor PDF/Excel hanya tersedia untuk arsip DRAF INTERNAL, bukan laporan sah. Data yang belum lengkap dan kebijakan sekolah yang belum disepakati akan ditandai.</span>
      </div>
      {error&&<div className="admin-form-error" role="alert">{error}</div>}
      <section className="admin-panel admin-report-filters">
        <label>Nama siswa
          <select value={studentId} disabled={studentsLoading||loading} onChange={e=>setStudentId(e.target.value)}>
            <option value="">Pilih siswa...</option>
            {students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.level} · {s.code}</option>)}
          </select>
        </label>
        <label>Bulan laporan
          <input type="month" disabled={loading} value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/>
        </label>
        <button type="button" className="admin-primary-btn" disabled={!studentId||loading} onClick={()=>setReload(x=>x+1)}>Muat Ulang</button>
      </section>
      {loading&&<p role="status">Memuat data laporan individu...</p>}
      {!preview&&!loading&&student&&<p>Pratinjau belum tersedia untuk siswa ini.</p>}
      {preview&&!loading&&<>
        <section className="admin-panel admin-report-sheet">
          <p className="admin-report-eyebrow">GENIUS HOMESCHOOLING</p>
          <h2>LAPORAN PERKEMBANGAN BULANAN SISWA</h2>
          <p className="admin-report-month">Periode {preview.month} · {show(preview.student.level)} · Draf Internal</p>
          <div className="admin-report-info">
            <dl>
              <div><dt>Nama siswa</dt><dd>{show(preview.student.name)}</dd></div>
              <div><dt>NIS</dt><dd>{show(preview.profile.nis)}</dd></div>
              <div><dt>Kelas</dt><dd>{show(preview.profile.className)}</dd></div>
              <div><dt>Jenjang</dt><dd>{show(preview.student.level)}</dd></div>
              <div><dt>Program</dt><dd>{show(preview.profile.program)}</dd></div>
              <div><dt>Tempat/tanggal lahir</dt><dd>{show(preview.profile.birthPlace)} / {show(preview.profile.birthDate)}</dd></div>
              <div><dt>Orang tua/wali</dt><dd>{show(preview.profile.guardianName)}</dd></div>
              <div><dt>Telepon wali</dt><dd>{show(preview.profile.guardianPhone)}</dd></div>
              <div><dt>Alamat wali</dt><dd>{show(preview.profile.guardianAddress)}</dd></div>
              <div><dt>Registrasi</dt><dd>{show(preview.profile.registeredOn)}</dd></div>
              <div><dt>Semester / Tahun ajaran</dt><dd>Belum ditetapkan</dd></div>
            </dl>
          </div>
          <h3>A. Laporan Kegiatan Belajar Mengajar</h3>
          <div className="admin-report-table-wrap">
            <table className="admin-report-table">
              <thead><tr><th>Tanggal</th><th>Sesi</th><th>Mapel</th><th>Pengajar</th><th>Materi</th><th>Absensi</th><th>Keterangan</th></tr></thead>
              <tbody>{activities.length===0
                ? <tr><td colSpan={7}>Belum ada kegiatan jurnal untuk periode ini.</td></tr>
                : activities.map((activity,index)=><tr key={activity.journalId||index}>
                    <td>{show(activity.date)}</td><td>—</td><td>{show(activity.subject)}</td><td>{show(activity.teacher)}</td>
                    <td>{show(activity.material)}</td><td>{show(activity.attendance)}</td>
                    <td>{show(reportActivityRemark(activity))}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
          {preview.activityTruncated&&<p role="alert">Data jurnal melebihi batas pratinjau. Jangan gunakan jumlah kegiatan ini sebagai hasil final.</p>}
          <h3>B. Kehadiran (Hitungan Entri Jurnal, BUKAN Sesi Resmi)</h3>
          <div className="admin-report-counts">
            {['Hadir','Izin','Sakit','Alpa'].map(key=><div key={key}><span>{key}</span><strong>{counts[key]??0}</strong></div>)}
          </div>
          <p className="admin-report-hint">Status Skype dan Independence, serta nomor sesi belum tersedia dalam data jurnal. Ketidakhadiran yang tidak dicatat tidak diasumsikan sebagai Alpa.</p>
          <h3>C. Aspek Sikap</h3>
          <div className="admin-report-attitudes">
            {ASPECTS.map(([id,label])=><div key={id}><span>{label}</span><strong>{show(preview.attitudes?.[id])}</strong></div>)}
          </div>
          <p className="admin-report-hint">Nilai A–D adalah skala draf yang belum disahkan sebagai standar laporan orang tua.</p>
          <h3>D. Catatan Konselor (Otomatis Setelah Dikirim)</h3>
          {preview.counselor
            ? <div className="admin-report-notes"><h4>Deskripsi Sikap</h4><p>{show(preview.counselor.behaviorDescription)}</p>
                <h4>Saran / Tindak Lanjut</h4><p>{show(preview.counselor.followUpPlan)}</p></div>
            : <p>Belum ada catatan konselor yang dikirim untuk bulan ini.</p>}
          <h3>Kelengkapan dan Validasi Internal</h3>
          {preview.missing.length>0
            ? <ul className="admin-report-missing">{preview.missing.map(text=><li key={text}>{text}</li>)}</ul>
            : <p>Field terpantau lengkap; kebijakan kehadiran, sikap, serta pengesahan tetap harus disetujui.</p>}
          <ul className="admin-report-rules">{preview.warnings.map(text=><li key={text}>{text}</li>)}</ul>
        </section>
        <DraftArchivesPanel studentId={studentId} month={month} onSessionExpired={onSessionExpired} />
      </>}
    </div>
  );
}
