import { useMemo, useState } from 'react';
import { SISWA_FILTERS, siswaMeta } from '../../data.js';
import { avColor, todayISO } from './facilityHelpers.js';
import { submitFacilityUsage } from './facilityApi.js';

function emptyFacilityState() {
  return {
    tanggal: todayISO(),
    materi: '',
    kelas: '',
    kategoriFilter: 'Semua',
    search: '',
    selSiswa: [],
  };
}

function Card({ title, children }) {
  return (
    <div className="card">
      <div className="card-title">{title}</div>
      {children}
    </div>
  );
}

export default function FacilityLogPage({ kakak, students, onBack }) {
  const [state, setState] = useState(emptyFacilityState);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const visibleStudents = useMemo(() => {
    const q = state.search.trim().toLocaleLowerCase('id-ID');
    return students
      .filter((s) => {
        const matchQuery = !q || s.nama.toLocaleLowerCase('id-ID').includes(q) || s.kode.toLocaleLowerCase('id-ID').includes(q);
        const matchCategory = state.kategoriFilter === 'Semua' ? s.tampilSemua === true : s.kategori === state.kategoriFilter;
        return matchQuery && matchCategory;
      })
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID', { sensitivity: 'base' }));
  }, [state.search, state.kategoriFilter, students]);

  const selectedStudents = useMemo(
    () => students.filter((s) => state.selSiswa.includes(s.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID', { sensitivity: 'base' })),
    [state.selSiswa, students],
  );

  function update(patch) {
    setError('');
    setState((prev) => ({ ...prev, ...patch }));
  }


  function toggleSiswa(id) {
    setState((prev) => ({ ...prev, selSiswa: prev.selSiswa.includes(id) ? prev.selSiswa.filter((x)=>x!==id) : [...prev.selSiswa,id] }));
  }

  function selectAll(checked) {
    setState((prev) => {
      const ids = visibleStudents.map((s) => s.id);
      const selSiswa = checked ? Array.from(new Set([...prev.selSiswa, ...ids])) : prev.selSiswa.filter((id) => !ids.includes(id));
      return { ...prev, selSiswa };
    });
  }

  function resetForm() {
    setState(emptyFacilityState());
    setSuccess(false);
    setError('');
  }

  async function handleSubmit() {
    setError('');
    if (!state.tanggal || !state.materi.trim()) {
      setError('Tanggal dan materi pelajaran wajib diisi.');
      return;
    }
    if (state.materi.trim().length > 500) { setError('Materi maksimal 500 karakter.'); return; }
    if (loading) return;
    if (state.selSiswa.length === 0) {
      setError('Pilih minimal satu siswa.');
      return;
    }

    const namaSiswa = selectedStudents.map((s) => s.nama);

    setLoading(true);
    try {
      await submitFacilityUsage({
        tanggal: state.tanggal,
        namaPengajar: kakak,
        materiPelajaran: state.materi.trim(),
        kelas: state.kelas,
        namaSiswa,
        requestId: (crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`),
      });
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'Gagal menyimpan data. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div id="app">
        <div className="content">
          <div id="screen-success" className="active">
            <div className="suc-ico">✓</div>
            <div className="suc-title">Pemakaian Fasilitas Tercatat!</div>
            <div className="suc-sub">
              IFP · {state.selSiswa.length} siswa · {state.kelas} · {state.materi}
            </div>
            <div className="success-actions">
              <button className="btn-p" onClick={resetForm}>↩ Catat Lagi</button>
              <button className="btn-s" onClick={onBack}>🏠 Ke Dashboard</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="app">
      <div id="ld" className={loading ? 'show' : ''}>
        <div className="loading-card">
          <img className="loading-logo" src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" />
          <div className="spinner" />
          <span className="loading-title">Menyimpan ke Google Sheets...</span>
          <span className="loading-sub">Mohon tunggu, jangan tutup halaman ini.</span>
        </div>
      </div>

      <div className="hdr" id="hdr">
        <div className="hdr-top">
          <button className="hdr-back" onClick={onBack} aria-label="Kembali">←</button>
          <div className="hdr-context">
            <div className="hdr-title">🖥️ Pemakaian Fasilitas</div>
            <div className="hdr-sub">Interactive Flat Panel (IFP) · {kakak}</div>
          </div>
        </div>
      </div>

      <div className="content">
        {error && <div className="app-alert danger">{error}</div>}

        <div className="screen active">
          <Card title="Tanggal">
            <div className="fg" style={{ marginBottom: 0 }}>
              <input type="date" className="ctrl" value={state.tanggal} onChange={(e) => update({ tanggal: e.target.value })} />
            </div>
          </Card>

          <Card title="Materi Pelajaran">
            <div className="fg" style={{ marginBottom: 0 }}>
              <input
                className="ctrl"
                value={state.materi}
                onChange={(e) => update({ materi: e.target.value })}
                placeholder="Cth: Presentasi tata surya menggunakan IFP..."
              />
            </div>
          </Card>

          <Card title="Kelas / Kelompok">
            <div className="fg" style={{ marginBottom: 0 }}>
              <input
                className="ctrl"
                value={state.kelas}
                onChange={(e) => update({ kelas: e.target.value })}
                placeholder="Contoh: SD + SMP, Kelas Proyek, Robotik"
              />
            </div>
          </Card>

          <Card title="Siswa yang Menggunakan IFP">
            <div className="search-row">
              <span className="search-icon">🔍</span>
              <input value={state.search} onChange={(e) => update({ search: e.target.value })} placeholder="Cari nama atau ID siswa..." />
            </div>
            <div className="kelas-filters">
              {SISWA_FILTERS.map((filter) => (
                <button
                  type="button"
                  key={filter.value}
                  className={`kf-btn ${filter.value === state.kategoriFilter ? 'active' : ''}`}
                  onClick={() => update({ kategoriFilter: filter.value })}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <div className="sel-row">
              <label className="sel-lbl" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={visibleStudents.length > 0 && visibleStudents.every((s) => state.selSiswa.includes(s.id))}
                  onChange={(e) => selectAll(e.target.checked)}
                  style={{ width: 15, height: 15, accentColor: 'var(--accent)' }}
                />{' '}
                Pilih Semua
              </label>
              <span className="cnt-badge">{state.selSiswa.length} dipilih</span>
            </div>
            <div className="siswa-list">
              {visibleStudents.length === 0 ? (
                <div className="empty"><span className="e">🔍</span>Tidak ditemukan</div>
              ) : (
                visibleStudents.map((s) => {
                  const sel = state.selSiswa.includes(s.id);
                  return (
                    <button type="button" key={s.id} className={`sc ${sel ? 'sel' : ''}`} onClick={() => toggleSiswa(s.id)}>
                      <div className="av" style={{ background: avColor(s.id) }}>{s.nama.substring(0, 2).toUpperCase()}</div>
                      <div className="sinfo">
                        <div className="sname">{s.nama}</div>
                        <div className="skelas">{siswaMeta(s)}</div>
                      </div>
                      <div className="chkbox" />
                    </button>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      </div>

      <div className="btm">
        <div className="btm-actions">
          <button className="btn-p" onClick={handleSubmit} disabled={loading}>
            {loading ? 'Menyimpan...' : '✓ Simpan Pemakaian Fasilitas'}
          </button>
        </div>
      </div>
    </div>
  );
}
