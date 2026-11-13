export async function getAdminDashboard(month, signal) {
  const params = new URLSearchParams({ month });
  const response = await fetch(`/api/admin/dashboard?${params.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || 'Dashboard admin gagal dimuat.');
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}
