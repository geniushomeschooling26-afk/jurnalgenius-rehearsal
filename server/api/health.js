import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import { getGasConfig } from './_lib/gasConfig.js';
import { getOperationalSyncCounts } from './_lib/opsStatus.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';
import { supabaseRest } from './_lib/supabase.js';

function releaseId() {
  return String(process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || 'unknown';
}

export default async function handler(req, res) {
  if(blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({
      ok: false,
      error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
    });
  }

  const startedAt = Date.now();
  try {
    const response = await supabaseRest('teachers?select=id&limit=1');
    if (!response.ok) throw new Error(`SUPABASE_HEALTH_${response.status}`);

    let sync = { pending: null, failed: null };
    try {
      sync = await getOperationalSyncCounts();
    } catch (error) {
      logRequestError(context, 'health_sync_counts_failed', error);
    }

    const degraded = Number(sync.failed) > 0;
    return res.status(200).json({
      ok: true,
      status: degraded ? 'degraded' : 'healthy',
      database: 'connected',
      sheetMirror: {
        configured: Boolean(getGasConfig().configured && process.env.SUPABASE_WEBHOOK_SECRET),
        pending: sync.pending,
        failed: sync.failed,
      },
      release: releaseId(),
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    const code = error?.message;
    const isConfigError = ['SUPABASE_CONFIG_MISSING','SUPABASE_URL_INVALID','SUPABASE_PREVIEW_PROJECT_MISMATCH','SUPABASE_SERVER_KEY_INVALID','SUPABASE_PREVIEW_CREDENTIAL_INVALID'].includes(code);
    logRequestError(context, 'health_database_failed', error, {
      code: isConfigError ? code : 'SUPABASE_REQUEST_FAILED',
      healthDurationMs: Date.now() - startedAt,
    });

    return res.status(isConfigError ? 500 : 503).json({
      ok: false,
      status: 'unhealthy',
      database: 'unavailable',
      release: releaseId(),
      error: {
        code: isConfigError ? code : 'SUPABASE_REQUEST_FAILED',
        message: isConfigError
          ? 'Konfigurasi Supabase di server belum lengkap.'
          : 'Supabase tidak dapat dihubungi.',
      },
    });
  }
}
