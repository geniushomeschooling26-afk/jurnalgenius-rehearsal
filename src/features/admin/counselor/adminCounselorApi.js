async function request(path, options = {}) {
  const response = await fetch('/api/admin/counselor-reports' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.success === false) {
    const error = new Error(result.message || 'Permintaan laporan konselor gagal.');
    error.code = result.error?.code || 'REQUEST_FAILED';
    error.status = response.status;
    throw error;
  }
  return result;
}

export function fetchAdminCounselorReports({ month, status = 'submitted', page = 1 }, signal) {
  const query = new URLSearchParams({ month, status, page: String(page) });
  return request('?' + query, { signal });
}

export function decideAdminCounselorReport(id, { action, expectedVersion, revisionNote = '' }) {
  return request('/' + encodeURIComponent(id) + '/review', {
    method: 'POST', body: JSON.stringify({ action, expectedVersion, revisionNote }),
  });
}
