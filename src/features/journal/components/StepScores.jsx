import { useEffect, useMemo } from 'react';
import { getMissingScoreFields } from '../journalUtils.js';
import { SectionHeader, StudentIdentity, WritingExamples } from './JournalUi.jsx';

function getScoreBadge(value) {
  const score = Number.parseFloat(value);
  if (Number.isNaN(score)) return null;
  if (score >= 80) return ['g', '🌟 Baik'];
  if (score >= 60) return ['y', '⚡ Cukup'];
  return ['r', '📌 Perlu Bimbingan'];
}

function getEntryState(data = {}) {
  const hasScore = data.nilai != null && String(data.nilai).trim() !== '';
  const hasAcademic = Boolean(data.akademis?.trim());
  const hasAttitude = Boolean(data.sikap?.trim());
  const missing = getMissingScoreFields(data);
  return {
    hasScore,
    hasAcademic,
    hasAttitude,
    hasAny: hasScore || hasAcademic || hasAttitude,
    complete: missing.length === 0,
    missing,
  };
}

function ScoreSummary({ student, data, onOpen }) {
  const entry = getEntryState(data);
  const actionLabel = entry.complete ? 'Edit' : entry.hasAny ? 'Lanjutkan' : 'Isi';

  return (
    <div className={`score-summary${entry.complete ? ' complete' : ' incomplete'}`}>
      <StudentIdentity student={student} attendance />
      <div className="score-summary-status" aria-label={`Status isian ${student.nama}`}>
        {entry.complete ? (
          <>
            {entry.hasScore && <strong>{data.nilai}</strong>}
            <span className="score-status-complete">Catatan lengkap ✓</span>
          </>
        ) : (
          <span className="score-status-missing">Belum diisi: {entry.missing.join(', ')}</span>
        )}
      </div>
      <button type="button" className="score-edit-btn" onClick={onOpen} aria-label={`${actionLabel} nilai dan catatan ${student.nama}`}>{actionLabel}</button>
    </div>
  );
}

function ManualNoteField({ id, title, helper, placeholder, value, groups, onChange, onExample }) {
  return (
    <div className="manual-note-field">
      <label htmlFor={id}>{title} <span className="field-required">wajib</span></label>
      <span className="manual-note-helper">{helper}</span>
      <textarea
        id={id}
        className="ctrl manual-note-textarea"
        rows="2"
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required
        aria-required="true"
      />
      <WritingExamples label={title.toLowerCase()} groups={groups} onPick={onExample} />
    </div>
  );
}

function ActiveScoreCard({ student, data, academicGroups, attitudeGroups, onSetValue, onApplyPreset }) {
  const badge = getScoreBadge(data.nilai);
  const entry = getEntryState(data);

  return (
    <div className="sb score-card score-card-active">
      <div className="sb-head score-head">
        <StudentIdentity student={student} attendance />
        <span className={`score-note-state ${entry.complete ? 'done' : 'missing'}`}>{entry.complete ? 'Catatan lengkap ✓' : `Belum lengkap: ${entry.missing.join(', ')}`}</span>
      </div>
      <div className="sb-body">
        <div className="score-main-row manual-score-row">
          <div><label className="nilai-label" htmlFor={`score-${student.id}`}>Nilai</label><div className="nilai-badge-opt">opsional · 0–100</div></div>
          <div className="nilai-input-row manual-score-input">
            <input id={`score-${student.id}`} type="number" inputMode="numeric" min="0" max="100" placeholder="—" value={data.nilai || ''} onChange={(event) => onSetValue(student.id, { nilai: event.target.value })} />
            <span className="score-out-of">/ 100</span>
            {badge && <span className={`nbadge ${badge[0]}`}>{badge[1]}</span>}
          </div>
        </div>

        <ManualNoteField
          id={`academic-${student.id}`}
          title="Catatan Akademis"
          helper="Tuliskan perkembangan, pemahaman materi, atau hal yang masih perlu dilatih."
          placeholder={`Contoh: ${student.nama} sudah memahami materi dengan baik, tetapi masih perlu latihan pada bagian tertentu.`}
          value={data.akademis}
          groups={academicGroups}
          onChange={(value) => onSetValue(student.id, { akademis: value })}
          onExample={(text) => onApplyPreset(student.id, 'akademis', text)}
        />

        <ManualNoteField
          id={`attitude-${student.id}`}
          title="Catatan Sikap"
          helper="Tuliskan fokus, partisipasi, kemandirian, atau interaksi selama belajar."
          placeholder={`Contoh: ${student.nama} aktif mengikuti kegiatan dan mampu bekerja sama dengan baik.`}
          value={data.sikap}
          groups={attitudeGroups}
          onChange={(value) => onSetValue(student.id, { sikap: value })}
          onExample={(text) => onApplyPreset(student.id, 'sikap', text)}
        />
      </div>
    </div>
  );
}

export default function StepScores({
  state,
  presentStudents,
  academicGroups,
  attitudeGroups,
  activeStudentId,
  onActiveStudentChange,
  onSetValue,
  onApplyPreset,
}) {
  const filledCount = useMemo(
    () => presentStudents.filter((student) => getEntryState(state.nilai[student.id]).complete).length,
    [presentStudents, state.nilai],
  );

  useEffect(() => {
    if (!presentStudents.length) {
      if (activeStudentId !== null) onActiveStudentChange(null);
      return;
    }
    if (!activeStudentId || !presentStudents.some((student) => student.id === activeStudentId)) {
      onActiveStudentChange(presentStudents[0].id);
    }
  }, [presentStudents, activeStudentId, onActiveStudentChange]);

  return (
    <div className="screen active score-entry-screen">
      <SectionHeader eyebrow="Langkah 4 dari 5" title="Nilai & Catatan" sub="Isi <strong>manual</strong> untuk siswa yang hadir. Contoh catatan hanya bantuan menulis dan selalu bisa diedit." />
      {presentStudents.length === 0 ? <div className="empty"><span className="e">📭</span>Tidak ada siswa yang hadir</div> : (
        <>
          <div id="score-progress" className="score-progress-card">
            <div><strong>{filledCount} / {presentStudents.length}</strong><span>catatan lengkap</span></div>
            <p>Kerjakan satu siswa dalam satu waktu agar lebih fokus.</p>
          </div>
          <div className="score-accordion-list">
            {presentStudents.map((student) => {
              const data = state.nilai[student.id] || {};
              const active = student.id === activeStudentId;
              return (
                <div id={`score-row-${student.id}`} key={student.id} className="score-accordion-item">
                  {active ? (
                    <ActiveScoreCard student={student} data={data} academicGroups={academicGroups} attitudeGroups={attitudeGroups} onSetValue={onSetValue} onApplyPreset={onApplyPreset} />
                  ) : (
                    <ScoreSummary student={student} data={data} onOpen={() => onActiveStudentChange(student.id)} />
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
