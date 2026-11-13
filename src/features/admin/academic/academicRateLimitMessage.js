// Presentation helper only. The actual login rate limit is enforced server-side.
export function parseAcademicRetryAfter(value) {
  if (value == null || !/^\d+$/.test(String(value).trim())) return 60;
  const seconds=Number(value);
  if (!Number.isSafeInteger(seconds) || seconds<1) return 60;
  return Math.min(seconds,3600);
}
export function formatAcademicWait(totalSeconds) {
  const seconds=Math.max(0,Math.ceil(Number(totalSeconds)||0));
  const minutes=Math.floor(seconds/60);
  const rem=seconds%60;
  return minutes ? minutes+' menit '+String(rem).padStart(2,'0')+' detik' : rem+' detik';
}
