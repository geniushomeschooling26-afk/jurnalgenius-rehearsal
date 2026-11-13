import { useCallback, useEffect, useState } from 'react';
import HomeDashboard from './features/facility/HomeDashboard.jsx';
import CounselorReportPage from './features/counselor/CounselorReportPage.jsx';
import FacilityLogPage from './features/facility/FacilityLogPage.jsx';
import AccountSelectPage from './features/journal/components/AccountSelectPage.jsx';
import JournalBottomBar from './features/journal/components/JournalBottomBar.jsx';
import JournalHeader from './features/journal/components/JournalHeader.jsx';
import JournalHistoryPage from './features/journal/components/JournalHistoryPage.jsx';
import JournalSuccess from './features/journal/components/JournalSuccess.jsx';
import StepAttendance from './features/journal/components/StepAttendance.jsx';
import StepInfo from './features/journal/components/StepInfo.jsx';
import StepReview from './features/journal/components/StepReview.jsx';
import StepScores from './features/journal/components/StepScores.jsx';
import StepStudents from './features/journal/components/StepStudents.jsx';
import { getAcademicPresetGroups, SIKAP_PRESETS } from './features/journal/journalPresets.js';
import { getMissingScoreFields, STEP_TITLES } from './features/journal/journalUtils.js';
import useJournalActions from './features/journal/useJournalActions.js';
import useJournalState from './features/journal/useJournalState.js';

export default function App() {
  const journal = useJournalState();
  const actions = useJournalActions(journal);
  const [scoreActiveStudentId, setScoreActiveStudentId] = useState(null);
  const [editReturnView, setEditReturnView] = useState('home');
  const {
    currentKakak, state, loading, success, error, notice, historyLoading, queue, lastResult,
    accountMenuOpen, setAccountMenuOpen, homeView, setHomeView, bulkUndo, selectedStudents,
    visibleStudents, presentStudents, recentHistory, todaysHistory, hadirCount, teachers, subjects, students,
  } = journal;

  const setActiveScoreStudent = useCallback((studentId) => {
    setScoreActiveStudentId(studentId);
    window.requestAnimationFrame(() => {
      const row = document.getElementById(`score-row-${studentId}`);
      if (!row) return;
      const headerHeight = document.getElementById('hdr')?.getBoundingClientRect().height || 84;
      const top = row.getBoundingClientRect().top + window.scrollY - headerHeight - 16;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    });
  }, []);

  useEffect(() => {
    if (state.step !== 3) return;
    if (!presentStudents.length) {
      setScoreActiveStudentId(null);
      return;
    }
    if (!scoreActiveStudentId || !presentStudents.some((student) => student.id === scoreActiveStudentId)) {
      setActiveScoreStudent(presentStudents[0].id);
    }
  }, [state.step, presentStudents, scoreActiveStudentId, setActiveScoreStudent]);

  if (!currentKakak) return <AccountSelectPage teachers={teachers} onSelect={actions.selectAccount} />;

  if (homeView === 'home') {
    return (
      <HomeDashboard
        kakak={currentKakak}
        recentHistory={recentHistory}
        historyLoading={historyLoading}
        onPilihJurnal={() => { setEditReturnView('home'); setHomeView('jurnal'); }}
        onPilihFasilitas={() => setHomeView('fasilitas')}
        onPilihKonselor={() => setHomeView('counselor')}
        onOpenHistory={() => setHomeView('history')}
        onEditJournal={(item) => { setEditReturnView('home'); actions.startEditJournal(item); }}
        onExport={actions.exportCurrentKakakJurnal}
        onGantiAkun={actions.changeAccount}
      />
    );
  }

  if (homeView === 'history') {
    return (
      <JournalHistoryPage
        items={recentHistory}
        loading={historyLoading}
        onBack={() => setHomeView('home')}
        onEdit={(item) => {
          setEditReturnView('history');
          actions.startEditJournal(item);
        }}
        onExport={actions.exportCurrentKakakJurnal}
      />
    );
  }

  if (homeView === 'counselor') return <CounselorReportPage onBack={() => setHomeView('home')} />;
  if (homeView === 'fasilitas') return <FacilityLogPage kakak={currentKakak} students={students} onBack={() => setHomeView('home')} />;

  const headerTitle = success ? 'Selesai! 🎉' : state.editSessionKey ? `Edit · ${STEP_TITLES[state.step]}` : STEP_TITLES[state.step];
  const academicGroups = getAcademicPresetGroups(state.mapel);
  const attitudeGroups = [{ title: 'Sikap & Perilaku', presets: SIKAP_PRESETS }];
  const resolvedScoreStudentId = presentStudents.some((student) => student.id === scoreActiveStudentId)
    ? scoreActiveStudentId
    : (presentStudents[0]?.id || null);
  const activeScoreIndex = presentStudents.findIndex((student) => student.id === resolvedScoreStudentId);
  const scoreHasNext = activeScoreIndex >= 0 && activeScoreIndex < presentStudents.length - 1;
  const scorePrimaryLabel = state.step === 3
    ? (scoreHasNext ? 'Simpan & siswa berikutnya →' : 'Lanjut ke Review →')
    : undefined;

  function handleBottomNext() {
    if (state.step !== 3 || !presentStudents.length || activeScoreIndex < 0) {
      actions.nextStep();
      return;
    }

    if (scoreHasNext) {
      const nextStudent = presentStudents[activeScoreIndex + 1];
      setActiveScoreStudent(nextStudent.id);
      return;
    }

    const firstIncomplete = presentStudents.find((student) =>
      getMissingScoreFields(state.nilai[student.id]).length > 0
    );
    actions.nextStep();
    if (firstIncomplete) setActiveScoreStudent(firstIncomplete.id);
  }

  function handleSuccessBack() {
    const returnToHistory = lastResult?.action === 'update' && editReturnView === 'history';
    actions.goDashboard();
    if (returnToHistory) setHomeView('history');
  }

  return (
    <>
      <div id="ld" className={loading ? 'show' : ''} aria-live="polite">
        <div className="loading-card"><img className="loading-logo" src="/genius-homeschooling-logo.png" alt="Genius Homeschooling" /><div className="spinner" /><span className="loading-title">Menyimpan jurnal...</span><span className="loading-sub">Data disimpan ke database. Laporan admin disinkronkan otomatis.</span></div>
      </div>
      <div id="app">
        <JournalHeader
          success={success} step={state.step} title={headerTitle} currentKakak={currentKakak}
          editMode={Boolean(state.editSessionKey)} menuOpen={accountMenuOpen} setMenuOpen={setAccountMenuOpen}
          onBack={actions.goBack} onDashboard={actions.goDashboard} onExport={actions.exportCurrentKakakJurnal} onChangeAccount={actions.changeAccount}
        />
        <main className={`content${!success && state.step === 3 ? ' score-entry-content' : ''}`}>
          {error && <div className="app-alert danger" role="alert">{error}</div>}
          {notice && <div className="app-alert info" role="status">{notice}</div>}
          {!success && queue.length > 0 && <div className="queue-card"><div><strong>{queue.length} jurnal tertunda</strong><span>Kirim ulang saat internet/API sudah siap.</span></div><button type="button" onClick={actions.retryQueuedSubmits}>Kirim Ulang</button></div>}

          {!success && state.step === 0 && <StepInfo state={state} currentKakak={currentKakak} history={recentHistory} subjects={subjects} update={journal.update} onDiscardDraft={actions.discardDraft} onCancelEdit={actions.cancelEdit} onChangeAccount={actions.changeAccount} />}
          {!success && state.step === 1 && <StepStudents state={state} visibleStudents={visibleStudents} update={journal.update} onToggleStudent={actions.toggleSiswa} onSelectAll={actions.selectAll} />}
          {!success && state.step === 2 && <StepAttendance state={state} selectedStudents={selectedStudents} bulkUndo={bulkUndo} onMarkAll={actions.markAll} onUndoBulk={actions.undoBulkAttendance} onSetStatus={actions.setStatus} onSetKet={actions.setKet} />}
          {!success && state.step === 3 && <StepScores state={state} presentStudents={presentStudents} academicGroups={academicGroups} attitudeGroups={attitudeGroups} activeStudentId={resolvedScoreStudentId} onActiveStudentChange={setActiveScoreStudent} onSetValue={actions.setNilai} onApplyPreset={actions.applyPreset} />}
          {!success && state.step === 4 && <StepReview state={state} selectedStudents={selectedStudents} hadirCount={hadirCount} />}
          {success && <JournalSuccess lastResult={lastResult} state={state} hadirCount={hadirCount} queue={queue} todaysHistory={lastResult && !todaysHistory.some((item) => item.sessionKey === lastResult.sessionKey) ? [lastResult, ...todaysHistory] : todaysHistory} onReset={actions.resetApp} onDashboard={handleSuccessBack} backLabel={lastResult?.action === 'update' && editReturnView === 'history' ? '← Kembali ke Riwayat' : '🏠 Kembali ke Dashboard'} onEdit={actions.startEditJournal} onExport={actions.exportCurrentKakakJurnal} onRetry={actions.retryQueuedSubmits} />}
        </main>
        {!success && <JournalBottomBar step={state.step} loading={loading} editMode={Boolean(state.editSessionKey)} primaryLabel={scorePrimaryLabel} onBack={actions.goBack} onNext={handleBottomNext} />}
      </div>
    </>
  );
}
