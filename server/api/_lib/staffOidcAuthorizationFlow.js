import crypto from 'node:crypto';

// M-044: inactive server-side OIDC authorization-transaction primitives.
// No HTTP route, external provider, database adapter, or staff cookie is wired.
export const STAFF_OIDC_ATTEMPT_COOKIE = 'jg_staff_oidc_attempt';
export const STAFF_OIDC_ATTEMPT_TTL_MS = 5 * 60 * 1000;
const OPAQUE = /^[A-Za-z0-9_-]{43}$/;
const CLIENT_ID = /^[A-Za-z0-9._:-]{8,128}$/;
const AUTH_CODE = /^[\x21-\x7e]{1,2048}$/;
// A consumed callback proof can authorize at most one server-to-server exchange.
const CONSUMED_EXCHANGE_PROOFS = new WeakSet();

export class StaffOidcFlowError extends Error {
  constructor() {
    super('STAFF_OIDC_ATTEMPT_REJECTED');
    this.name = 'StaffOidcFlowError';
    this.code = 'STAFF_OIDC_ATTEMPT_REJECTED';
  }
}
function reject() { throw new StaffOidcFlowError(); }
function randomOpaque() { return crypto.randomBytes(32).toString('base64url'); }
function digest(domain, raw) {
  return crypto.createHash('sha256').update(domain + ':' + raw).digest('hex');
}
function validHttpsUrl(raw, { allowRoot = false } = {}) {
  try {
    if (typeof raw !== 'string' || raw.length > 512) return null;
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash
      || (url.pathname === '/' && !allowRoot)
      || (url.href !== raw && url.origin !== raw)) return null;
    return url;
  } catch { return null; }
}
function validConfig(config) {
  if (!config || typeof config !== 'object') reject();
  const issuer = validHttpsUrl(config.issuer, { allowRoot: true });
  const endpoint = validHttpsUrl(config.authorizationEndpoint);
  const redirect = validHttpsUrl(config.redirectUri);
  if (!issuer || !endpoint || !redirect
    || endpoint.origin !== issuer.origin
    || !CLIENT_ID.test(String(config.clientId || ''))
    || typeof config.clientId !== 'string') reject();
  return {issuer: config.issuer, authorizationEndpoint: endpoint,
    clientId: config.clientId, redirectUri: config.redirectUri};
}
function validNow(nowMs) {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) reject();
}
function cookie(value, maxAge) {
  if (maxAge > 0 && !OPAQUE.test(value)) reject();
  return [
    STAFF_OIDC_ATTEMPT_COOKIE + '=' + value, 'Path=/', 'HttpOnly',
    'Secure', 'SameSite=Lax', 'Max-Age=' + maxAge,
  ].join('; ');
}

// Authorization requests are constructed exclusively from trusted server-side
// OIDC provider metadata and a mandatory, durable, one-use attempt store.
// The adapter MUST persist createIfAbsent atomically with a TTL and must keep
// codeVerifier/nonce secret (never accessible to browsers or application logs).
export async function startStaffOidcAuthorization({
  config, store, nowMs = Date.now(),
} = {}) {
  validNow(nowMs);
  const trusted = validConfig(config);
  if (typeof store?.createIfAbsent !== 'function') reject();
  const state = randomOpaque(), browserBinding = randomOpaque();
  const nonce = randomOpaque(), codeVerifier = randomOpaque();
  const codeChallenge = crypto.createHash('sha256')
    .update(codeVerifier, 'ascii').digest('base64url');
  const record = Object.freeze({
    stateDigest: digest('m044-oidc-state', state),
    bindingDigest: digest('m044-oidc-browser-binding', browserBinding),
    nonce, codeVerifier,
    issuer: trusted.issuer, clientId: trusted.clientId,
    redirectUri: trusted.redirectUri,
    createdAt: nowMs, expiresAt: nowMs + STAFF_OIDC_ATTEMPT_TTL_MS,
  });
  try {
    if (await store.createIfAbsent(record) !== true) reject();
  } catch { reject(); }

  const url = new URL(trusted.authorizationEndpoint);
  for (const [name, value] of Object.entries({
    response_type: 'code', scope: 'openid', client_id: trusted.clientId,
    redirect_uri: trusted.redirectUri, state, nonce,
    code_challenge: codeChallenge, code_challenge_method: 'S256',
  })) url.searchParams.set(name, value);
  return Object.freeze({
    authorizationUrl: url.toString(),
    setCookie: cookie(browserBinding, STAFF_OIDC_ATTEMPT_TTL_MS / 1000),
  });
}

export function clearStaffOidcAttemptCookie() {
  return cookie('', 0);
}

// The adapter MUST atomically consume and DELETE the attempt for the exact
// stateDigest + bindingDigest pair (e.g. DELETE ... RETURNING under a single
// transaction). A plain GET then DELETE is *not* sufficient for replay safety.
// Consume BEFORE token exchange: any error must require a fresh login attempt.
// No ID tokens are accepted here; code must be exchanged by a future server
// callback and its ID token verified by staffIdentityVerification.js.
export async function consumeStaffOidcCallback({
  config, store, callback, browserBinding, nowMs = Date.now(),
} = {}) {
  validNow(nowMs);
  const trusted = validConfig(config);
  if (typeof store?.consumeOnce !== 'function' || !callback
    || typeof callback !== 'object' || Array.isArray(callback)
    || typeof callback.state !== 'string' || !OPAQUE.test(callback.state)
    || typeof browserBinding !== 'string' || !OPAQUE.test(browserBinding)
    || typeof callback.code !== 'string' || !AUTH_CODE.test(callback.code)
    || typeof callback.error !== 'undefined'
    || (callback.iss !== undefined && callback.iss !== trusted.issuer)) reject();

  const stateDigest = digest('m044-oidc-state', callback.state);
  const bindingDigest = digest('m044-oidc-browser-binding', browserBinding);
  let attempt;
  try {
    attempt = await store.consumeOnce({stateDigest, bindingDigest, nowMs});
  } catch { reject(); }
  if (!attempt || attempt.stateDigest !== stateDigest
    || attempt.bindingDigest !== bindingDigest
    || attempt.issuer !== trusted.issuer || attempt.clientId !== trusted.clientId
    || attempt.redirectUri !== trusted.redirectUri
    || !OPAQUE.test(String(attempt.nonce || ''))
    || !OPAQUE.test(String(attempt.codeVerifier || ''))
    || !Number.isSafeInteger(attempt.createdAt)
    || !Number.isSafeInteger(attempt.expiresAt)
    || attempt.expiresAt - attempt.createdAt !== STAFF_OIDC_ATTEMPT_TTL_MS
    || nowMs < attempt.createdAt || nowMs >= attempt.expiresAt) reject();
  const proof = Object.freeze({
    code: callback.code,
    codeVerifier: attempt.codeVerifier,
    expectedNonce: attempt.nonce,
    issuer: trusted.issuer, clientId: trusted.clientId,
    redirectUri: trusted.redirectUri,
    clearCookie: clearStaffOidcAttemptCookie(),
  });
  CONSUMED_EXCHANGE_PROOFS.add(proof);
  return proof;
}

// Never create a second exchange from a replayed or fabricated context, even
// when an IdP would itself reject a duplicated authorization code.
export function takeStaffOidcExchangeProof(proof) {
  if (!proof || typeof proof !== 'object' || !CONSUMED_EXCHANGE_PROOFS.delete(proof)) reject();
  return proof;
}

