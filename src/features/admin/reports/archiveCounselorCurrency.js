// M-055: browser safeguards for a read-only, scoped freshness check.
// These labels only compare the counselor portion of an internal archive.
const STATES=new Set(['current','outdated','withdrawn','no_report','source_missing','unknown']);
const STATUSES=new Set(['draft','submitted','revision_requested','verified']);
export function assertCounselorCurrencyResult(data,archive,studentId,month){
  if(!data||typeof data!=='object'||Array.isArray(data)
    ||data.success!==true||!data.archive
    ||data.archive.id!==archive.id||data.archive.hash!==archive.hash
    ||data.archive.studentId!==studentId||data.archive.month!==month
    ||data.archive.status!=='draft'
    ||Object.keys(data).sort().join(',')!=='archive,counselorCurrency,success')
    throw Error('Pemeriksaan versi arsip tidak sesuai pilihan siswa/bulan.');
  const v=data.counselorCurrency;
  const validVersion=n=>n===null||(Number.isSafeInteger(n)&&n>=1);
  if(!v||typeof v!=='object'||Array.isArray(v)
    ||Object.keys(v).sort().join(',')!=='archivedVersion,currentStatus,currentVersion,state'
    ||!STATES.has(v.state)||!validVersion(v.archivedVersion)
    ||!validVersion(v.currentVersion)
    ||(v.currentStatus!==null&&!STATUSES.has(v.currentStatus)))
    throw Error('Pemeriksaan versi konselor mengembalikan status tidak valid.');
  return Object.freeze({...v});
}
export function counselorCurrencyLabel(currency){
  if(!currency)return 'Versi konselor belum diperiksa.';
  const prior=currency.archivedVersion===null?'tidak tercatat':'v'+currency.archivedVersion;
  const latest=currency.currentVersion===null?'tidak ada':'v'+currency.currentVersion;
  switch(currency.state){
    case 'current':return 'Bagian konselor sesuai versi terkini ('+latest+').';
    case 'outdated':return 'Arsip memuat versi konselor lama ('+prior+'); sumber terkini '+latest+'.';
    case 'withdrawn':return 'Catatan konselor telah ditarik untuk koreksi. Arsip lama mungkin memuat isi yang sudah ditarik ('+prior+').';
    case 'source_missing':return 'Arsip memuat catatan konselor yang sumbernya kini tidak ditemukan.';
    case 'unknown':return 'Versi konselor pada arsip lama tidak dapat dipastikan ('+prior+').';
    case 'no_report':return 'Arsip dan sumber terkini sama-sama belum memiliki laporan konselor terkirim.';
    default:throw Error('Unknown counselor currency state');
  }
}
export function requiresHistoricalArchiveWarning(currency){
  return !currency||!['current','no_report'].includes(currency.state);
}
