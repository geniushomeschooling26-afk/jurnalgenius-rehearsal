const REQUEST_TIMEOUT_MS = 5000;

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const secretKey = String(process.env.SUPABASE_SECRET_KEY || '').trim();

  if (!url || !secretKey) {
    throw new Error('SUPABASE_CONFIG_MISSING');
  }
  if (secretKey.startsWith('sb_publishable_')) {
    throw new Error('SUPABASE_SERVER_KEY_INVALID');
  }

  try {
    const parsed = new URL(url);
    const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    const protocolAllowed = parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:');
    if (!protocolAllowed) throw new Error('invalid protocol');
  } catch {
    throw new Error('SUPABASE_URL_INVALID');
  }

  // This feature branch's Vercel Preview must never reuse the live school's DB.
  // The staging project reference is public (NOT an API secret).
  if (process.env.VERCEL_ENV === 'preview') {
    // Reject placeholder/unknown credentials *before* an outbound request.
    // Valid server credentials are modern sb_secret keys or legacy JWTs.
    if (!secretKey.startsWith('sb_secret_') && !secretKey.startsWith('eyJ')) {
      throw new Error('SUPABASE_PREVIEW_CREDENTIAL_INVALID');
    }
    const expected = 'jbalmcdlclnipljkurpe.supabase.co';
    const configured = new URL(url);
    if (configured.hostname.toLowerCase() !== expected
        || configured.protocol !== 'https:'
        || configured.username || configured.password
        || configured.port || configured.pathname !== '/'
        || configured.search || configured.hash) {
      throw new Error('SUPABASE_PREVIEW_PROJECT_MISMATCH');
    }
  }

  return { url, secretKey };
}

export async function supabaseRest(path, options = {}) {
  const { url, secretKey } = getSupabaseConfig();
  const { timeoutMs = REQUEST_TIMEOUT_MS, ...fetchOptions } = options;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(`${url}/rest/v1/${path}`, {
      ...fetchOptions,
      headers: {
        apikey: secretKey,
        // Modern sb_secret_* keys are opaque API keys, not JWTs.
        // A Bearer header containing one would be rejected by PostgREST.
        ...(secretKey.startsWith('sb_secret_')
          ? {} : { Authorization: `Bearer ${secretKey}` }),
        Accept: 'application/json',
        ...fetchOptions.headers,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}
