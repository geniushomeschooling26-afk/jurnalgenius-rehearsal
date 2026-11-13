import { getAdminRecapSessions } from './adminRecap.js';
import { listAdminStudents } from './adminStudents.js';
import { listAdminSubjects } from './adminSubjects.js';
import { listAdminTeachers } from './adminTeachers.js';

function buildTeacherSessions(sessions) {
  const counts = new Map();
  sessions.forEach((session) => {
    counts.set(session.teacher, (counts.get(session.teacher) || 0) + 1);
  });

  return [...counts.entries()]
    .map(([teacher, sessionsCount]) => ({ teacher, sessionsCount }))
    .sort((a, b) => b.sessionsCount - a.sessionsCount || a.teacher.localeCompare(b.teacher, 'id'));
}

function buildAttendanceTotals(sessions) {
  return sessions.reduce((totals, session) => ({
    studentRecords: totals.studentRecords + session.students,
    present: totals.present + session.hadir,
    absent: totals.absent + session.sakit + session.izin + session.alpa,
  }), { studentRecords: 0, present: 0, absent: 0 });
}

export async function getAdminDashboard(month) {
  const [recap, teachers, students, subjects] = await Promise.all([
    getAdminRecapSessions(month),
    listAdminTeachers(),
    listAdminStudents(),
    listAdminSubjects(),
  ]);

  const sessions = recap.sessions;
  const attendance = buildAttendanceTotals(sessions);

  return {
    month,
    sessionCount: sessions.length,
    activeTeachers: teachers.filter((item) => item.isActive).length,
    activeStudents: students.filter((item) => item.isActive).length,
    activeSubjects: subjects.filter((item) => item.isActive).length,
    ...attendance,
    teacherSessions: buildTeacherSessions(sessions),
    recentSessions: sessions.slice(0, 5),
    truncated: recap.truncated,
  };
}
