import crypto from 'node:crypto';

const HASH_VERSION = 'scrypt-v1';
const KEY_BYTES = 64;
const DEFAULT_PARAMS = Object.freeze({ N: 16384, r: 8, p: 1 });
const MAX_MEMORY_BYTES = 64 * 1024 * 1024;

function normalizePassword(value) {
  return typeof value === 'string' ? value : '';
}

function encode(value) {
  return Buffer.from(value).toString('base64url');
}

function decode(value) {
  return Buffer.from(value, 'base64url');
}

export function createAdminPasswordHash(password) {
  const normalized = normalizePassword(password);
  if (normalized.length < 8 || normalized.length > 200) {
    throw new Error('ADMIN_PASSWORD_LENGTH_INVALID');
  }

  const salt = crypto.randomBytes(16);
  const { N, r, p } = DEFAULT_PARAMS;
  const derived = crypto.scryptSync(normalized, salt, KEY_BYTES, {
    N,
    r,
    p,
    maxmem: MAX_MEMORY_BYTES,
  });

  return [HASH_VERSION, N, r, p, encode(salt), encode(derived)].join(':');
}

export function verifyAdminPassword(password, encodedHash = process.env.ADMIN_PASSWORD_HASH) {
  const normalized = normalizePassword(password);
  const stored = String(encodedHash || '').trim();
  if (!stored || normalized.length < 1 || normalized.length > 200) return false;

  const [version, rawN, rawR, rawP, encodedSalt, encodedDerived, ...rest] = stored.split(':');
  if (rest.length || version !== HASH_VERSION || !encodedSalt || !encodedDerived) return false;

  const N = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);
  if (N !== DEFAULT_PARAMS.N || r !== DEFAULT_PARAMS.r || p !== DEFAULT_PARAMS.p) return false;

  try {
    const salt = decode(encodedSalt);
    const expected = decode(encodedDerived);
    if (salt.length !== 16 || expected.length !== KEY_BYTES) return false;

    const actual = crypto.scryptSync(normalized, salt, KEY_BYTES, {
      N,
      r,
      p,
      maxmem: MAX_MEMORY_BYTES,
    });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
