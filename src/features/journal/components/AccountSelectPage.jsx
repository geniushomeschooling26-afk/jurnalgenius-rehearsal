import { initials } from '../journalUtils.js';

export default function AccountSelectPage({ teachers, onSelect }) {
  return (
    <div className="account-page account-select-page">
      <section className="account-card">
        <img className="account-brand-logo" src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" />
        <div className="account-eyebrow">Jurnal Pengajar</div>
        <h1>Pilih Akun</h1>
        <p>Pilih akun kakak pengajar. Pilihan ini otomatis dipakai saat membuka app berikutnya.</p>
        <div className="account-list">
          {teachers.map((k) => (
            <button type="button" key={k} className="account-option" onClick={() => onSelect(k)}>
              <span className="account-avatar">{initials(k)}</span><span className="account-name">{k}</span><span className="account-arrow">→</span>
            </button>
          ))}
        </div>
        <div className="account-note">Akun ini hanya disimpan di perangkat/browser ini.</div>
        <button type="button" className="account-admin-link" onClick={() => window.location.assign('/admin')}>Admin Control Center →</button>
      </section>
    </div>
  );
}
