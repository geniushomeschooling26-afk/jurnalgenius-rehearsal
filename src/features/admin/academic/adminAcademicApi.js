async function request(url, options={}) {
  const response=await fetch(url,{
    credentials:'same-origin',cache:'no-store',...options,
    headers: options.body ? {'Content-Type':'application/json',...options.headers} : options.headers,
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok || data.success===false) {
    const error=new Error(data.message || 'Permintaan data akademik gagal.');
    error.status=response.status;
    error.code=data.error?.code || 'REQUEST_FAILED';
    throw error;
  }
  return data;
}

export function getAcademicProfile(studentId,signal) {
  return request('/api/admin/student-profiles/'+encodeURIComponent(studentId),{signal});
}
export function saveAcademicProfile(studentId,values) {
  return request('/api/admin/student-profiles/'+encodeURIComponent(studentId),{
    method:'PUT',body:JSON.stringify(values),
  });
}
function attitudePath(studentId,month) {
  const query=new URLSearchParams({studentId,month});
  return '/api/admin/student-attitudes?'+query;
}
export function getAcademicAttitudes(studentId,month,signal) {
  return request(attitudePath(studentId,month),{signal});
}
export function saveAcademicAttitudes(studentId,month,values) {
  return request(attitudePath(studentId,month),{method:'PUT',body:JSON.stringify(values)});
}
