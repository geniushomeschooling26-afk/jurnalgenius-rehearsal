export async function fetchStudentReportPreview(studentId,month,signal) {
  const query=new URLSearchParams({studentId,month});
  const response=await fetch('/api/admin/student-report-preview?'+query,{
    credentials:'same-origin',cache:'no-store',
    headers:{Accept:'application/json'},signal,
  });
  const data=await response.json().catch(()=>({}));
  if (!response.ok || !data.success) {
    const error=new Error(data.message||'Gagal memuat pratinjau laporan siswa.');
    error.status=response.status;
    error.code=data.error?.code||'REQUEST_FAILED';
    throw error;
  }
  return data.preview;
}
