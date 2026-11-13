import { useEffect, useMemo, useState } from 'react';
import { fetchJournalSessions } from './journalApi.js';
import { clearKakak, draftKey, emptyState, getHistory, getQueue, getSavedKakak, isMeaningfulDraft, loadDraft } from './journalStorage.js';
import { today } from './journalUtils.js';
import useMasterData from './useMasterData.js';

export default function useJournalState() {
  const { teachers, subjects, students, masterDataSource } = useMasterData();
  const initialKakak = getSavedKakak();
  const [currentKakak, setCurrentKakak] = useState(initialKakak);
  const [state, setState] = useState(() => loadDraft(initialKakak) || emptyState(initialKakak));
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState(getHistory);
  const [serverHistory, setServerHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [queue, setQueue] = useState(getQueue);
  const [lastResult, setLastResult] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [homeView, setHomeView] = useState('home');
  const [bulkUndo, setBulkUndo] = useState(null);

  useEffect(() => {
    if (masterDataSource !== 'supabase' || !currentKakak || teachers.includes(currentKakak)) return;
    clearKakak();
    setCurrentKakak('');
    setState(emptyState(''));
    setSuccess(false);
  }, [masterDataSource, currentKakak, teachers]);

  useEffect(() => {
    if (!currentKakak || success) return;
    const next = { ...state, kakak: currentKakak };
    if (!isMeaningfulDraft(next)) return;
    try { localStorage.setItem(draftKey(currentKakak), JSON.stringify({ state: next, savedAt: new Date().toISOString() })); } catch {}
  }, [state, currentKakak, success]);

  useEffect(() => {
    if (!currentKakak) return undefined;
    let active = true;
    setHistoryLoading(true);

    fetchJournalSessions(currentKakak)
      .then((sessions) => {
        if (active) setServerHistory(sessions);
      })
      .catch(() => {
        if (active) setServerHistory([]);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => { active = false; };
  }, [currentKakak, success]);

  const selectedStudents = useMemo(
    () => students.filter((s) => state.selSiswa.includes(s.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID', { sensitivity: 'base' })),
    [state.selSiswa, students],
  );

  const visibleStudents = useMemo(() => {
    const query = state.search.trim().toLocaleLowerCase('id-ID');
    return students.filter((s) => {
      const matchQuery = !query || s.nama.toLocaleLowerCase('id-ID').includes(query) || s.kode.toLocaleLowerCase('id-ID').includes(query);
      const matchCategory = state.kelasFilter === 'Semua' ? s.tampilSemua === true : s.kategori === state.kelasFilter;
      return matchQuery && matchCategory;
    }).sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID', { sensitivity: 'base' }));
  }, [state.search, state.kelasFilter, students]);

  const presentStudents = useMemo(
    () => selectedStudents.filter((s) => (state.absensi[s.id]?.status || 'Hadir') === 'Hadir'),
    [selectedStudents, state.absensi],
  );

  const recentHistory = useMemo(() => {
    if (serverHistory.length) return serverHistory;
    return history.filter((item) => item.kakak === currentKakak).map((item) => ({ ...item, ...(item.payload || {}) }));
  }, [serverHistory, history, currentKakak]);

  const todaysHistory = useMemo(() => recentHistory.filter((item) => item.tanggal === today()), [recentHistory]);
  const hadirCount = presentStudents.length;

  function update(patch) {
    setError('');
    setNotice('');
    setState((prev) => ({ ...prev, ...patch }));
  }

  return {
    currentKakak, setCurrentKakak, state, setState, loading, setLoading, success, setSuccess,
    error, setError, notice, setNotice, history, setHistory, historyLoading, queue, setQueue,
    lastResult, setLastResult, accountMenuOpen, setAccountMenuOpen, homeView, setHomeView,
    bulkUndo, setBulkUndo, selectedStudents, visibleStudents, presentStudents, recentHistory,
    todaysHistory, hadirCount, teachers, subjects, students, masterDataSource, update,
  };
}
