import { today } from './journalUtils.js';

const KAKAK_STORAGE_KEY = 'jg_current_kakak';
const HISTORY_STORAGE_KEY = 'jg_submit_history';
const QUEUE_STORAGE_KEY = 'jg_offline_queue';
export const SUBMITTED_PREFIX = 'jg_submitted_';

function safeJsonParse(value, fallback) {
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

export function emptyState(kakak = '') {
  return {
    step: 0, kakak, tanggal: today(), mapel: '', materi: '', selSiswa: [],
    absensi: {}, nilai: {}, kelasFilter: 'Semua', search: '', editSessionKey: '',
  };
}

export function isMeaningfulDraft(state) {
  return Boolean(state?.mapel || state?.materi || state?.selSiswa?.length
    || Object.keys(state?.absensi || {}).length || Object.keys(state?.nilai || {}).length);
}

export function draftKey(kakak) {
  return `jg_draft_${encodeURIComponent(kakak || 'unknown')}`;
}

export function loadDraft(kakak) {
  try {
    const draft = safeJsonParse(localStorage.getItem(draftKey(kakak)), null);
    if (!draft?.state) return null;
    return { ...emptyState(kakak), ...draft.state, kakak, restoredAt: draft.savedAt };
  } catch { return null; }
}

export function clearDraft(kakak) {
  try { localStorage.removeItem(draftKey(kakak)); } catch {}
}

export function getSavedKakak() {
  try {
    const saved = localStorage.getItem(KAKAK_STORAGE_KEY);
    if (!saved) return '';
    const parsed = safeJsonParse(saved, null);
    const candidate = (typeof parsed === 'string' ? parsed : parsed?.nama || parsed?.name || parsed?.kakak || parsed?.kakakPengajar || saved)?.trim();
    if (candidate && candidate.length <= 100) {
      if (candidate !== saved) localStorage.setItem(KAKAK_STORAGE_KEY, candidate);
      return candidate;
    }
    localStorage.removeItem(KAKAK_STORAGE_KEY);
  } catch {}
  return '';
}

export function saveKakak(kakak) {
  try { localStorage.setItem(KAKAK_STORAGE_KEY, kakak); } catch {}
}

export function clearKakak() {
  try { localStorage.removeItem(KAKAK_STORAGE_KEY); } catch {}
}

export function getHistory() {
  try { return safeJsonParse(localStorage.getItem(HISTORY_STORAGE_KEY), []); } catch { return []; }
}

export function saveHistory(entry, removeKeys = []) {
  try {
    const blocked = new Set([entry.sessionKey, ...removeKeys].filter(Boolean));
    const list = getHistory().filter((item) => !blocked.has(item.sessionKey));
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify([entry, ...list].slice(0, 50)));
  } catch {}
}

export function getQueue() {
  try { return safeJsonParse(localStorage.getItem(QUEUE_STORAGE_KEY), []); } catch { return []; }
}

export function saveQueue(list) {
  try { localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(list)); } catch {}
}

export function enqueuePayload(payload) {
  const list = getQueue().filter((item) => item.sessionKey !== payload.sessionKey);
  saveQueue([{ sessionKey: payload.sessionKey, payload, createdAt: new Date().toISOString() }, ...list].slice(0, 20));
}
