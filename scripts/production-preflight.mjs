import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const requiredEnv = [
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_WEBHOOK_SECRET',
  'ADMIN_PASSWORD_HASH',
  'ADMIN_SESSION_SECRET',
  'ALLOWED_ORIGIN',
  'GAS_WEB_APP_URL',
  'GAS_API_SECRET',
];

const requiredProductionSql = [
  'supabase/p25f-update-journal-and-mirror.sql',
  'supabase/p25h-sync-context.sql',
  'supabase/p25h-enable-retry-cron.sql',
  'supabase/p25k-production-hardening.sql',
  'supabase/p26-admin-master-integrity-production.sql',
];

function fail(message) {
  console.error(`BLOCK  ${message}`);
  process.exitCode = 1;
}

function pass(message) {
  console.log(`OK     ${message}`);
}

function env(name) {
  return String(process.env[name] || '').trim();
}

function collectFunctionEntrypoints(dir) {
  if (!fs.existsSync(dir)) return [];
  const supported = new Set(['.js', '.mjs', '.cjs', '.ts']);
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectFunctionEntrypoints(target);
    return supported.has(path.extname(entry.name)) ? [target] : [];
  });
}

console.log('Jurnal Genius production preflight');

const functionEntrypoints = collectFunctionEntrypoints(path.join(root, 'api'));
if (functionEntrypoints.length > 12) {
  fail(`Vercel Function entrypoint ${functionEntrypoints.length}; Hobby maksimal 12.`);
} else {
  pass(`Vercel Function entrypoint ${functionEntrypoints.length}/12.`);
}

for (const file of requiredProductionSql) {
  if (!fs.existsSync(path.join(root, file))) fail(`SQL production hilang: ${file}`);
  else pass(`SQL production tersedia: ${file}`);
}

const localBaseline = path.join(root, 'supabase/migrations/20260810000100_core_schema.sql');
const baselineText = fs.existsSync(localBaseline) ? fs.readFileSync(localBaseline, 'utf8') : '';
if (!baselineText.includes('local/dev baseline')) {
  fail('Marker local/dev baseline tidak ditemukan. Review strategi migration sebelum deploy.');
} else {
  pass('Migration folder terdeteksi sebagai LOCAL/DEV baseline; jangan jalankan supabase db push ke production.');
}

for (const name of requiredEnv) {
  if (!env(name)) fail(`Environment production kosong: ${name}`);
  else pass(`Environment tersedia: ${name}`);
}

for (const name of ['SUPABASE_URL', 'GAS_WEB_APP_URL']) {
  const value = env(name);
  if (!value) continue;
  if (!value.startsWith('https://')) fail(`${name} production wajib HTTPS.`);
  if (/localhost|127\.0\.0\.1/i.test(value)) fail(`${name} masih menunjuk local.`);
}

if (env('GAS_API_SECRET').length < 32) {
  fail('GAS_API_SECRET minimal 32 karakter acak.');
}
if (env('SUPABASE_WEBHOOK_SECRET').length < 32) {
  fail('SUPABASE_WEBHOOK_SECRET minimal 32 karakter acak.');
}
if (env('ADMIN_SESSION_SECRET').length < 32) {
  fail('ADMIN_SESSION_SECRET minimal 32 karakter acak.');
}
if (!env('ADMIN_PASSWORD_HASH').startsWith('scrypt-v1:')) {
  fail('ADMIN_PASSWORD_HASH bukan hash scrypt-v1 yang valid.');
}

const allowedOrigins = env('ALLOWED_ORIGIN')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
if (!allowedOrigins.length) {
  fail('ALLOWED_ORIGIN production kosong.');
}
for (const origin of allowedOrigins) {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') fail(`ALLOWED_ORIGIN wajib HTTPS: ${origin}`);
    if (/localhost|127\.0\.0\.1/i.test(parsed.hostname)) fail(`ALLOWED_ORIGIN masih menunjuk local: ${origin}`);
  } catch {
    fail(`ALLOWED_ORIGIN tidak valid: ${origin}`);
  }
}

if (!process.exitCode) {
  console.log('P26 PRODUCTION PREFLIGHT PASSED');
}
