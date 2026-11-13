import {AcademicDataError,assertStudentId,assertMonth} from './adminAcademicData.js';
import {snapshotDigest} from './studentReportDraftArchives.js';

// M-057: a second complete preview catches changes to student identity,
// academic profile, monthly grades, journal rows/attendance and counselor data.
// A 409 never returns changed field values (which can include guardian PII).
// This is a double-read detection guard, NOT a serializable transaction.
const SOURCES=Object.freeze([
  ['student','BIODATA_SISWA'],
  ['profile','PROFIL_AKADEMIK'],
  ['attitudes','NILAI_SIKAP'],
  ['activities','JURNAL_KEHADIRAN_DAN_KBM'],
  ['journalEntryCounts','REKAP_KEHADIRAN'],
  ['journalEntryCount','JUMLAH_KEGIATAN'],
  ['counselor','CATATAN_KONSELOR'],
  ['missing','KELENGKAPAN'],
  ['warnings','PERINGATAN'],
]);
function error(code,message,status){
  throw new AcademicDataError(code,message,status);
}
function assertPreviewShape(source,studentId,month){
  if(!source||typeof source!=='object'||Array.isArray(source)
    ||source.reportType!=='internal_preview'
    ||source.finalized!==false||source.issuable!==false
    ||source.student?.id!==studentId||source.month!==month
    ||source.activityTruncated!==false||!Array.isArray(source.activities)
    ||!source.journalEntryCounts||typeof source.journalEntryCounts!=='object'
    ||Array.isArray(source.journalEntryCounts)
    ||!Array.isArray(source.missing)||!Array.isArray(source.warnings)
    ||!Number.isSafeInteger(source.journalEntryCount))
    error('REPORT_SOURCE_UNVERIFIABLE',
      'Sumber laporan tidak dapat diverifikasi. Arsip tidak disimpan.',503);
}
export function assertPreviewSourcesUnchanged(before,after,studentId,month){
  const id=assertStudentId(studentId),m=assertMonth(month);
  assertPreviewShape(before,id,m);
  assertPreviewShape(after,id,m);
  for(const [field,label] of SOURCES){
    if(snapshotDigest(before[field])!==snapshotDigest(after[field]))
      error('REPORT_SOURCE_CHANGED',
        'Data '+label+' berubah selama pembuatan draf. Muat ulang sebelum menyimpan.',409);
  }
  if(snapshotDigest(before)!==snapshotDigest(after))
    error('REPORT_SOURCE_CHANGED',
      'Sumber laporan berubah. Muat ulang sebelum menyimpan arsip.',409);
  return true;
}
