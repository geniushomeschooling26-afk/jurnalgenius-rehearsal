import { AV_COLORS } from '../../data.js';

export function avColor(id) {
  let h = 0;
  for (const c of id) h += c.charCodeAt(0);
  return AV_COLORS[h % AV_COLORS.length];
}

export function initials(name) {
  return name.replace(/^(Mr\.|Ms\.|Kak)\s+/, '').substring(0, 2).toUpperCase();
}

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
