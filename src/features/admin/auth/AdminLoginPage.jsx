import { useState } from 'react';

export default function AdminLoginPage({ onLogin, onBack, initialError = '' }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);
    const result = await onLogin(password);
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    window.history.replaceState({}, '', '/admin');
  }

  return (
    <div className="admin-login-page">
      <button type="button" className="admin-back-link" onClick={onBack}>← Kembali ke Jurnal</button>
      <section className="admin-login-card">
        <img src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" className="admin-login-logo" />
        <div className="admin-kicker">Admin Control Center</div>
        <h1>Kelola Jurnal Genius</h1>
        <p>Masuk sebagai admin untuk mengelola master data, rekap sesi, dan kesehatan sinkronisasi.</p>

        <form className="admin-login-form" onSubmit={handleSubmit}>
          <label htmlFor="admin-password">Password Admin</label>
          <div className="admin-password-field">
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Masukkan password admin"
              autoComplete="current-password"
              autoFocus
              disabled={loading}
            />
            <button type="button" disabled={loading} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}>
              {showPassword ? 'Sembunyikan' : 'Lihat'}
            </button>
          </div>
          {error && <div className="admin-form-error" role="alert">{error}</div>}
          <button type="submit" className="admin-primary-btn" disabled={loading || !password}>
            {loading ? 'Memeriksa...' : 'Masuk ke Admin'}
          </button>
        </form>

        <div className="admin-preview-note production">
          <strong>Login aman</strong>
          <span>Password diverifikasi di server. Browser hanya menerima sesi HttpOnly dan tidak menyimpan password admin.</span>
        </div>
      </section>
    </div>
  );
}
