// Pure shared rule for the original REPORT blanko's single KETERANGAN column.
// Frontend preview, PDF, and XLSX must show BOTH independent source notes.
// Keep this module browser-safe: no session, database or export imports.
export function reportActivityRemark(activity) {
  const attendance=String(activity?.attendanceNote??'').trim();
  const academic=String(activity?.academicNote??'').trim();
  if(!attendance)return academic;
  if(!academic || academic===attendance)return attendance;
  return 'Absensi: '+attendance+' | Akademik: '+academic;
}
