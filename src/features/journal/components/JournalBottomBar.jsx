import { STEPS } from '../journalUtils.js';

export default function JournalBottomBar({ step, loading, editMode, primaryLabel, onBack, onNext }) {
  const defaultLabel = step === STEPS.length - 1
    ? (editMode ? '✓ Simpan Perubahan' : '✓ Submit Jurnal')
    : 'Lanjut →';

  return (
    <div className="btm">
      <div className="btm-progress">{STEPS.map((_, index) => <span key={index} className={index <= step ? 'on' : ''} />)}</div>
      <div className="btm-actions">
        <button className="btn-s back-action" onClick={onBack} disabled={loading || step === 0}>← Kembali</button>
        <button className="btn-p" onClick={onNext} disabled={loading}>{loading ? 'Memproses...' : (primaryLabel || defaultLabel)}</button>
      </div>
    </div>
  );
}
