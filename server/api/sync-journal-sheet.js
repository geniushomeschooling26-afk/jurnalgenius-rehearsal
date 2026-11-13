import {blockLegacyM143} from './_lib/legacyClosureM143.js';
import {blockLegacyTeacherJournal} from './_lib/teacherJournalM143.js';
import { syncSecretIsValid } from './_lib/syncAuth.js';
import { syncJournalToSheet } from './_lib/sheetSyncService.js';
import { beginRequest, logRequestError } from './_lib/requestContext.js';

function webhookContext(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.journalId) {
    return {
      journalId: String(body.journalId).trim(),
      operation: body.operation === 'update' ? 'update' : 'create',
      originalSessionKey: String(body.originalSessionKey || '').trim(),
    };
  }

  if (body.table !== 'journals' || !['INSERT', 'UPDATE'].includes(body.type)) return null;
  return {
    journalId: String(body.record?.id || '').trim(),
    operation: body.type === 'UPDATE' ? 'update' : 'create',
    originalSessionKey: body.type === 'UPDATE'
      ? String(body.old_record?.session_key || body.record?.session_key || '').trim()
      : '',
  };
}

export default async function handler(req, res) {
  if(blockLegacyTeacherJournal(req,res)||blockLegacyM143(req,res))return;
  const context = beginRequest(req, res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed.' });
  }
  if (!syncSecretIsValid(req)) {
    return res.status(401).json({ success: false, message: 'Webhook secret tidak valid.' });
  }

  const syncContext = webhookContext(req.body);
  if (!syncContext?.journalId) {
    return res.status(422).json({ success: false, message: 'journalId tidak ditemukan pada payload.' });
  }

  try {
    const result = await syncJournalToSheet(syncContext);
    return res.status(200).json(result);
  } catch (error) {
    logRequestError(context, 'journal_sheet_sync_failed', error, {
      journalId: syncContext.journalId,
      operation: syncContext.operation,
    });
    return res.status(502).json({
      ...(error.syncResult || { success: false, journalId: syncContext.journalId }),
      message: 'Jurnal tersimpan di Supabase, tetapi sinkronisasi Google Sheet gagal.',
    });
  }
}
