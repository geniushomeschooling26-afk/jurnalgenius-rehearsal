import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminSyncMetrics from './AdminSyncMetrics.jsx';
import AdminSyncTable from './AdminSyncTable.jsx';
import AdminSyncToolbar from './AdminSyncToolbar.jsx';
import { getAdminSync, retryAdminSync } from './adminSyncApi.js';

const EMPTY_SYNC = { configured: false, synced: 0, pending: 0, failed: 0, issues: [], truncated: false };

export default function AdminSyncPage({ onSessionExpired }) {
  const [sync, setSync] = useState(EMPTY_SYNC);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState('');

  const loadSync = useCallback(async (signal) => {
    const payload = await getAdminSync(signal);
    setSync({ ...EMPTY_SYNC, ...(payload.sync || {}) });
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    loadSync(controller.signal)
      .catch((requestError) => {
        if (requestError.name === 'AbortError') return;
        if (requestError.status === 401) return onSessionExpired?.();
        setError(requestError.message || 'Status sinkronisasi gagal dimuat.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [loadSync, onSessionExpired]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sync.issues.filter((item) => {
      if (status !== 'all' && item.status !== status) return false;
      if (!needle) return true;
      return `${item.teacher} ${item.material}`.toLowerCase().includes(needle);
    });
  }, [sync.issues, query, status]);

  async function handleRetry(id) {
    setRetryingId(id);
    setNotice('');
    setError('');
    try {
      await retryAdminSync(id);
      await loadSync();
      setNotice('Jurnal berhasil disinkronkan ulang ke Google Sheet.');
    } catch (requestError) {
      if (requestError.status === 401) return onSessionExpired?.();
      setError(requestError.message || 'Retry sinkronisasi belum berhasil.');
      try { await loadSync(); } catch {}
    } finally {
      setRetryingId('');
    }
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-page-heading">
        <div><span className="admin-kicker">Sistem</span><h1>Sinkronisasi</h1><p>Pantau mirror jurnal ke Google Sheet dan tangani antrean yang bermasalah.</p></div>
      </section>

      <div className="admin-demo-banner admin-demo-banner-compact">
        <span className="admin-demo-dot" aria-hidden="true" />
        <span><strong>Supabase live</strong> · Status mirror dibaca langsung dari database environment yang sedang aktif.</span>
      </div>
      {loading && <div className="admin-inline-notice" role="status">Memuat status sinkronisasi...</div>}
      {notice && <div className="admin-success-notice" role="status">✓ {notice}</div>}
      {error && <div className="admin-form-error" role="alert">{error}</div>}
      {sync.truncated && <div className="admin-inline-notice" role="status">Daftar masalah dibatasi sampai 100 jurnal terbaru.</div>}

      <AdminSyncMetrics stats={sync} />

      <section className="admin-panel admin-sync-health-panel">
        <div className="admin-sync-health-copy">
          <span className="admin-sync-health-icon">↻</span>
          <div><strong>Supabase tetap sumber data utama</strong><p>Google Sheet hanya mirror laporan admin. Gangguan mirror tidak boleh menghambat penyimpanan jurnal.</p></div>
        </div>
        <div className="admin-sync-health-tags">
          <span>Google Sheet: {sync.configured ? 'aktif' : 'local off'}</span>
          <span>Retry manual: {sync.configured ? 'aktif' : 'nonaktif'}</span>
        </div>
      </section>

      <section className="admin-panel">
        <AdminSyncToolbar query={query} status={status} onQueryChange={setQuery} onStatusChange={setStatus} issueCount={rows.length} />
      </section>
      <AdminSyncTable rows={rows} retryingId={retryingId} retryEnabled={sync.configured} onRetry={handleRetry} />
    </div>
  );
}
