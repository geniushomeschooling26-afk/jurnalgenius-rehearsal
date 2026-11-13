import { useState } from 'react';

export default function CounselorLoginPage({ onLogin, onBack, busy, error }) {
  const [password, setPassword] = useState('');
  async function submit(event) {
    event.preventDefault();
    await onLogin(password);
    setPassword('');
  }
  return (
    <div className="account-page counselor-page">
      <section className="account-card counselor-card">
        <button type="button" className="mini-change-btn" onClick={onBack}>← Kembali ke Dashboard</button>
        <h1>Laporan Konselor</h1>
        <p>Hanya guru konselor yang berwenang dapat mengisi dan mengajukan laporan bulanan.</p>
        {error && <div className="app-alert danger" role="alert">{error}</div>}
        <form onSubmit={submit} className="counselor-login">
          <label htmlFor="counselor-password">Password khusus konselor</label>
          <input id="counselor-password" type="password" className="ctrl" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} required />
          <button className="btn-p" disabled={!password || busy} type="submit">{busy ? 'Memeriksa...' : 'Masuk sebagai Konselor'}</button>
        </form>
      </section>
    </div>
  );
}
