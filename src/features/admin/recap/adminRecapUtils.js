export function formatRecapDate(value) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00`));
}

export function formatRecapMonth(value) {
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}-01T00:00:00`));
}

export function buildTeacherSummary(sessions) {
  const counts = new Map();
  sessions.forEach((session) => {
    counts.set(session.teacher, (counts.get(session.teacher) || 0) + 1);
  });

  return [...counts.entries()]
    .map(([teacher, sessionsCount]) => ({ teacher, sessionsCount }))
    .sort((a, b) => b.sessionsCount - a.sessionsCount || a.teacher.localeCompare(b.teacher));
}

export function buildRecapTotals(sessions) {
  return sessions.reduce((totals, session) => ({
    students: totals.students + session.students,
    hadir: totals.hadir + session.hadir,
    absent: totals.absent + session.sakit + session.izin + session.alpa,
  }), { students: 0, hadir: 0, absent: 0 });
}

export function sortSessionsNewestFirst(sessions) {
  return [...sessions].sort((a, b) => b.date.localeCompare(a.date));
}
