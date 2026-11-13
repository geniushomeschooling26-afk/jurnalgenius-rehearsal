import { useEffect, useMemo, useState } from 'react';
import { KAKAK, MAPEL, SISWA } from '../../data.js';
import { fetchMasterData } from './masterDataApi.js';

function studentClientId(student) {
  const prefix = student.category === 'Independent' ? 'IND' : 'REG';
  return `${prefix}-${student.code}`;
}

function knownOrder(items, knownNames, nameOf) {
  const order = new Map(knownNames.map((name, index) => [name, index]));
  return [...items].sort((a, b) => {
    const nameA = nameOf(a);
    const nameB = nameOf(b);
    const rankA = order.has(nameA) ? order.get(nameA) : Number.MAX_SAFE_INTEGER;
    const rankB = order.has(nameB) ? order.get(nameB) : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    return nameA.localeCompare(nameB, 'id-ID', { sensitivity: 'base' });
  });
}

function normalizeMasterData(data) {
  const teacherNames = (Array.isArray(data?.teachers) ? data.teachers : [])
    .map((item) => String(item?.name || '').trim())
    .filter(Boolean);
  const teachers = knownOrder(teacherNames, KAKAK, (name) => name);

  const subjectIcons = new Map(MAPEL.map((item) => [item.nama, item.icon]));
  const rawSubjects = (Array.isArray(data?.subjects) ? data.subjects : [])
    .map((item) => ({
      nama: String(item?.name || '').trim(),
      icon: subjectIcons.get(String(item?.name || '').trim()) || '📘',
    }))
    .filter((item) => item.nama);
  const subjects = knownOrder(rawSubjects, MAPEL.map((item) => item.nama), (item) => item.nama);

  const students = (Array.isArray(data?.students) ? data.students : [])
    .map((item) => ({
      id: studentClientId(item),
      kode: String(item?.code || '').trim(),
      nama: String(item?.name || '').trim(),
      kelas: String(item?.level || '').trim(),
      kategori: String(item?.category || '').trim(),
      tampilSemua: Boolean(item?.display_all),
    }))
    .filter((item) => item.kode && item.nama && item.kategori);

  if (!teachers.length || !subjects.length || !students.length) {
    throw new Error('MASTER_DATA_INCOMPLETE');
  }
  return { teachers, subjects, students };
}

export default function useMasterData() {
  const fallback = useMemo(() => ({ teachers: KAKAK, subjects: MAPEL, students: SISWA }), []);
  const [masterData, setMasterData] = useState(fallback);
  const [source, setSource] = useState('fallback');

  useEffect(() => {
    let active = true;
    fetchMasterData()
      .then((data) => {
        if (!active) return;
        setMasterData(normalizeMasterData(data));
        setSource('supabase');
      })
      .catch(() => {
        if (active) setSource('fallback');
      });
    return () => { active = false; };
  }, []);

  return { ...masterData, masterDataSource: source };
}
