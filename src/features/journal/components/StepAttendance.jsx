import { SectionHeader, StudentIdentity } from './JournalUi.jsx';
import { statusClass } from '../journalUtils.js';

const STATUSES = [['Hadir', '✅'], ['Sakit', '🤒'], ['Izin', '📋'], ['Alpa', '❌']];

export default function StepAttendance({ state, selectedStudents, bulkUndo, onMarkAll, onUndoBulk, onSetStatus, onSetKet }) {
  return (
    <div className="screen active">
      <SectionHeader eyebrow="Langkah 3 dari 5" title="Absensi" sub="Semua siswa otomatis <strong>Hadir</strong>. Ubah hanya yang tidak hadir." />
      <div className="attendance-helper">
        <span>✅ Semua siswa otomatis Hadir</span>
        <details className="attendance-bulk">
          <summary>Ubah massal</summary>
          <div className="quick-row compact"><button type="button" onClick={() => onMarkAll('Hadir')}>Semua Hadir</button><button type="button" onClick={() => onMarkAll('Alpa')}>Semua Alpa</button></div>
        </details>
      </div>
      {bulkUndo && <div className="undo-strip" role="status"><span>{selectedStudents.length} siswa ditandai {bulkUndo.status}.</span><button type="button" onClick={onUndoBulk}>Batalkan</button></div>}
      {selectedStudents.map((student) => {
        const status = state.absensi[student.id]?.status || 'Hadir';
        return (
          <div className="sb" key={student.id}>
            <div className="sb-head"><StudentIdentity student={student} /></div>
            <div className="sb-body">
              <div className="status-grid">{STATUSES.map(([label, icon]) => <button key={label} type="button" className={`st-btn ${statusClass(label)} ${status === label ? 'on' : ''}`} onClick={() => onSetStatus(student.id, label)} aria-pressed={status === label}><span className="ico">{icon}</span>{label}</button>)}</div>
              {status !== 'Hadir' && <div className="ket-area show"><div className="divider" /><label className="lbl" htmlFor={`ket-${student.id}`}>Keterangan</label><textarea id={`ket-${student.id}`} className="ctrl" value={state.absensi[student.id]?.ket || ''} onChange={(e) => onSetKet(student.id, e.target.value)} placeholder="Tuliskan keterangan..." /></div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
