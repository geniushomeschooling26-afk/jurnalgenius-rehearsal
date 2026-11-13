// Pure concurrency and result guards for the admin's internal-only draft archive UI.
// A -> B -> A must not accept the original A request (generation prevents ABA).
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[0-9a-f]{64}$/;
const MONTH=/^\d{4}-(0[1-9]|1[0-2])$/;

export function archiveScopeKey(studentId,month) {
  return String(studentId||'')+'|'+String(month||'');
}
export function createArchiveSelectionGuard() {
  let key=null, generation=0;
  return {
    select(studentId,month) {
      const next=archiveScopeKey(studentId,month);
      if(next===key)return false;
      key=next;
      generation++;
      return true;
    },
    ticket() {return Object.freeze({key,generation});},
    current(ticket) {
      return Boolean(ticket&&ticket.key===key&&ticket.generation===generation);
    },
  };
}
export function assertScopedDraftArchive(item,studentId,month) {
  if(!item||typeof item!=='object'||Array.isArray(item)
    ||!UUID.test(String(item.id||''))
    ||!UUID.test(String(studentId||''))
    ||!MONTH.test(String(month||''))
    ||item.studentId!==studentId||item.month!==month
    ||item.status!=='draft'||!HASH.test(String(item.hash||''))
    ||typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))) {
    const error=new Error('Arsip yang diterima tidak sesuai siswa atau bulan yang dipilih. Daftar diblokir; muat ulang.');
    error.code='DRAFT_ARCHIVE_SCOPE_MISMATCH';
    error.status=409;
    throw error;
  }
  return item;
}
// Validate the browser's keyset order independently of the server. PostgreSQL
// retains six fractional digits, while Date.parse() drops the final three.
const HISTORY_TIME=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/;
function archiveTimeMicros(value){
  const match=HISTORY_TIME.exec(String(value||''));
  const millis=Date.parse(value);
  if(!match||!Number.isFinite(millis)){
    const error=new Error('Waktu arsip tidak valid. Muat ulang daftar.');
    error.code='DRAFT_ARCHIVE_ORDER_INVALID';error.status=409;throw error;
  }
  const micros=(match[1]||'').padEnd(6,'0').slice(3,6);
  return BigInt(millis)*1000n+BigInt(micros||0);
}
function assertDescendingHistory(newer,older){
  const first=archiveTimeMicros(newer.createdAt);
  const second=archiveTimeMicros(older.createdAt);
  const correctlyOrdered=first>second||(first===second&&newer.id.toLowerCase()>older.id.toLowerCase());
  if(!correctlyOrdered){
    const error=new Error('Urutan arsip tidak sesuai. Muat ulang daftar.');
    error.code='DRAFT_ARCHIVE_ORDER_INVALID';error.status=409;throw error;
  }
}

export function assertScopedDraftArchives(items,studentId,month){
  if(!Array.isArray(items)||items.length>20){
    const error=new Error('Format daftar arsip tidak valid. Muat ulang halaman.');
    error.status=502;
    error.code='DRAFT_ARCHIVE_LIST_INVALID';
    throw error;
  }
  const ids=new Set(),hashes=new Set();
  let previous=null;
  for(const item of items){
    assertScopedDraftArchive(item,studentId,month);
    if(previous)assertDescendingHistory(previous,item);
    if(ids.has(item.id)||hashes.has(item.hash)){
      const error=new Error('Daftar arsip berisi entri ganda. Muat ulang halaman.');
      error.code='DRAFT_ARCHIVE_DUPLICATE';
      error.status=409;
      throw error;
    }
    ids.add(item.id);hashes.add(item.hash);
    previous=item;
  }
  return items;
}

export function appendArchiveHistoryPage(existing,next,studentId,month){
  if(!Array.isArray(existing))throw new Error('Daftar arsip sebelumnya tidak valid.');
  const page=assertScopedDraftArchives(next,studentId,month);
  const ids=new Set(),hashes=new Set();
  let previous=null;
  for(const item of existing){
    assertScopedDraftArchive(item,studentId,month);
    if(previous)assertDescendingHistory(previous,item);
    if(ids.has(item.id)||hashes.has(item.hash))
      throw new Error('Daftar arsip sebelumnya mengandung duplikat.');
    ids.add(item.id);hashes.add(item.hash);
    previous=item;
  }
  for(const item of page){
    if(previous)assertDescendingHistory(previous,item);
    previous=item;
    if(ids.has(item.id)||hashes.has(item.hash))
      throw new Error('Halaman riwayat arsip bertumpuk. Muat ulang daftar.');
    ids.add(item.id);hashes.add(item.hash);
  }
  return [...existing,...page];
}
