import { supabaseRest } from './supabase.js';

async function readRows(path, label) {
  const response = await supabaseRest(path, { method: 'GET' });
  if (!response.ok) throw new Error(`${label}_${response.status}`);
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

export async function getActiveMasterData() {
  const [teachers, subjects, students] = await Promise.all([
    readRows(
      `teachers?is_active=eq.true&select=${encodeURIComponent('code,name')}&order=${encodeURIComponent('name.asc')}`,
      'MASTER_TEACHERS_READ',
    ),
    readRows(
      `subjects?is_active=eq.true&select=${encodeURIComponent('code,name')}&order=${encodeURIComponent('name.asc')}`,
      'MASTER_SUBJECTS_READ',
    ),
    readRows(
      `students?is_active=eq.true&select=${encodeURIComponent('code,name,level,category,display_all')}&order=${encodeURIComponent('name.asc')}`,
      'MASTER_STUDENTS_READ',
    ),
  ]);

  return { teachers, subjects, students };
}
