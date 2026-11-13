import { useCallback, useEffect, useState } from 'react';
import { getAdminSession, loginAdmin, logoutAdmin } from './adminAuthApi.js';

export default function useAdminSession() {
  const [status, setStatus] = useState('checking');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const result = await getAdminSession();
      setStatus(result.authenticated ? 'authenticated' : 'anonymous');
    } catch (requestError) {
      setStatus('anonymous');
      setError(requestError.message || 'Status login admin belum dapat diperiksa.');
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = useCallback(async (password) => {
    setError('');
    try {
      await loginAdmin(password);
      setStatus('authenticated');
      return { ok: true };
    } catch (requestError) {
      const message = requestError.message || 'Login admin gagal.';
      setError(message);
      return { ok: false, message };
    }
  }, []);

  const logout = useCallback(async () => {
    setError('');
    try {
      await logoutAdmin();
      setStatus('anonymous');
      return { ok: true };
    } catch (requestError) {
      const message = requestError.message || 'Logout admin gagal. Coba lagi.';
      setError(message);
      return { ok: false, message };
    }
  }, []);

  const expire = useCallback(() => {
    setStatus('anonymous');
    setError('Sesi admin sudah berakhir. Silakan masuk kembali.');
  }, []);

  return { status, error, login, logout, expire, refresh };
}
