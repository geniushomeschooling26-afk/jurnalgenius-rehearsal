import { AV_COLORS } from '../../data.js';

export const STEPS = ['info', 'siswa', 'absensi', 'nilai', 'review'];
export const STEP_TITLES = ['Informasi Kelas', 'Pilih Siswa', 'Absensi', 'Nilai & Catatan', 'Review'];

export function today() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const nowTime = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

export function makeSessionKey(payload) {
  const raw = [payload.kakakPengajar, payload.tanggal, payload.mataPelajaran, payload.materiPelajaran]
    .join('|').trim().toLowerCase().replace(/\s+/g, ' ');
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
  return `${payload.tanggal || today()}-${Math.abs(hash)}`;
}

export function formatHistoryDate(value) {
  if (!value) return '-';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function avColor(id) {
  let h = 0;
  for (const c of id) h += c.charCodeAt(0);
  return AV_COLORS[h % AV_COLORS.length];
}

export function initials(name) {
  return name.replace(/^(Mr\.|Ms\.|Kak)\s+/, '').substring(0, 2).toUpperCase();
}

export function statusClass(status) {
  return status === 'Alpa' ? 'alpa' : status.toLowerCase();
}

export function normalizeNilai(value) {
  if (value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return String(Math.max(0, Math.min(100, n)));
}

export function appendPreset(current, text) {
  if (!current) return text;
  if (current.includes(text)) return current;
  return `${current}\n${text}`;
}

export function getMissingScoreFields(entry = {}) {
  const missing = [];
  if (!entry.akademis?.trim()) missing.push('Catatan Akademis');
  if (!entry.sikap?.trim()) missing.push('Catatan Sikap');
  return missing;
}

export function getJournalPayload(item) {
  return item?.payload || item || {};
}

export function canEditJournal(item) {
  const payload = getJournalPayload(item);
  return Boolean(payload.sessionKey && Array.isArray(payload.siswa) && payload.siswa.length);
}
