import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import {blockLegacyTeacherJournal} from './_lib/teacherJournalM143.js';
import { supabaseRest } from './_lib/supabase.js';
import { validateJournalPayload } from './_lib/journalValidation.js';
import { getJournalHistoryByTeacher } from './_lib/journalRead.js';
import { enforceRateLimit } from './_lib/rateLimit.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';
import { validateJsonWrite } from './_lib/requestSecurity.js';

function sendError(res, status, code, message, details) {
  return res.status(status).json({
    success: false,
    message,
    error: { code, ...(details ? { details } : {}) },
  });
}

function statusForDomainError(code) {
  if (code === 'DUPLICATE_SESSION') return 409;
  if (code === 'JOURNAL_NOT_FOUND') return 404;
  return 422;
}

async function handleGet(req, res, context) {
  const kakak = String(req.query.kakak || '').trim();
  const limit = Math.max(1, Math.min(Number(req.query.limit) || 20, 100));
  if (!kakak) return sendError(res, 400, 'TEACHER_REQUIRED', 'Parameter kakak wajib diisi.');

  const allowed = await enforceRateLimit(req, res, { scope: 'journal-read', limit: 90 });
  if (!allowed) return;

  const startedAt = Date.now();
  try {
    const sessions = await getJournalHistoryByTeacher(kakak, limit);
    return res.status(200).json({
      success: true,
      sessions,
      source: 'supabase',
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logRequestError(context, 'journal_history_failed', error, {
      code: error?.name === 'AbortError' ? 'SUPABASE_TIMEOUT' : error?.message,
      databaseDurationMs: Date.now() - startedAt,
    });
    return sendError(res, 503, 'SUPABASE_READ_FAILED', 'Riwayat jurnal belum dapat dimuat dari database.');
  }
}

async function handlePost(req, res, context) {
  const requestError = validateJsonWrite(req);
  if (requestError) {
    return sendError(res, requestError.status, requestError.code, requestError.message);
  }

  const allowed = await enforceRateLimit(req, res, { scope: 'journal-write', limit: 30 });
  if (!allowed) return;

  const validated = validateJournalPayload(req.body);
  if (!validated.ok) {
    const { code, message, details } = validated.error;
    return sendError(res, 422, code, message, details);
  }

  const operation = validated.value.operation;
  const rpcName = operation === 'update'
    ? 'update_journal_from_payload'
    : 'create_journal_from_payload';
  const startedAt = Date.now();

  try {
    const response = await supabaseRest(`rpc/${rpcName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({ payload: validated.value }),
    });

    const raw = await response.text();
    let result = null;
    try { result = raw ? JSON.parse(raw) : null; } catch {}

    if (!response.ok) {
      logRequestError(context, 'journal_write_failed', `HTTP ${response.status}`, {
        operation,
        status: response.status,
        databaseDurationMs: Date.now() - startedAt,
      });
      return sendError(res, 503, 'SUPABASE_WRITE_FAILED', 'Jurnal belum dapat disimpan ke database.');
    }

    if (!result?.success) {
      const code = result?.error?.code || 'JOURNAL_WRITE_FAILED';
      const message = result?.error?.message || 'Jurnal belum dapat disimpan.';
      return sendError(res, statusForDomainError(code), code, message, result?.error?.details);
    }

    return res.status(operation === 'update' ? 200 : 201).json({
      success: true,
      data: result.data,
      databaseDurationMs: Date.now() - startedAt,
    });
  } catch (error) {
    const code = error?.name === 'AbortError' ? 'SUPABASE_TIMEOUT' : 'SUPABASE_REQUEST_FAILED';
    logRequestError(context, 'journal_request_failed', error, {
      code,
      operation,
      databaseDurationMs: Date.now() - startedAt,
    });
    return sendError(res, 503, code, 'Supabase tidak dapat dihubungi untuk menyimpan jurnal.');
  }
}

export default async function handler(req, res) {
  if(blockLegacyTeacherJournal(req,res)||blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return handleGet(req, res, context);
  if (req.method === 'POST') return handlePost(req, res, context);
  res.setHeader('Allow', 'GET, POST');
  return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
}
