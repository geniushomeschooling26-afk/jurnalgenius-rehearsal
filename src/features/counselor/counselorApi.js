async function request(path, options = {}) {
  const response = await fetch('/api/counselor/' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers,
  });
  let result;
  try { result = await response.json(); } catch { result = {}; }
  if (!response.ok || result?.success === false) {
    const error = new Error(result.message || result.error?.message || 'Permintaan laporan konselor gagal.');
    error.code = result.error?.code || 'REQUEST_FAILED';
    error.status = response.status;
    throw error;
  }
  return result;
}

export const counselorSession = () => request('session');
export const loginCounselor = (password) => request('login', { method: 'POST', body: JSON.stringify({ password }) });
export const logoutCounselor = () => request('session', { method: 'DELETE' });
export const listCounselorStudents = () => request('students');
export const listCounselorReports = (month, page = 1) => request('reports?month=' + encodeURIComponent(month) + '&page=' + page);
export const createCounselorReport = (value) => request('reports', { method: 'POST', body: JSON.stringify(value) });
export const editCounselorReport = (id, value) => request('reports/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(value) });
export const submitCounselorReport = (id, expectedVersion) => request('reports/' + encodeURIComponent(id) + '/submit', { method: 'POST', body: JSON.stringify({ expectedVersion }) });
