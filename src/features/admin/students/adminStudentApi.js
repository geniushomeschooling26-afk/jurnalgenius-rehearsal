async function parseResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || 'Request siswa gagal.');
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getAdminStudents(signal) {
  const response = await fetch('/api/admin/students', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseResponse(response);
}

export async function createAdminStudent(value) {
  const response = await fetch('/api/admin/students', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function updateAdminStudent(id, value) {
  const response = await fetch(`/api/admin/students/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function setAdminStudentActive(id, isActive) {
  const response = await fetch(`/api/admin/students/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ isActive }),
  });
  return parseResponse(response);
}
