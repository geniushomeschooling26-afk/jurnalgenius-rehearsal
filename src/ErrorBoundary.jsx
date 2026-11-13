import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('JurnalGenius runtime error:', error, info);
  }

  resetApp = () => {
    try {
      localStorage.removeItem('jg_current_kakak');
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16, background: '#f1f5f9', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif' }}>
        <section style={{ width: '100%', maxWidth: 460, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 22, padding: 20, boxShadow: '0 18px 48px rgba(15,23,42,.12)' }}>
          <div style={{ fontSize: 34, marginBottom: 10 }}>⚠️</div>
          <h1 style={{ margin: 0, fontSize: 22, color: '#0f172a' }}>App gagal dimuat</h1>
          <p style={{ margin: '8px 0 14px', color: '#64748b', lineHeight: 1.6, fontSize: 14 }}>
            Ada data lama di browser atau error runtime. Klik tombol di bawah untuk reset akun lokal dan buka ulang app.
          </p>
          <pre style={{ whiteSpace: 'pre-wrap', background: '#fee2e2', color: '#991b1b', padding: 12, borderRadius: 12, fontSize: 12, maxHeight: 160, overflow: 'auto' }}>
            {this.state.error?.message || String(this.state.error)}
          </pre>
          <button type="button" onClick={this.resetApp} style={{ width: '100%', marginTop: 14, border: 0, borderRadius: 12, padding: '12px 14px', color: '#fff', background: '#4f46e5', fontWeight: 800, cursor: 'pointer' }}>
            Reset & buka ulang
          </button>
        </section>
      </main>
    );
  }
}
