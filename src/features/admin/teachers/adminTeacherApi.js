import {writePreviewMasterIfRequested,readPreviewMasterIfRequested}
  from '../shared/staffMasterPreviewWrite.js';

async function parseResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || 'Request pengajar gagal.');
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getAdminTeachers(signal) {
  const preview=await readPreviewMasterIfRequested('/api/admin/teachers',{signal});
  if(preview!==null)return preview;
  const response = await fetch('/api/admin/teachers', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseResponse(response);
}

export async function createAdminTeacher(value) {
  const preview=await writePreviewMasterIfRequested('/api/admin/teachers','POST',value);
  if(preview!==null)return preview;

  const response = await fetch('/api/admin/teachers', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function updateAdminTeacher(id, value) {
  const preview=await writePreviewMasterIfRequested(`/api/admin/teachers/${encodeURIComponent(id)}`,'PATCH',value);
  if(preview!==null)return preview;

  const response = await fetch(`/api/admin/teachers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function setAdminTeacherActive(id, isActive) {
  const preview=await writePreviewMasterIfRequested(`/api/admin/teachers/${encodeURIComponent(id)}/status`,'PATCH',{ isActive });
  if(preview!==null)return preview;

  const response = await fetch(`/api/admin/teachers/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ isActive }),
  });
  return parseResponse(response);
}
