const DEFAULT_MAX_JSON_BYTES = 256 * 1024;

function normalizedOrigin(value) {
  try {
    return new URL(String(value || '').trim()).origin;
  } catch {
    return '';
  }
}

function configuredOrigins() {
  return String(process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map(normalizedOrigin)
    .filter(Boolean);
}

function requestOrigin(req) {
  return normalizedOrigin(req.headers.origin);
}

function sameHostOrigin(req) {
  const host = String(req.headers.host || '').trim();
  if (!host) return '';
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  return normalizedOrigin(`${proto}://${host}`);
}

export function browserOriginAllowed(req) {
  const origin = requestOrigin(req);
  if (!origin) return true;
  const allowed = new Set([...configuredOrigins(), sameHostOrigin(req)].filter(Boolean));
  return allowed.has(origin);
}

export function applyCors(req, res) {
  const origin = requestOrigin(req);
  if (origin && browserOriginAllowed(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function validateJsonWrite(req, maxBytes = DEFAULT_MAX_JSON_BYTES) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) {
    return {
      status: 415,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Content-Type harus application/json.',
    };
  }

  const declaredLength = Number(req.headers['content-length']);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Payload request terlalu besar.',
    };
  }

  return null;
}
