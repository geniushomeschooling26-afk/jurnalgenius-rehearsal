import {writePreviewMasterIfRequested,readPreviewMasterIfRequested}
  from '../shared/staffMasterPreviewWrite.js';

async function parseResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || 'Request mata pelajaran gagal.');
    error.code = payload?.error?.code || `HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function getAdminSubjects(signal) {
  const preview=await readPreviewMasterIfRequested('/api/admin/subjects',{signal});
  if(preview!==null)return preview;
  const response = await fetch('/api/admin/subjects', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  });
  return parseResponse(response);
}

export async function createAdminSubject(value) {
  const preview=await writePreviewMasterIfRequested('/api/admin/subjects','POST',value);
  if(preview!==null)return preview;

  const response = await fetch('/api/admin/subjects', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function updateAdminSubject(id, value) {
  const preview=await writePreviewMasterIfRequested(`/api/admin/subjects/${encodeURIComponent(id)}`,'PATCH',value);
  if(preview!==null)return preview;

  const response = await fetch(`/api/admin/subjects/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(value),
  });
  return parseResponse(response);
}

export async function setAdminSubjectActive(id, isActive) {
  const preview=await writePreviewMasterIfRequested(`/api/admin/subjects/${encodeURIComponent(id)}/status`,'PATCH',{ isActive });
  if(preview!==null)return preview;

  const response = await fetch(`/api/admin/subjects/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ isActive }),
  });
  return parseResponse(response);
}
