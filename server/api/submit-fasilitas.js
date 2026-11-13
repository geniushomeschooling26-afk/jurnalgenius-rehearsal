import { getGasConfig, withGasApiSecret } from './_lib/gasConfig.js';
import { enforceRateLimit } from './_lib/rateLimit.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';
import { applyCors, browserOriginAllowed, validateJsonWrite } from './_lib/requestSecurity.js';

const GAS_TIMEOUT_MS = 30000;

function parseGasResponse(text, ok) {
  try {
    return JSON.parse(text);
  } catch {
    return { success: ok, message: text || 'No JSON response from Google Apps Script.' };
  }
}

export default async function handler(req, res) {
  const context = beginRequest(req, res);
  applyCors(req, res);

  if (!browserOriginAllowed(req)) {
    return res.status(403).json({ success: false, message: 'Origin request tidak diizinkan.' });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }

  const requestError = validateJsonWrite(req);
  if (requestError) {
    return res.status(requestError.status).json({
      success: false,
      message: requestError.message,
      error: { code: requestError.code },
    });
  }

  const allowed = await enforceRateLimit(req, res, { scope: 'facility-write', limit: 30 });
  if (!allowed) return;

  const gasConfig = getGasConfig();
  if (!gasConfig.configured) {
    return res.status(500).json({ success: false, message: 'Konfigurasi fasilitas di server belum lengkap.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GAS_TIMEOUT_MS);
  try {
    const bodyObj = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const body = JSON.stringify(withGasApiSecret(
      { ...bodyObj, recordType: 'fasilitas' },
      gasConfig.apiSecret,
    ));
    const gasResponse = await fetch(gasConfig.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: controller.signal,
    });

    const data = parseGasResponse(await gasResponse.text(), gasResponse.ok);
    const status = data.code === 'VALIDATION_ERROR'
      ? 400
      : data.code === 'DUPLICATE'
        ? 409
        : gasResponse.ok && data.success !== false ? 200 : 502;
    return res.status(status).json(data);
  } catch (error) {
    logRequestError(context, 'facility_submit_failed', error, {
      code: error?.name === 'AbortError' ? 'GAS_TIMEOUT' : 'GAS_REQUEST_FAILED',
    });
    return res.status(502).json({
      success: false,
      message: 'Pemakaian fasilitas belum dapat disimpan. Coba lagi.',
      error: { code: error?.name === 'AbortError' ? 'GAS_TIMEOUT' : 'GAS_REQUEST_FAILED' },
    });
  } finally {
    clearTimeout(timeout);
  }
}
