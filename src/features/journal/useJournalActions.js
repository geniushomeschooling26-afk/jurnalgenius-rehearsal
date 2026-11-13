import { sendJournalPayload } from './journalApi.js';
import {
  SUBMITTED_PREFIX, clearDraft, clearKakak, emptyState, enqueuePayload, getHistory,
  getQueue, loadDraft, saveHistory, saveKakak, saveQueue,
} from './journalStorage.js';
import { appendPreset, getJournalPayload, getMissingScoreFields, makeSessionKey, normalizeNilai, nowTime, today } from './journalUtils.js';

export default function useJournalActions(ctx) {
  const {
    currentKakak, setCurrentKakak, state, setState, setLoading, success, setSuccess,
    setError, setNotice, setHistory, setQueue, lastResult, setLastResult, setHomeView, setAccountMenuOpen,
    setBulkUndo, bulkUndo, selectedStudents, visibleStudents, presentStudents, students, update,
  } = ctx;

  function selectAccount(kakak) {
    const draft = loadDraft(kakak);
    saveKakak(kakak);
    setCurrentKakak(kakak);
    setState(draft || emptyState(kakak));
    setSuccess(false);
    setError('');
    setNotice(draft ? 'Draft terakhir dipulihkan otomatis.' : '');
    window.scrollTo(0, 0);
  }

  function changeAccount() {
    clearKakak();
    setCurrentKakak('');
    setState(emptyState(''));
    setSuccess(false);
    setError('');
    setNotice('');
    setHomeView('home');
    window.scrollTo(0, 0);
  }

  function goDashboard() {
    setAccountMenuOpen(false);
    if (success) {
      clearDraft(currentKakak);
      setState(emptyState(currentKakak));
      setSuccess(false);
      setLastResult(null);
    }
    setHomeView('home');
    window.scrollTo(0, 0);
  }

  function discardDraft() {
    clearDraft(currentKakak);
    setState(emptyState(currentKakak));
    setNotice('Draft dihapus. Form dikosongkan.');
    setError('');
    window.scrollTo(0, 0);
  }

  function cancelEdit() {
    clearDraft(currentKakak);
    setState(emptyState(currentKakak));
    setSuccess(false);
    setLastResult(null);
    setError('');
    setNotice('Mode edit dibatalkan.');
    window.scrollTo(0, 0);
  }

  function startEditJournal(item) {
    const payload = getJournalPayload(item);
    const journalStudents = Array.isArray(payload.siswa) ? payload.siswa : [];
    const matched = journalStudents.map((student) => ({
      source: student,
      record: students.find((candidate) =>
        candidate.kode === student.id && candidate.kategori === student.kategori
      ) || students.find((candidate) => candidate.nama === student.nama),
    }));
    const missing = matched.filter((entry) => !entry.record).map((entry) => entry.source?.nama || entry.source?.id || 'Siswa tidak dikenal');
    if (!payload.sessionKey || !journalStudents.length || missing.length) {
      setError(missing.length
        ? `Jurnal belum dapat diedit karena data siswa berikut tidak ditemukan pada daftar aktif: ${missing.join(', ')}.`
        : !journalStudents.length
          ? 'Detail siswa pada jurnal belum tersedia di Supabase. Muat ulang halaman lalu coba lagi.'
          : 'Session Key jurnal tidak ditemukan. Muat ulang halaman lalu coba lagi.');
      setHomeView('jurnal');
      return;
    }

    const absensi = {};
    const nilai = {};
    matched.forEach(({ source, record }) => {
      const status = source.status || (source.hadir === false ? 'Alpa' : 'Hadir');
      absensi[record.id] = { status, ket: status === 'Hadir' ? '' : (source.keterangan || source.catatanAkademis || '') };
      if (status === 'Hadir') nilai[record.id] = { nilai: source.nilai == null ? '' : String(source.nilai), akademis: source.catatanAkademis || '', sikap: source.catatanSikap || '' };
    });

    clearDraft(currentKakak);
    setState({
      ...emptyState(currentKakak), step: 0, kakak: payload.kakakPengajar || item.kakak || currentKakak,
      tanggal: payload.tanggal || item.tanggal || today(), mapel: payload.mataPelajaran || item.mapel || '',
      materi: payload.materiPelajaran || item.materi || '', selSiswa: matched.map((entry) => entry.record.id),
      absensi, nilai, editSessionKey: payload.sessionKey,
    });
    setSuccess(false);
    setLastResult(null);
    setError('');
    setNotice('Mode edit aktif. Periksa seluruh data lalu pilih Simpan Perubahan.');
    setHomeView('jurnal');
    window.scrollTo(0, 0);
  }

  function validate() {
    const messages = [];
    if (state.step === 0) {
      if (!state.tanggal) messages.push('Pilih tanggal terlebih dahulu.');
      if (!state.mapel) messages.push('Pilih Mata Pelajaran terlebih dahulu.');
      if (!state.materi.trim()) messages.push('Isi Materi Pelajaran terlebih dahulu.');
    }
    if (state.step === 1 && state.selSiswa.length === 0) messages.push('Pilih minimal 1 siswa.');
    if (state.step === 3) {
      const incomplete = presentStudents
        .map((student) => ({ student, missing: getMissingScoreFields(state.nilai[student.id]) }))
        .filter((entry) => entry.missing.length);

      if (incomplete.length) {
        const preview = incomplete.slice(0, 3)
          .map(({ student, missing }) => `${student.nama} (${missing.join(', ')})`)
          .join('; ');
        const remaining = incomplete.length - 3;
        messages.push(`Belum lengkap: ${preview}${remaining > 0 ? `; +${remaining} siswa lainnya` : ''}.`);
      }

      presentStudents.forEach((student) => {
        const raw = state.nilai[student.id]?.nilai;
        if (raw !== undefined && raw !== '') {
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0 || n > 100) messages.push(`Nilai ${student.nama} harus antara 0–100.`);
        }
      });
    }
    if (!messages.length) { setError(''); return true; }
    setError(`Lengkapi dulu:\n- ${messages.join('\n- ')}`);
    window.scrollTo(0, 0);
    return false;
  }

  function goBack() {
    if (state.step === 0) return;
    update({ step: state.step - 1 });
    window.scrollTo(0, 0);
  }

  function toggleSiswa(id) {
    const exists = state.selSiswa.includes(id);
    update({ selSiswa: exists ? state.selSiswa.filter((studentId) => studentId !== id) : [...state.selSiswa, id] });
  }

  function selectAll(checked) {
    const ids = visibleStudents.map((student) => student.id);
    update({ selSiswa: checked ? Array.from(new Set([...state.selSiswa, ...ids])) : state.selSiswa.filter((id) => !ids.includes(id)) });
  }

  function markAll(status) {
    const previous = { ...state.absensi };
    const absensi = { ...state.absensi };
    selectedStudents.forEach((student) => { absensi[student.id] = { ...absensi[student.id], status }; });
    setBulkUndo({ absensi: previous, status });
    update({ absensi });
  }

  function undoBulkAttendance() {
    if (!bulkUndo) return;
    update({ absensi: bulkUndo.absensi });
    setBulkUndo(null);
  }

  function setStatus(id, status) {
    setBulkUndo(null);
    setState((prev) => ({ ...prev, absensi: { ...prev.absensi, [id]: { ...prev.absensi[id], status } } }));
  }

  function setKet(id, ket) {
    setState((prev) => ({ ...prev, absensi: { ...prev.absensi, [id]: { ...prev.absensi[id], ket } } }));
  }

  function setNilai(id, patch) {
    const cleanPatch = { ...patch };
    if (Object.prototype.hasOwnProperty.call(cleanPatch, 'nilai')) cleanPatch.nilai = normalizeNilai(cleanPatch.nilai);
    setError('');
    setState((prev) => ({ ...prev, nilai: { ...prev.nilai, [id]: { ...prev.nilai[id], ...cleanPatch } } }));
  }

  function applyPreset(id, field, text) {
    const current = state.nilai[id]?.[field] || '';
    setNilai(id, { [field]: appendPreset(current, text) });
  }

  function buildPayload() {
    const base = {
      kakakPengajar: state.kakak, tanggal: state.tanggal, mataPelajaran: state.mapel, materiPelajaran: state.materi.trim(),
      siswa: selectedStudents.map((student) => {
        const attendance = state.absensi[student.id] || {};
        const score = state.nilai[student.id] || {};
        const status = attendance.status || 'Hadir';
        const hadir = status === 'Hadir';
        return { id: student.kode, internalId: student.id, kategori: student.kategori, nama: student.nama, kelas: student.kelas, status, hadir, keterangan: attendance.ket || '', nilai: hadir ? score.nilai || '' : '', catatanAkademis: hadir ? score.akademis || '' : '', catatanSikap: hadir ? score.sikap || '' : '' };
      }),
    };
    return { ...base, sessionKey: makeSessionKey(base), operation: state.editSessionKey ? 'update' : 'create', originalSessionKey: state.editSessionKey || '', submittedFrom: 'JurnalGenius Web', clientCreatedAt: new Date().toISOString() };
  }

  function markSuccess(payload, mode) {
    const entry = { sessionKey: payload.sessionKey, kakak: payload.kakakPengajar, tanggal: payload.tanggal, mapel: payload.mataPelajaran, materi: payload.materiPelajaran, siswaCount: payload.siswa.length, hadirCount: payload.siswa.filter((student) => student.status === 'Hadir').length, submittedAt: new Date().toISOString(), time: nowTime(), mode, action: payload.operation === 'update' ? 'update' : 'create', payload };
    try {
      localStorage.setItem(`${SUBMITTED_PREFIX}${payload.sessionKey}`, '1');
      if (payload.originalSessionKey && payload.originalSessionKey !== payload.sessionKey) localStorage.removeItem(`${SUBMITTED_PREFIX}${payload.originalSessionKey}`);
    } catch {}
    saveHistory(entry, [payload.originalSessionKey]);
    setHistory(getHistory());
    clearDraft(currentKakak);
    setLastResult(entry);
    setSuccess(true);
    window.scrollTo(0, 0);
  }

  async function submitJurnal() {
    setLoading(true); setError(''); setNotice('');
    const payload = buildPayload();
    try {
      if (payload.operation !== 'update' && localStorage.getItem(`${SUBMITTED_PREFIX}${payload.sessionKey}`)) throw new Error('Jurnal dengan kakak, tanggal, mapel, dan materi yang sama sudah pernah dikirim dari perangkat ini. Ubah materi/tanggal jika memang sesi baru.');
      if (!navigator.onLine) throw new Error('OFFLINE');
      await sendJournalPayload(payload);
      markSuccess(payload, 'sent');
    } catch (err) {
      if (err.message === 'OFFLINE' || err.message.includes('Failed to fetch') || err.message.includes('NetworkError')) {
        enqueuePayload(payload); setQueue(getQueue()); markSuccess(payload, 'queued');
        setNotice('Internet bermasalah. Jurnal disimpan ke antrean lokal dan bisa dikirim ulang nanti.');
      } else setError(err.message || 'Gagal menyimpan jurnal ke database. Coba beberapa saat lagi.');
    } finally { setLoading(false); }
  }

  async function retryQueuedSubmits() {
    const items = getQueue();
    if (!items.length) return;
    setLoading(true); setError(''); setNotice('');
    const remaining = []; let sent = 0;
    for (const item of items) {
      try {
        await sendJournalPayload(item.payload); sent += 1;
        try { localStorage.setItem(`${SUBMITTED_PREFIX}${item.sessionKey}`, '1'); } catch {}
        const existing = getHistory().find((entry) => entry.sessionKey === item.sessionKey);
        if (existing) saveHistory({ ...existing, mode: 'sent', submittedAt: new Date().toISOString(), time: nowTime() });
      } catch (error) {
        if (item.payload?.operation === 'create' && error?.code === 'DUPLICATE_SESSION') {
          sent += 1;
          try { localStorage.setItem(`${SUBMITTED_PREFIX}${item.sessionKey}`, '1'); } catch {}
        } else remaining.push(item);
      }
    }
    saveQueue(remaining); setQueue(remaining); setHistory(getHistory()); setLoading(false);
    if (sent && lastResult?.mode === 'queued' && !remaining.some((item) => item.sessionKey === lastResult.sessionKey)) setLastResult({ ...lastResult, mode: 'sent' });
    setNotice(sent ? `${sent} jurnal antrean berhasil dikirim.${remaining.length ? ` ${remaining.length} masih tertunda.` : ''}` : 'Antrean belum berhasil dikirim. Cek koneksi dan endpoint API.');
  }

  function exportCurrentKakakJurnal() {
    setError(''); setNotice('');
    window.open(`/api/export-jurnal?kakak=${encodeURIComponent(currentKakak)}&format=html`, '_blank', 'noopener,noreferrer');
    setNotice(`Laporan jurnal khusus ${currentKakak} dibuka di tab baru. Gunakan tombol Print / Simpan PDF jika ingin dicetak.`);
  }

  function resetApp() {
    setState(emptyState(currentKakak)); setSuccess(false); setError(''); setNotice(''); setLastResult(null); clearDraft(currentKakak); window.scrollTo(0, 0);
  }

  function nextStep() {
    if (!validate()) return;
    if (state.step === 4) { submitJurnal(); return; }
    update({ step: state.step + 1 }); window.scrollTo(0, 0);
  }

  return { selectAccount, changeAccount, goDashboard, discardDraft, cancelEdit, startEditJournal, goBack, nextStep, toggleSiswa, selectAll, markAll, undoBulkAttendance, setStatus, setKet, setNilai, applyPreset, retryQueuedSubmits, exportCurrentKakakJurnal, resetApp };
}
