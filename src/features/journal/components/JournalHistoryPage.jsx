import { useEffect, useMemo, useState } from 'react';
import RecentJournals from './RecentJournals.jsx';
import { formatHistoryDate } from '../journalUtils.js';

function monthKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function monthFromValue(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1);
}

function moveMonth(date, delta) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function itemSubject(item) {
  return item.mataPelajaran || item.mapel || '';
}

function itemMaterial(item) {
  return item.materiPelajaran || item.materi || '';
}

export default function JournalHistoryPage({ items, loading, onBack, onEdit, onExport }) {
  const now = useMemo(() => new Date(), []);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('Semua');
  const selectedMonth = monthKey(month);
  const currentMonth = monthKey(now);

  useEffect(() => {
    setSubject('Semua');
  }, [selectedMonth]);

  const monthItems = useMemo(
    () => items.filter((item) => String(item.tanggal || '').startsWith(selectedMonth)),
    [items, selectedMonth],
  );

  const subjects = useMemo(
    () => Array.from(new Set(monthItems.map(itemSubject).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'id-ID', { sensitivity: 'base' })),
    [monthItems],
  );

  const filteredItems = useMemo(() => {
    const search = query.trim().toLocaleLowerCase('id-ID');
    return monthItems.filter((item) => {
      const mapel = itemSubject(item);
      const matchesSubject = subject === 'Semua' || mapel === subject;
      if (!matchesSubject) return false;
      if (!search) return true;
      const haystack = [mapel, itemMaterial(item), item.tanggal]
        .join(' ')
        .toLocaleLowerCase('id-ID');
      return haystack.includes(search);
    });
  }, [monthItems, query, subject]);

  const groups = useMemo(() => {
    const grouped = new Map();
    [...filteredItems]
      .sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')))
      .forEach((item) => {
        const date = item.tanggal || 'Tanpa tanggal';
        if (!grouped.has(date)) grouped.set(date, []);
        grouped.get(date).push(item);
      });
    return Array.from(grouped.entries());
  }, [filteredItems]);

  const recordedDays = new Set(monthItems.map((item) => item.tanggal).filter(Boolean)).size;

  return (
    <div className="account-page journal-history-page">
      <section className="account-card journal-history-card">
        <div className="history-page-top">
          <button type="button" onClick={onBack}>← Dashboard</button>
          <button type="button" className="secondary" onClick={onExport}>Laporan</button>
        </div>

        <div className="history-title-block">
          <div className="account-eyebrow">Riwayat Jurnal</div>
          <h1>Periksa jurnal bulanan</h1>
          <p>Cari sesi yang perlu diperiksa lalu edit dengan alur jurnal yang sama seperti biasa.</p>
        </div>

        <div className="history-month-nav">
          <button type="button" aria-label="Bulan sebelumnya" onClick={() => setMonth((value) => moveMonth(value, -1))}>‹</button>
          <label className="history-month-picker">
            <span>Bulan aktif</span>
            <input
              type="month"
              value={selectedMonth}
              max={currentMonth}
              onChange={(event) => event.target.value && setMonth(monthFromValue(event.target.value))}
              aria-label="Pilih bulan jurnal"
            />
          </label>
          <button
            type="button"
            aria-label="Bulan berikutnya"
            disabled={selectedMonth >= currentMonth}
            onClick={() => setMonth((value) => moveMonth(value, 1))}
          >›</button>
        </div>

        <div className="history-summary-strip" aria-label="Ringkasan jurnal bulan aktif">
          <span><strong>{monthItems.length}</strong> jurnal</span>
          <i aria-hidden="true" />
          <span><strong>{recordedDays}</strong> hari tercatat</span>
        </div>

        <div className="history-filter-grid">
          <label className="history-filter">
            <span>Cari jurnal</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Materi atau mata pelajaran..."
            />
          </label>
          <label className="history-filter">
            <span>Mata pelajaran</span>
            <select value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="Semua">Semua mata pelajaran</option>
              {subjects.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>

        <div className="history-result-caption">
          Menampilkan <strong>{filteredItems.length}</strong> dari <strong>{monthItems.length}</strong> jurnal
        </div>

        {loading && items.length === 0 ? (
          <div className="empty mini"><span className="e">⏳</span>Memuat riwayat jurnal...</div>
        ) : groups.length === 0 ? (
          <div className="empty mini"><span className="e">🗓️</span>Tidak ada jurnal yang cocok pada bulan ini.</div>
        ) : (
          <div className="history-date-groups">
            {groups.map(([date, group]) => (
              <section className="history-date-group" key={date}>
                <div className="history-date-head">
                  <strong>{date === 'Tanpa tanggal' ? date : formatHistoryDate(date)}</strong>
                  <span>{group.length} jurnal</span>
                </div>
                <RecentJournals items={group} loading={false} onEdit={onEdit} limit={group.length} variant="audit" />
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
