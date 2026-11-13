async function parseResponse(response, fallbackMessage) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || fallbackMessage);
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getAdminSync(signal) {
  const response = await fetch('/api/admin/sync', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseResponse(response, 'Status sinkronisasi gagal dimuat.');
}

export async function retryAdminSync(journalId) {
  const response = await fetch('/api/admin/sync-retry', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ journalId }),
  });
  return parseResponse(response, 'Retry sinkronisasi belum berhasil.');
}
