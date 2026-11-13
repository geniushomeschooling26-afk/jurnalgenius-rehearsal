import { SISWA_FILTERS, siswaMeta } from '../../../data.js';
import { avColor } from '../journalUtils.js';
import { SectionHeader } from './JournalUi.jsx';

export default function StepStudents({ state, visibleStudents, update, onToggleStudent, onSelectAll }) {
  const selectedVisibleCount = visibleStudents.filter((s) => state.selSiswa.includes(s.id)).length;
  const allVisibleSelected = visibleStudents.length > 0 && selectedVisibleCount === visibleStudents.length;
  return (
    <div className="screen active">
      <SectionHeader eyebrow="Langkah 2 dari 5" title="Pilih Siswa" sub="Centang siswa yang ikut sesi ini" />
      <div className="search-row"><span className="search-icon">🔍</span><input value={state.search} onChange={(e) => update({ search: e.target.value })} placeholder="Cari nama siswa..." aria-label="Cari siswa" /></div>
      <div className="kelas-filters">{SISWA_FILTERS.map((filter) => <button type="button" key={filter.value} className={`kf-btn ${filter.value === state.kelasFilter ? 'active' : ''}`} onClick={() => update({ kelasFilter: filter.value })}>{filter.label}</button>)}</div>
      <div className="sel-row">
        <label className="sel-lbl"><input type="checkbox" checked={allVisibleSelected} onChange={(e) => onSelectAll(e.target.checked)} /> Pilih semua {visibleStudents.length} siswa yang tampil</label>
        <span className="cnt-badge">{selectedVisibleCount} / {visibleStudents.length} dipilih</span>
      </div>
      <div className="siswa-list">
        {visibleStudents.length === 0 ? <div className="empty"><span className="e">🔍</span>Tidak ditemukan</div> : visibleStudents.map((s) => {
          const selected = state.selSiswa.includes(s.id);
          return <button type="button" key={s.id} className={`sc ${selected ? 'sel' : ''}`} onClick={() => onToggleStudent(s.id)} aria-pressed={selected}><div className="av" style={{ background: avColor(s.id) }}>{s.nama.substring(0, 2).toUpperCase()}</div><div className="sinfo"><div className="sname">{s.nama}</div><div className="skelas">{siswaMeta(s)}</div></div><div className="chkbox" /></button>;
        })}
      </div>
    </div>
  );
}
