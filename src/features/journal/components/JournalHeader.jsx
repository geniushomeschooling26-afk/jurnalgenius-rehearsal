import { useEffect, useRef } from 'react';
import { STEPS } from '../journalUtils.js';

export default function JournalHeader({ success, step, title, currentKakak, editMode, menuOpen, setMenuOpen, onBack, onDashboard, onExport, onChangeAccount }) {
  const wrapRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    function close(event) {
      if (event.key === 'Escape' || (event.type === 'pointerdown' && !wrapRef.current?.contains(event.target))) setMenuOpen(false);
    }
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', close); };
  }, [menuOpen, setMenuOpen]);

  return (
    <div className="hdr" id="hdr">
      <div className="hdr-top">
        {!success && step > 0 && <button className="hdr-back" onClick={onBack} aria-label="Kembali">←</button>}
        <img className="hdr-logo" src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" />
        <div className="hdr-context"><div className="hdr-title">{title}</div><div className="hdr-sub">{success ? 'Jurnal selesai' : `${editMode ? 'Mode edit · ' : ''}Langkah ${step + 1} dari ${STEPS.length} · ${currentKakak}`}</div></div>
        {!success && <div className="hdr-menu-wrap" ref={wrapRef}><button type="button" className="hdr-menu-btn" onClick={() => setMenuOpen((open) => !open)} aria-label="Menu akun" aria-expanded={menuOpen}>☰</button>{menuOpen && <div className="hdr-menu" role="menu"><button type="button" onClick={onDashboard}>🏠 Ke Dashboard</button><button type="button" onClick={onExport}>📄 Laporan jurnal saya</button><button type="button" onClick={onChangeAccount}>👤 Ganti akun</button></div>}</div>}
      </div>
      {!success && <div className="step-bar" aria-label={`Langkah ${step + 1} dari ${STEPS.length}`}>{STEPS.map((_, index) => <div key={index} className={`step-dot${index < step ? ' done' : index === step ? ' active' : ''}`} />)}</div>}
    </div>
  );
}
