import crypto from 'node:crypto';

function incomingRequestId(req) {
  const value = String(req.headers['x-request-id'] || '').trim();
  return /^[A-Za-z0-9._-]{8,80}$/.test(value) ? value : '';
}

export function beginRequest(req, res) {
  const requestId = incomingRequestId(req) || crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  return {
    requestId,
    method: req.method,
    route: String(req.url || '').split('?')[0],
    startedAt: Date.now(),
  };
}

export function logRequestError(context, event, error, extra = {}) {
  console.error(JSON.stringify({
    level: 'error',
    event,
    requestId: context?.requestId,
    method: context?.method,
    route: context?.route,
    durationMs: context?.startedAt ? Date.now() - context.startedAt : undefined,
    error: String(error?.message || error || 'Unknown error').slice(0, 500),
    ...extra,
    timestamp: new Date().toISOString(),
  }));
}
