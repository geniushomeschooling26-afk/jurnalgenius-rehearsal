async function parseResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || 'Request admin gagal.');
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getAdminSession() {
  const response = await fetch('/api/admin/session', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  return parseResponse(response);
}

export async function loginAdmin(password) {
  const response = await fetch('/api/admin/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseResponse(response);
}

export async function logoutAdmin() {
  const response = await fetch('/api/admin/session', {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  return parseResponse(response);
}
