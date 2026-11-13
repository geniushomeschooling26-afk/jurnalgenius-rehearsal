import crypto from 'node:crypto';

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function syncSecretIsValid(req) {
  // No independent Google Sheets mirror is provisioned for Vercel Preview.
  // Deny webhook-driven sheet sync until a dedicated staging integration exists.
  if (process.env.VERCEL_ENV === 'preview') return false;
  const expected = String(process.env.SUPABASE_WEBHOOK_SECRET || '').trim();
  const actual = String(req.headers['x-jurnal-sync-secret'] || '').trim();
  return Boolean(expected) && safeEqual(actual, expected);
}
