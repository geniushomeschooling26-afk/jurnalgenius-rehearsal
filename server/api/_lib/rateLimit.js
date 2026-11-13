import crypto from 'node:crypto';
import { supabaseRest } from './supabase.js';

function clientIp(req) {
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (realIp) return realIp;
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}

function rateKey(req, scope) {
  const secret = String(process.env.SUPABASE_WEBHOOK_SECRET || 'jurnal-genius-rate-limit');
  const digest = crypto.createHmac('sha256', secret).update(clientIp(req)).digest('hex').slice(0, 32);
  return `${scope}:${digest}`;
}

async function consumeRateLimit(req, scope, limit, windowSeconds) {
  const response = await supabaseRest('rpc/consume_api_rate_limit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_key: rateKey(req, scope),
      p_limit: limit,
      p_window_seconds: windowSeconds,
    }),
  });
  if (!response.ok) throw new Error(`RATE_LIMIT_RPC_${response.status}`);
  const result = await response.json();
  return result && typeof result === 'object' ? result : {};
}

export async function enforceRateLimit(req, res, options, {
  consumeRateLimitImpl = consumeRateLimit,
} = {}) {
  const { scope, limit, windowSeconds = 60, failClosed = false } = options;
  try {
    const result = await consumeRateLimitImpl(req, scope, limit, windowSeconds);
    // Security-critical callers must not interpret a successful HTTP 200
    // containing absent or non-boolean `allowed` as permission to continue.
    // Legacy consumers retain their existing behavior unless opted in.
    if (failClosed && (!result || typeof result !== 'object'
      || Array.isArray(result) || typeof result.allowed !== 'boolean')) {
      throw new Error('RATE_LIMIT_INVALID_RESPONSE');
    }
    res.setHeader('X-RateLimit-Limit', String(result.limit ?? limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, Number(result.remaining) || 0)));
    if (result.resetAt) res.setHeader('X-RateLimit-Reset', String(result.resetAt));

    if (result.allowed === false) {
      res.setHeader('Retry-After', String(Math.max(1, Number(result.retryAfterSeconds) || windowSeconds)));
      res.status(429).json({
        success: false,
        message: 'Terlalu banyak request. Coba lagi sebentar.',
        error: { code: 'RATE_LIMITED' },
      });
      return false;
    }
    return true;
  } catch (error) {
    res.setHeader('X-RateLimit-Degraded', '1');
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'rate_limit_degraded',
      scope,
      error: String(error?.message || error).slice(0, 200),
      timestamp: new Date().toISOString(),
    }));
    return failClosed ? false : true;
  }
}
