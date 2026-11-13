import { initials } from '../journalUtils.js';
import { isMeaningfulDraft } from '../journalStorage.js';
import { Card, SectionHeader } from './JournalUi.jsx';
import SubjectPicker from './SubjectPicker.jsx';

export default function StepInfo({ state, currentKakak, history, subjects, update, onDiscardDraft, onCancelEdit, onChangeAccount }) {
  return (
    <div className="screen active">
      <SectionHeader eyebrow="Langkah 1 dari 5" title="Informasi Kelas" sub="Isi detail sesi pengajaran hari ini" />
      {state.editSessionKey
        ? <div className="draft-strip edit-mode"><span>✏️ Anda sedang mengedit jurnal yang sudah tersimpan</span><button type="button" onClick={onCancelEdit}>Batalkan</button></div>
        : isMeaningfulDraft(state) && <div className="draft-strip"><span>💾 Draft tersimpan otomatis</span><button type="button" onClick={onDiscardDraft}>Hapus draft</button></div>}
      <Card title="Akun Pengajar">
        <div className="active-account-card journal-account-compact">
          <div className="kakak-av big">{initials(currentKakak)}</div>
          <div className="active-account-info"><div className="active-account-name">{currentKakak}</div><div className="active-account-sub">Akun pengajar aktif</div></div>
          <button type="button" className="mini-change-btn" onClick={onChangeAccount}>Ganti</button>
        </div>
      </Card>
      <div className="info-grid">
        <Card title="Tanggal"><input type="date" className="ctrl" value={state.tanggal} onChange={(e) => update({ tanggal: e.target.value })} /></Card>
        <Card title="Materi Pelajaran"><input className="ctrl" value={state.materi} onChange={(e) => update({ materi: e.target.value })} placeholder="Cth: Perkalian pecahan, Present Tense..." /></Card>
      </div>
      <Card title="Mata Pelajaran"><SubjectPicker value={state.mapel} onChange={(mapel) => update({ mapel })} history={history} subjects={subjects} /></Card>
    </div>
  );
}
