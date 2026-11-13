import { useMemo, useState } from 'react';
import { MAPEL_COLORS } from '../../../data.js';

function subjectName(item) {
  return item?.mataPelajaran || item?.mapel || '';
}

export default function SubjectPicker({ value, onChange, history, subjects }) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const recentNames = useMemo(() => {
    const seen = new Set();
    return history.map(subjectName).filter((name) => name && !seen.has(name) && seen.add(name)).slice(0, 3);
  }, [history]);
  const normalized = query.trim().toLocaleLowerCase('id-ID');
  const filtered = subjects.filter((item) => !normalized || item.nama.toLocaleLowerCase('id-ID').includes(normalized));
  const compactNames = new Set([...recentNames, value].filter(Boolean));
  const visible = showAll || normalized ? filtered : filtered.filter((item) => compactNames.has(item.nama));
  const fallbackVisible = visible.length ? visible : (showAll || normalized ? [] : subjects.slice(0, 6));

  return (
    <div className="subject-picker">
      {recentNames.length > 0 && !query && <div className="subject-recent-label">Terakhir dipakai</div>}
      <div className="search-row subject-search"><span className="search-icon">🔍</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari mata pelajaran..." aria-label="Cari mata pelajaran" /></div>
      <div className="mapel-grid">
        {fallbackVisible.map((m) => (
          <button type="button" key={m.nama} className={`mapel-opt ${value === m.nama ? 'sel' : ''}`} onClick={() => onChange(m.nama)}>
            <span className="mapel-dot" style={{ background: MAPEL_COLORS[m.nama] || '#6b7280' }} /><span className="mapel-ico">{m.icon}</span><span>{m.nama}</span>
          </button>
        ))}
      </div>
      {filtered.length === 0 && <div className="empty mini">Mata pelajaran tidak ditemukan.</div>}
      {!normalized && <button type="button" className="subject-toggle" onClick={() => setShowAll((open) => !open)}>{showAll ? 'Tampilkan lebih ringkas' : `Lihat semua ${subjects.length} mata pelajaran`}</button>}
    </div>
  );
}
